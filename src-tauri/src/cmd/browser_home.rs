//! 打包版内置的浏览器首页服务。
//!
//! 把打包进应用的前端资源通过本机 HTTP 暴露给浏览器（默认 http://localhost:1420/），
//! 页面里没有 Tauri 运行时，它的 invoke 经这里的长轮询桥交给桌面端窗口执行，
//! 行为与在桌面端点击一致（复用 dev 预览的同一套协议）。
//! dev 下页面由 Vite dev server 提供（scripts/nvmd-preview-plugin.mjs），不启动本服务。

use std::collections::{HashMap, VecDeque};
use std::convert::Infallible;
use std::io::SeekFrom;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU16, AtomicU64, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use futures::StreamExt;
use futures::channel::mpsc;
use once_cell::sync::Lazy;
use parking_lot::Mutex;
use serde_json::{Map, Value, json};
use tokio::io::{AsyncReadExt, AsyncSeekExt};
use tokio::net::TcpListener;
use tokio::sync::{Notify, oneshot};
use warp::Filter;
use warp::Reply;
use warp::http::{HeaderValue, StatusCode};
use warp::reply::Response;

use crate::core::handle::Handle;
use crate::logging;
use crate::process::AsyncHandler;
use crate::utils::dirs as nvmd_dirs;
use crate::utils::logging::Type;

/// 与 dev server 的默认端口一致，扩展里配过的 Redirect URL 不用改
const DEFAULT_PORT: u16 = 1420;
/// 与 src/lib/appearance-prefs.ts 的 APPEARANCE_EVENT 一致
const APPEARANCE_EVENT: &str = "__nvmd_prefs__";
/// 桌面端窗口里的 preview-bridge 每 20s 轮询一次，超过这个时长算掉线
const WORKER_TTL_MS: u64 = 45_000;
/// 单条命令（如 下载 node）最多等这么久
const CALL_TIMEOUT: Duration = Duration::from_secs(10 * 60);
const MAX_BODY: usize = 16 * 1024 * 1024;
/// 单个本地媒体文件上限，超过就不往内存里读了
const MAX_MEDIA: u64 = 512 * 1024 * 1024;

/// 实际监听端口；0 表示没启动
static PORT: AtomicU16 = AtomicU16::new(0);

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[derive(Clone)]
struct Task {
    id: u64,
    command: String,
    payload: Value,
}

enum BridgeOutcome {
    Ok(Value),
    Err(String),
}

struct Prefs {
    ready: bool,
    values: Map<String, Value>,
}

enum SseFrame {
    Json(String),
    Ping,
}

struct State {
    queue: Mutex<VecDeque<Task>>,
    pending: Mutex<HashMap<u64, oneshot::Sender<BridgeOutcome>>>,
    next_id: AtomicU64,
    last_seen: AtomicU64,
    notify: Notify,
    sse: Mutex<Vec<mpsc::UnboundedSender<SseFrame>>>,
    prefs: Mutex<Prefs>,
}

static STATE: Lazy<State> = Lazy::new(|| State {
    queue: Mutex::new(VecDeque::new()),
    pending: Mutex::new(HashMap::new()),
    next_id: AtomicU64::new(1),
    last_seen: AtomicU64::new(0),
    notify: Notify::new(),
    sse: Mutex::new(Vec::new()),
    prefs: Mutex::new(Prefs {
        ready: false,
        values: Map::new(),
    }),
});

/// 浏览器可访问的首页地址；服务没起来时返回空串
#[tauri::command]
pub fn browser_home_url() -> String {
    let port = PORT.load(Ordering::Relaxed);
    if port == 0 {
        String::new()
    } else {
        format!("http://localhost:{port}/")
    }
}

/// 内置浏览器首页扩展安装包（public/extensions 下同名文件）
const EXTENSION_FILE: &str = "New-Tab-Redirect-hcgnaibeefpfacibeljajkgmdnogiaci.crx";

/// 把打包进应用的扩展安装包写到系统下载目录，返回保存路径。
/// 打包版窗口跑在 tauri 协议上，`<a download>` 不一定能落盘，桌面端走这条命令。
#[tauri::command]
pub fn browser_home_save_extension() -> Result<String, String> {
    let handle = Handle::try_app_handle().ok_or_else(|| "应用尚未初始化".to_string())?;
    let asset = handle
        .asset_resolver()
        .get(format!("/extensions/{EXTENSION_FILE}"))
        .ok_or_else(|| "未找到扩展安装包".to_string())?;
    let dir = dirs::download_dir()
        .or_else(|| dirs::home_dir().map(|home| home.join("Downloads")))
        .ok_or_else(|| "找不到下载目录".to_string())?;
    std::fs::create_dir_all(&dir).map_err(|err| err.to_string())?;
    let target = dir.join(EXTENSION_FILE);
    std::fs::write(&target, asset.bytes()).map_err(|err| err.to_string())?;
    Ok(target.to_string_lossy().to_string())
}

/// 后台起监听；端口被占用时往后顺延 10 个
pub fn start_listener() {
    // dev 下页面由 Vite dev server 提供（中间件已实现同一套协议），不重复起服务
    if cfg!(debug_assertions) {
        return;
    }
    AsyncHandler::spawn(|| async move {
        let mut bound = None;
        for offset in 0..10u16 {
            let port = DEFAULT_PORT + offset;
            if let Ok(listener) = TcpListener::bind(("127.0.0.1", port)).await {
                PORT.store(port, Ordering::Relaxed);
                bound = Some(listener);
                break;
            }
        }
        let Some(listener) = bound else {
            logging!(
                error,
                Type::Server,
                true,
                "Failed to bind browser homepage server on ports {DEFAULT_PORT}..{}",
                DEFAULT_PORT + 10
            );
            return;
        };
        logging!(
            info,
            Type::Server,
            true,
            "Browser homepage listening on http://localhost:{}/",
            PORT.load(Ordering::Relaxed)
        );
        warp::serve(routes()).incoming(listener).run().await;
    });
}

fn worker_online() -> bool {
    let last = STATE.last_seen.load(Ordering::Relaxed);
    last > 0 && now_ms().saturating_sub(last) < WORKER_TTL_MS
}

/// 只接受本机页面与桌面端窗口的跨域调用，挡住外站页面顺手打 localhost
pub(crate) fn origin_allowed(origin: Option<&str>) -> bool {
    let Some(origin) = origin else {
        return true;
    };
    if origin.is_empty() {
        return true;
    }
    let lower = origin.to_ascii_lowercase();
    lower.starts_with("http://localhost")
        || lower.starts_with("https://localhost")
        || lower.starts_with("http://127.0.0.1")
        || lower.starts_with("https://127.0.0.1")
        || lower.starts_with("http://[::1]")
        || lower.starts_with("http://tauri.localhost")
        || lower.starts_with("https://tauri.localhost")
        || lower.starts_with("tauri://localhost")
}

pub(crate) fn json_resp(status: u16, body: &Value) -> Response {
    let mut res = warp::reply::json(body).into_response();
    *res.status_mut() = StatusCode::from_u16(status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
    res
}

fn text_resp(status: u16, text: &'static str) -> Response {
    let mut res = text.into_response();
    *res.status_mut() = StatusCode::from_u16(status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
    res
}

pub(crate) fn json_body() -> impl Filter<Extract = (Value,), Error = warp::Rejection> + Clone {
    warp::body::content_length_limit(MAX_BODY as u64)
        .and(warp::body::bytes())
        .map(|bytes: warp::hyper::body::Bytes| {
            serde_json::from_slice(&bytes).unwrap_or(Value::Null)
        })
}

fn broadcast(event: &str, payload: Value) {
    let frame = json!({ "event": event, "payload": payload }).to_string();
    let mut sse = STATE.sse.lock();
    sse.retain(|tx| tx.unbounded_send(SseFrame::Json(frame.clone())).is_ok());
}

/// 技能与对话是用户数据，完整 JSON 可能远超外观配置的长度，单独放宽长度限制
const DATA_KEYS: [&str; 2] = ["nvmd-llm-skills-v1", "nvmd-llm-conversations-v1"];
const DATA_MAX_LEN: usize = 4 * 1024 * 1024;

/// 与 src/lib/appearance-prefs.ts 同一套键白名单：同步外观 / 技能 / 对话
fn sanitize_appearance(values: &Value) -> Map<String, Value> {
    let mut out = Map::new();
    let Some(obj) = values.as_object() else {
        return out;
    };
    for (key, value) in obj {
        let is_data = DATA_KEYS.contains(&key.as_str());
        let allowed = key == "nvmd-ui-theme"
            || key == "nvmd.ui.updatedAt"
            || key == "nvmd-bookmark-history"
            || key == "nvmd-comment-prefs-v1"
            || is_data
            || key.starts_with("nvmd.background.")
            || key.starts_with("nvmd.snow.");
        if !allowed {
            continue;
        }
        let max_len = if is_data { DATA_MAX_LEN } else { 8192 };
        if value.is_null() {
            out.insert(key.clone(), Value::Null);
        } else if let Some(text) = value.as_str() {
            if text.chars().count() <= max_len {
                out.insert(key.clone(), Value::String(text.to_string()));
            }
        }
    }
    out
}

async fn handle_prefs_get() -> Result<Response, warp::Rejection> {
    let prefs = STATE.prefs.lock();
    Ok(json_resp(
        200,
        &json!({
            "ready": prefs.ready && worker_online(),
            "values": Value::Object(prefs.values.clone()),
        }),
    ))
}

async fn handle_prefs_seed(
    origin: Option<String>,
    body: Value,
) -> Result<Response, warp::Rejection> {
    if !origin_allowed(origin.as_deref()) {
        return Ok(json_resp(403, &json!({ "error": "origin not allowed" })));
    }
    let mut values = sanitize_appearance(body.get("values").unwrap_or(&Value::Null));
    let snapshot = {
        let mut prefs = STATE.prefs.lock();
        // 技能 / 对话是用户数据：中间件里已经存着对端推来的值就别被桌面端启动快照盖掉
        for key in DATA_KEYS {
            if let Some(existing) = prefs.values.get(key).filter(|value| value.is_string()) {
                values.insert(key.to_string(), existing.clone());
            }
        }
        prefs.values = values;
        prefs.ready = true;
        prefs.values.clone()
    };
    broadcast(
        APPEARANCE_EVENT,
        json!({ "values": Value::Object(snapshot) }),
    );
    Ok(json_resp(200, &json!({ "ok": true })))
}

async fn handle_prefs_set(
    origin: Option<String>,
    body: Value,
) -> Result<Response, warp::Rejection> {
    if !origin_allowed(origin.as_deref()) {
        return Ok(json_resp(403, &json!({ "error": "origin not allowed" })));
    }
    let values = sanitize_appearance(body.get("values").unwrap_or(&Value::Null));
    if values.is_empty() {
        return Ok(json_resp(200, &json!({ "ok": true })));
    }
    {
        let mut prefs = STATE.prefs.lock();
        for (key, value) in &values {
            prefs.values.insert(key.clone(), value.clone());
        }
    }
    broadcast(APPEARANCE_EVENT, json!({ "values": Value::Object(values) }));
    Ok(json_resp(200, &json!({ "ok": true })))
}

async fn handle_bridge_status() -> Result<Response, warp::Rejection> {
    Ok(json_resp(200, &json!({ "online": worker_online() })))
}

async fn handle_bridge_next(query: HashMap<String, String>) -> Result<Response, warp::Rejection> {
    let wait = query
        .get("wait")
        .and_then(|value| value.parse::<u64>().ok())
        .unwrap_or(20_000)
        .min(60_000);
    STATE.last_seen.store(now_ms(), Ordering::Relaxed);
    let deadline = tokio::time::Instant::now() + Duration::from_millis(wait);
    loop {
        if let Some(task) = STATE.queue.lock().pop_front() {
            STATE.last_seen.store(now_ms(), Ordering::Relaxed);
            return Ok(json_resp(
                200,
                &json!({ "id": task.id, "command": task.command, "payload": task.payload }),
            ));
        }
        let remaining = deadline.saturating_duration_since(tokio::time::Instant::now());
        if remaining.is_zero() {
            return Ok(StatusCode::NO_CONTENT.into_response());
        }
        let _ = tokio::time::timeout(remaining, STATE.notify.notified()).await;
    }
}

async fn handle_bridge_result(
    origin: Option<String>,
    body: Value,
) -> Result<Response, warp::Rejection> {
    if !origin_allowed(origin.as_deref()) {
        return Ok(json_resp(403, &json!({ "error": "origin not allowed" })));
    }
    STATE.last_seen.store(now_ms(), Ordering::Relaxed);
    let id = body.get("id").and_then(Value::as_u64).unwrap_or(0);
    let outcome = if body.get("ok").and_then(Value::as_bool).unwrap_or(false) {
        BridgeOutcome::Ok(body.get("data").cloned().unwrap_or(Value::Null))
    } else {
        let error = body
            .get("error")
            .and_then(Value::as_str)
            .map(str::to_string)
            .unwrap_or_else(|| "命令执行失败".to_string());
        BridgeOutcome::Err(error)
    };
    if let Some(tx) = STATE.pending.lock().remove(&id) {
        let _ = tx.send(outcome);
    }
    Ok(json_resp(200, &json!({ "ok": true })))
}

async fn handle_bridge_event(
    origin: Option<String>,
    body: Value,
) -> Result<Response, warp::Rejection> {
    if !origin_allowed(origin.as_deref()) {
        return Ok(json_resp(403, &json!({ "error": "origin not allowed" })));
    }
    STATE.last_seen.store(now_ms(), Ordering::Relaxed);
    if let Some(event) = body.get("event").and_then(Value::as_str) {
        let payload = body.get("payload").cloned().unwrap_or(Value::Null);
        broadcast(event, payload);
    }
    Ok(json_resp(200, &json!({ "ok": true })))
}

async fn handle_bridge_events(origin: Option<String>) -> Result<Response, warp::Rejection> {
    if !origin_allowed(origin.as_deref()) {
        return Ok(json_resp(403, &json!({ "error": "origin not allowed" })));
    }
    let (tx, rx) = mpsc::unbounded::<SseFrame>();
    STATE.sse.lock().push(tx.clone());
    // 心跳保持连接活跃；接收端关闭后自动退出
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_secs(15));
        interval.tick().await;
        loop {
            interval.tick().await;
            if tx.unbounded_send(SseFrame::Ping).is_err() {
                break;
            }
        }
    });
    let stream = rx.map(|frame| {
        let event = match frame {
            SseFrame::Json(data) => warp::sse::Event::default().data(data),
            SseFrame::Ping => warp::sse::Event::default().comment("ping"),
        };
        Ok::<_, Infallible>(event)
    });
    Ok(warp::sse::reply(stream).into_response())
}

async fn handle_invoke(origin: Option<String>, body: Value) -> Result<Response, warp::Rejection> {
    if !origin_allowed(origin.as_deref()) {
        return Ok(json_resp(403, &json!({ "error": "origin not allowed" })));
    }
    let Some(command) = body
        .get("command")
        .and_then(Value::as_str)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
    else {
        return Ok(json_resp(400, &json!({ "error": "missing command" })));
    };
    // 桌面端窗口刚启动、还没接上长轮询时稍等一下，别让浏览器首屏直接掉到离线兜底
    if !worker_online() {
        let deadline = tokio::time::Instant::now() + Duration::from_secs(8);
        while !worker_online() && tokio::time::Instant::now() < deadline {
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
    }
    if !worker_online() {
        return Ok(json_resp(503, &json!({ "error": "bridge-offline" })));
    }
    let payload = body.get("payload").cloned().unwrap_or(Value::Null);
    let id = STATE.next_id.fetch_add(1, Ordering::Relaxed);
    let (tx, rx) = oneshot::channel();
    STATE.pending.lock().insert(id, tx);
    STATE.queue.lock().push_back(Task {
        id,
        command,
        payload,
    });
    STATE.notify.notify_one();
    let outcome = match tokio::time::timeout(CALL_TIMEOUT, rx).await {
        Ok(Ok(outcome)) => outcome,
        Ok(Err(_)) => BridgeOutcome::Err("命令执行失败".to_string()),
        Err(_) => {
            STATE.pending.lock().remove(&id);
            BridgeOutcome::Err("命令执行超时（10 分钟）".to_string())
        }
    };
    Ok(match outcome {
        BridgeOutcome::Ok(data) => json_resp(200, &json!({ "ok": true, "data": data })),
        BridgeOutcome::Err(error) => json_resp(200, &json!({ "ok": false, "error": error })),
    })
}

fn media_type(path: &str) -> Option<&'static str> {
    let lower = path.to_ascii_lowercase();
    if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        Some("image/jpeg")
    } else if lower.ends_with(".png") {
        Some("image/png")
    } else if lower.ends_with(".gif") {
        Some("image/gif")
    } else if lower.ends_with(".webp") {
        Some("image/webp")
    } else if lower.ends_with(".mp4") {
        Some("video/mp4")
    } else if lower.ends_with(".webm") {
        Some("video/webm")
    } else if lower.ends_with(".mov") {
        Some("video/quicktime")
    } else {
        None
    }
}

struct ByteRange {
    start: u64,
    end: u64,
}

/// 解析单段 `Range: bytes=...`；不合法（或空文件）返回 None
fn parse_range(header: &str, size: u64) -> Option<ByteRange> {
    let spec = header.trim().strip_prefix("bytes=")?;
    if spec.contains(',') || size == 0 {
        return None;
    }
    let (start_raw, end_raw) = spec.split_once('-')?;
    let (start, end) = if start_raw.is_empty() {
        let suffix: u64 = end_raw.parse().ok()?;
        if suffix == 0 {
            return None;
        }
        (size.saturating_sub(suffix), size - 1)
    } else {
        let start: u64 = start_raw.parse().ok()?;
        let end = if end_raw.is_empty() {
            size - 1
        } else {
            end_raw.parse::<u64>().ok()?.min(size - 1)
        };
        (start, end)
    };
    if start > end || start >= size {
        return None;
    }
    Some(ByteRange { start, end })
}

fn range_not_satisfiable(size: u64) -> Response {
    let mut res = StatusCode::RANGE_NOT_SATISFIABLE.into_response();
    if let Ok(value) = HeaderValue::from_str(&format!("bytes */{size}")) {
        res.headers_mut()
            .insert(warp::http::header::CONTENT_RANGE, value);
    }
    res
}

/// 浏览器主页里的 Bergamot 模型文件：只放行当前数据目录 `bergamot-models` 下解压出来的二进制
fn engine_model_file(path: &std::path::Path) -> bool {
    let ext = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if ext != "bin" && ext != "spm" {
        return false;
    }
    let Ok(home) = nvmd_dirs::nvmd_home_dir() else {
        return false;
    };
    let Ok(root) = home.join("bergamot-models").canonicalize() else {
        return false;
    };
    let Ok(real) = path.canonicalize() else {
        return false;
    };
    real.starts_with(root)
}

/// 浏览器主页里的完整词库 JSON：只放行当前数据目录 `dict/zh-en-dict-full.json`
fn dictionary_pack_file(path: &std::path::Path) -> bool {
    if path.file_name().and_then(|value| value.to_str()) != Some("zh-en-dict-full.json") {
        return false;
    }
    let Ok(home) = nvmd_dirs::nvmd_home_dir() else {
        return false;
    };
    let Ok(real) = path.canonicalize() else {
        return false;
    };
    let Ok(dir) = home.join("dict").canonicalize() else {
        return false;
    };
    real == dir.join("zh-en-dict-full.json")
}

async fn serve_local_media(path: PathBuf, range_header: Option<&str>) -> Response {
    let Some(mime) = media_type(path.to_string_lossy().as_ref())
        .or_else(|| dictionary_pack_file(&path).then_some("application/json; charset=utf-8"))
        .or_else(|| engine_model_file(&path).then_some("application/octet-stream"))
    else {
        return text_resp(415, "unsupported media type");
    };
    let Ok(meta) = tokio::fs::metadata(&path).await else {
        return text_resp(404, "not found");
    };
    if !meta.is_file() || meta.len() > MAX_MEDIA {
        return text_resp(404, "not found");
    }
    let size = meta.len();
    let (status, start, end) = match range_header {
        None => (StatusCode::OK, 0, size.saturating_sub(1)),
        Some(header) => match parse_range(header, size) {
            Some(range) => (StatusCode::PARTIAL_CONTENT, range.start, range.end),
            None => return range_not_satisfiable(size),
        },
    };
    let Ok(mut file) = tokio::fs::File::open(&path).await else {
        return text_resp(404, "not found");
    };
    if start > 0 && file.seek(SeekFrom::Start(start)).await.is_err() {
        return text_resp(500, "seek failed");
    }
    let remaining = if size == 0 { 0 } else { end - start + 1 };
    // 流式发送：大文件动辄几十上百 MB，不能整段读进内存再回应
    let stream = futures::stream::unfold((file, remaining), |(mut file, mut left)| async move {
        if left == 0 {
            return None;
        }
        let chunk = left.min(64 * 1024) as usize;
        let mut buf = vec![0u8; chunk];
        match file.read(&mut buf).await {
            Ok(0) => None,
            Ok(n) => {
                buf.truncate(n);
                left -= n as u64;
                Some((
                    Ok::<_, std::io::Error>(warp::hyper::body::Bytes::from(buf)),
                    (file, left),
                ))
            }
            Err(err) => Some((Err(err), (file, 0))),
        }
    });
    let mut res = warp::reply::stream(stream).into_response();
    *res.status_mut() = status;
    let headers = res.headers_mut();
    headers.insert(
        warp::http::header::CONTENT_TYPE,
        HeaderValue::from_static(mime),
    );
    // 浏览器 <video> 靠 Range 读取头尾元数据；不少 mp4 的 moov 在文件末尾，
    // 不支持 Range 时 Chrome 只能整包下载完再开播，看起来就像"加载很慢"
    headers.insert(
        warp::http::header::ACCEPT_RANGES,
        HeaderValue::from_static("bytes"),
    );
    if status == StatusCode::PARTIAL_CONTENT {
        if let Ok(value) = HeaderValue::from_str(&format!("bytes {start}-{end}/{size}")) {
            headers.insert(warp::http::header::CONTENT_RANGE, value);
        }
    }
    if let Ok(value) = HeaderValue::from_str(&remaining.to_string()) {
        headers.insert(warp::http::header::CONTENT_LENGTH, value);
    }
    res
}

async fn handle_file(
    query: HashMap<String, String>,
    origin: Option<String>,
    range: Option<String>,
) -> Result<Response, warp::Rejection> {
    if !origin_allowed(origin.as_deref()) {
        return Ok(text_resp(403, "origin not allowed"));
    }
    let Some(path) = query.get("path") else {
        return Ok(text_resp(400, "bad path"));
    };
    if path.is_empty() || !std::path::Path::new(path).is_absolute() {
        return Ok(text_resp(400, "bad path"));
    }
    Ok(serve_local_media(PathBuf::from(path), range.as_deref()).await)
}

/// 从打包进应用的资源里取文件（与 tauri 协议同一套解析与 index.html 回退）
async fn handle_static(
    tail: warp::path::Tail,
    range: Option<String>,
) -> Result<Response, warp::Rejection> {
    let Some(handle) = Handle::try_app_handle() else {
        return Ok(text_resp(404, "not found"));
    };
    let path = format!("/{}", tail.as_str());
    let Some(asset) = handle.asset_resolver().get(path) else {
        return Ok(text_resp(404, "not found"));
    };
    let data = asset.bytes();
    let size = data.len() as u64;
    let slice: &[u8] = match range.as_deref() {
        None => data,
        Some(header) => match parse_range(header, size) {
            Some(ByteRange { start, end }) => &data[start as usize..=end as usize],
            None => return Ok(range_not_satisfiable(size)),
        },
    };
    let mut res = slice.to_vec().into_response();
    *res.status_mut() = if range.is_some() {
        StatusCode::PARTIAL_CONTENT
    } else {
        StatusCode::OK
    };
    let headers = res.headers_mut();
    if let Ok(value) = HeaderValue::from_str(asset.mime_type()) {
        headers.insert(warp::http::header::CONTENT_TYPE, value);
    }
    headers.insert(
        warp::http::header::ACCEPT_RANGES,
        HeaderValue::from_static("bytes"),
    );
    if let Some(header) = range.as_deref() {
        if let Some(ByteRange { start, end }) = parse_range(header, size) {
            if let Ok(value) = HeaderValue::from_str(&format!("bytes {start}-{end}/{size}")) {
                headers.insert(warp::http::header::CONTENT_RANGE, value);
            }
        }
    }
    // 浏览器页面不走 Tauri 的 CSP（它的 connect-src 只放行 ipc），这里不带 CSP 头
    headers.insert(
        warp::http::header::CACHE_CONTROL,
        HeaderValue::from_static("no-cache"),
    );
    Ok(res)
}

fn routes()
-> impl Filter<Extract = (impl Reply,), Error = warp::Rejection> + Clone + Send + Sync + 'static {
    let origin = warp::header::optional::<String>("origin");

    let prefs_get = warp::path!("__nvmd__" / "prefs")
        .and(warp::get())
        .and_then(handle_prefs_get);
    let prefs_seed = warp::path!("__nvmd__" / "prefs" / "seed")
        .and(warp::post())
        .and(origin)
        .and(json_body())
        .and_then(handle_prefs_seed);
    let prefs_set = warp::path!("__nvmd__" / "prefs" / "set")
        .and(warp::post())
        .and(warp::header::optional::<String>("origin"))
        .and(json_body())
        .and_then(handle_prefs_set);

    let bridge_status = warp::path!("__nvmd__" / "bridge" / "status")
        .and(warp::get())
        .and_then(handle_bridge_status);
    let bridge_next = warp::path!("__nvmd__" / "bridge" / "next")
        .and(warp::get())
        .and(warp::query::<HashMap<String, String>>())
        .and_then(handle_bridge_next);
    let bridge_result = warp::path!("__nvmd__" / "bridge" / "result")
        .and(warp::post())
        .and(warp::header::optional::<String>("origin"))
        .and(json_body())
        .and_then(handle_bridge_result);
    let bridge_event = warp::path!("__nvmd__" / "bridge" / "event")
        .and(warp::post())
        .and(warp::header::optional::<String>("origin"))
        .and(json_body())
        .and_then(handle_bridge_event);
    let bridge_events = warp::path!("__nvmd__" / "bridge" / "events")
        .and(warp::get())
        .and(warp::header::optional::<String>("origin"))
        .and_then(handle_bridge_events);

    let invoke = warp::path!("__nvmd__" / "invoke")
        .and(warp::post())
        .and(warp::header::optional::<String>("origin"))
        .and(json_body())
        .and_then(handle_invoke);

    let range = warp::header::optional::<String>("range");
    let file = warp::path!("__nvmd__" / "file")
        .and(warp::get())
        .and(warp::query::<HashMap<String, String>>())
        .and(warp::header::optional::<String>("origin"))
        .and(range.clone())
        .and_then(handle_file);
    // 浏览器内嵌终端（打包版没有 Vite 预览插件，这里补齐同一套 /__nvmd__/pty/* 协议）
    let pty = super::pty_web::routes();
    // 静态文件兜底：未知路径由 asset_resolver 回退到 index.html
    let static_files = warp::get()
        .and(warp::path::tail())
        .and(range)
        .and_then(handle_static);

    let cors = warp::cors()
        .allow_origins([
            "http://localhost:1420",
            "http://127.0.0.1:1420",
            "http://localhost:1421",
            "http://127.0.0.1:1421",
            "http://tauri.localhost",
            "https://tauri.localhost",
            "tauri://localhost",
        ])
        .allow_methods(["GET", "POST", "OPTIONS"])
        .allow_headers(["content-type"])
        .build();

    prefs_get
        .or(prefs_seed)
        .or(prefs_set)
        .or(bridge_status)
        .or(bridge_next)
        .or(bridge_result)
        .or(bridge_event)
        .or(bridge_events)
        .or(invoke)
        .or(file)
        .or(pty)
        .or(static_files)
        .with(cors)
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn spawn_server() -> String {
        let listener = TcpListener::bind(("127.0.0.1", 0)).await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            warp::serve(routes()).incoming(listener).run().await;
        });
        format!("http://{addr}")
    }

    fn client() -> reqwest::Client {
        reqwest::Client::builder().no_proxy().build().unwrap()
    }

    #[test]
    fn appearance_whitelist_only_keeps_ui_keys() {
        let values = json!({
            "nvmd-ui-theme": "dark",
            "nvmd.background.panelAlpha": "40",
            "nvmd.snow.enabled": "1",
            "nvmd-ui-theme.evil": "x",
            "other": "y",
            "nvmd-snow-bad": 12,
        });
        let out = sanitize_appearance(&values);
        let mut keys: Vec<_> = out.keys().cloned().collect();
        keys.sort();
        assert_eq!(
            keys,
            vec![
                "nvmd-ui-theme",
                "nvmd.background.panelAlpha",
                "nvmd.snow.enabled"
            ]
        );
    }

    #[test]
    fn parse_range_supports_prefix_and_suffix() {
        let open = parse_range("bytes=0-", 100).unwrap();
        assert_eq!((open.start, open.end), (0, 99));
        let mid = parse_range("bytes=10-19", 100).unwrap();
        assert_eq!((mid.start, mid.end), (10, 19));
        let tail = parse_range("bytes=-20", 100).unwrap();
        assert_eq!((tail.start, tail.end), (80, 99));
        let clamped = parse_range("bytes=90-999", 100).unwrap();
        assert_eq!((clamped.start, clamped.end), (90, 99));
        assert!(parse_range("bytes=100-", 100).is_none());
        assert!(parse_range("bytes=20-10", 100).is_none());
        assert!(parse_range("bytes=0-", 0).is_none());
        assert!(parse_range("items=0-1", 100).is_none());
        assert!(parse_range("bytes=0-1,5-6", 100).is_none());
    }

    #[tokio::test]
    async fn prefs_sync_respects_origin() {
        let base = spawn_server().await;
        let http = client();

        let evil = http
            .post(format!("{base}/__nvmd__/prefs/seed"))
            .header("origin", "https://evil.example")
            .header("content-type", "application/json")
            .body(r#"{"values":{"nvmd-ui-theme":"light"}}"#)
            .send()
            .await
            .unwrap();
        assert_eq!(evil.status().as_u16(), 403);

        let seed = http
            .post(format!("{base}/__nvmd__/prefs/seed"))
            .header("origin", "http://tauri.localhost")
            .header("content-type", "application/json")
            .body(r#"{"values":{"nvmd-ui-theme":"dark","nvmd.background.panelAlpha":"40"}}"#)
            .send()
            .await
            .unwrap();
        assert_eq!(seed.status().as_u16(), 200);
        assert_eq!(
            seed.headers()
                .get("access-control-allow-origin")
                .and_then(|v| v.to_str().ok()),
            Some("http://tauri.localhost")
        );

        let got = http
            .get(format!("{base}/__nvmd__/prefs"))
            .send()
            .await
            .unwrap();
        let body: Value = got.json().await.unwrap();
        assert_eq!(body["values"]["nvmd-ui-theme"], "dark");

        let set = http
            .post(format!("{base}/__nvmd__/prefs/set"))
            .header("origin", "http://localhost:1420")
            .header("content-type", "application/json")
            .body(r#"{"values":{"nvmd.snow.enabled":"0"}}"#)
            .send()
            .await
            .unwrap();
        assert_eq!(set.status().as_u16(), 200);
        let got = http
            .get(format!("{base}/__nvmd__/prefs"))
            .send()
            .await
            .unwrap();
        let body: Value = got.json().await.unwrap();
        assert_eq!(body["values"]["nvmd.snow.enabled"], "0");
        assert_eq!(body["values"]["nvmd-ui-theme"], "dark");

        // 桌面端窗口（tauri.localhost）跨域预检要放行
        let preflight = http
            .request(reqwest::Method::OPTIONS, format!("{base}/__nvmd__/invoke"))
            .header("origin", "http://tauri.localhost")
            .header("access-control-request-method", "POST")
            .header("access-control-request-headers", "content-type")
            .send()
            .await
            .unwrap();
        assert_eq!(preflight.status().as_u16(), 200);
        assert_eq!(
            preflight
                .headers()
                .get("access-control-allow-origin")
                .and_then(|v| v.to_str().ok()),
            Some("http://tauri.localhost")
        );
    }

    #[tokio::test]
    async fn invoke_is_relayed_through_long_poll_bridge() {
        let base = spawn_server().await;
        let http = client();
        STATE.last_seen.store(now_ms(), Ordering::Relaxed);

        let invoke = {
            let http = http.clone();
            let url = format!("{base}/__nvmd__/invoke");
            tokio::spawn(async move {
                http.post(url)
                    .header("origin", "http://localhost:1420")
                    .header("content-type", "application/json")
                    .body(r#"{"command":"read_settings","payload":{"a":1}}"#)
                    .send()
                    .await
                    .unwrap()
                    .json::<Value>()
                    .await
                    .unwrap()
            })
        };

        tokio::time::sleep(Duration::from_millis(120)).await;
        let next = http
            .get(format!("{base}/__nvmd__/bridge/next?wait=2000"))
            .send()
            .await
            .unwrap();
        assert_eq!(next.status().as_u16(), 200);
        let task: Value = next.json().await.unwrap();
        assert_eq!(task["command"], "read_settings");
        let id = task["id"].as_u64().unwrap();

        let result = http
            .post(format!("{base}/__nvmd__/bridge/result"))
            .header("origin", "http://localhost:1420")
            .header("content-type", "application/json")
            .body(json!({ "id": id, "ok": true, "data": { "ok": true } }).to_string())
            .send()
            .await
            .unwrap();
        assert_eq!(result.status().as_u16(), 200);

        let body = invoke.await.unwrap();
        assert_eq!(body["ok"], true);
        assert_eq!(body["data"]["ok"], true);
    }
}
