//! 请求监听（记录型网关）。
//!
//! 本机起一个入口 `http://127.0.0.1:4789/g/<完整目标地址>`：把站点里的 baseURL
//! 指过来，请求原样转发到目标地址，同时落一条记录（方法、状态码、耗时、查询参数、
//! 自定义请求/响应头，以及限长后的请求体、响应体原文）。
//!
//! 只对用户保存过的地址生效——它不是开放代理，别的地址一律 409 拒绝。
//! 地址挂在「项目」下，一个项目可以配多个地址，页面按项目切换着看。
//! 记录按自然日切文件：`~/.nvmd/netlog/YYYY-MM-DD.jsonl`，内存里只留最近的
//! `MAX_HITS` 条，页面通过事件刷新。

use std::{
    collections::HashSet,
    convert::Infallible,
    fs::{self, OpenOptions},
    io::Write,
    path::PathBuf,
    sync::{
        Mutex, OnceLock,
        atomic::{AtomicU16, Ordering},
    },
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use chrono::TimeZone;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use warp::{Filter, http::HeaderValue};

use super::{CmdResult, StringifyErr};
use crate::process::AsyncHandler;
use crate::utils::dirs as nvmd_dirs;

/// 前端监听这个事件刷新列表
pub const NETLOG_CHANGED_EVENT: &str = "nvmd-netlog-changed";
/// 默认端口；被占用时往后找 10 个
const DEFAULT_PORT: u16 = 4789;
/// 内存里保留的最近条数（更早的按天从文件读）。
/// 现在每条还带请求/响应体，调小一点，别让内存跟着流量一起涨。
const MAX_HITS: usize = 600;
/// 单个请求体上限，超过的不转发，防止把内存吃穿
const MAX_BODY: usize = 8 * 1024 * 1024;
/// 单条记录里存下来的请求/响应体上限（超出截断并打标记）
const MAX_STORE_BODY: usize = 24 * 1024;
/// 老用户没有项目文件时，把旧的目标列表并进这个项目
const DEFAULT_PROJECT_NAME: &str = "默认项目";

/// 需要剔除的逐跳请求头：转发这些会让上游/下游都不认
const HOP_HEADERS: [&str; 12] = [
    "host",
    "content-length",
    "connection",
    "keep-alive",
    "transfer-encoding",
    "upgrade",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailer",
    "accept-encoding",
    "expect",
];

/// 浏览器自己加的样板请求头，不算「自定义」，记下来只会把展示区塞满
const REQ_HEADER_SKIP: [&str; 16] = [
    "accept",
    "accept-encoding",
    "accept-language",
    "cache-control",
    "connection",
    "content-length",
    "content-type",
    "cookie",
    "dnt",
    "host",
    "origin",
    "pragma",
    "priority",
    "referer",
    "upgrade",
    "user-agent",
];

/// 响应侧的样板头同理
const RES_HEADER_SKIP: [&str; 11] = [
    "cache-control",
    "connection",
    "content-encoding",
    "content-length",
    "content-type",
    "date",
    "etag",
    "server",
    "transfer-encoding",
    "vary",
    "keep-alive",
];

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct NetBase {
    pub id: String,
    /// 归一化后的目标基址，无尾部斜杠，例如 `https://api.example.com`
    pub base: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct NetProject {
    pub id: String,
    pub name: String,
    /// 这个项目下的监听地址，可以有多个
    #[serde(default)]
    pub bases: Vec<NetBase>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct NetHit {
    pub id: String,
    /// 毫秒时间戳
    pub at: u64,
    /// 本地自然日，页面按它分组
    pub day: String,
    pub method: String,
    /// 真实目标地址（含 query）
    pub url: String,
    pub host: String,
    /// 不含 query，用来做分类
    pub path: String,
    pub query: String,
    /// 0 表示没拿到响应（连接失败）
    pub status: u16,
    pub ms: u64,
    pub size: u64,
    pub error: Option<String>,
    /// 命中的项目；旧记录没有这个字段，页面按地址前缀兜底
    pub project_id: Option<String>,
    /// 用户自己加的请求头（已滤掉浏览器样板头）
    #[serde(default)]
    pub req_headers: Vec<(String, String)>,
    #[serde(default)]
    pub res_headers: Vec<(String, String)>,
    /// 请求 content-type，页面据此判断要不要当 JSON 拆
    pub req_type: Option<String>,
    /// 请求体（文本类才存，二进制只留一句说明）
    pub req_body: Option<String>,
    /// 请求体超长被截断了
    #[serde(default)]
    pub req_truncated: bool,
    pub res_type: Option<String>,
    /// 响应体（同上）
    pub res_body: Option<String>,
    #[serde(default)]
    pub res_truncated: bool,
}

#[derive(Serialize, Deserialize, Default)]
struct ProjectStore {
    projects: Vec<NetProject>,
}

/// 旧版本只有一份扁平的目标列表，用来做一次性迁移
#[derive(Deserialize, Default)]
struct LegacyTargetStore {
    #[serde(default)]
    targets: Vec<NetBase>,
}

static PROJECT_LOCK: Mutex<()> = Mutex::new(());
static HITS: Mutex<Vec<NetHit>> = Mutex::new(Vec::new());
static LOADED: Mutex<bool> = Mutex::new(false);
static APP: OnceLock<AppHandle> = OnceLock::new();
static PORT: AtomicU16 = AtomicU16::new(0);
static SEQ: AtomicU16 = AtomicU16::new(0);
static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();

fn netlog_dir() -> CmdResult<PathBuf> {
    let dir = nvmd_dirs::nvmd_home_dir()
        .stringify_err()?
        .join("netlog");
    fs::create_dir_all(&dir).stringify_err()?;
    Ok(dir)
}

fn projects_path() -> CmdResult<PathBuf> {
    Ok(nvmd_dirs::nvmd_home_dir()
        .stringify_err()?
        .join("netlog-projects.json"))
}

/// 旧版目标列表的位置，只在迁移时读一次
fn legacy_targets_path() -> CmdResult<PathBuf> {
    Ok(nvmd_dirs::nvmd_home_dir()
        .stringify_err()?
        .join("netlog-targets.json"))
}

fn day_path(day: &str) -> CmdResult<PathBuf> {
    // day 只接受 YYYY-MM-DD，别让它变成路径穿越
    if day.len() != 10
        || !day
            .chars()
            .all(|c| c.is_ascii_digit() || c == '-')
    {
        return Err("日期格式不合法".into());
    }
    Ok(netlog_dir()?.join(format!("{day}.jsonl")))
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// 手工操作频率下够用；真撞上了也不影响功能，只是 id 重复
fn new_id() -> String {
    format!(
        "{:x}{:02x}",
        now_ms(),
        SEQ.fetch_add(1, Ordering::Relaxed) % 256
    )
}

/// 本地自然日（不能用 UTC，否则跨时区与用户看到的日期对不上）
fn day_key(at_ms: u64) -> String {
    chrono::Local
        .timestamp_opt((at_ms / 1000) as i64, 0)
        .single()
        .map(|d| d.format("%Y-%m-%d").to_string())
        .unwrap_or_default()
}

fn read_projects() -> CmdResult<ProjectStore> {
    let path = projects_path()?;
    if path.exists() {
        let raw = fs::read_to_string(&path).stringify_err()?;
        return Ok(serde_json::from_str(&raw).unwrap_or_default());
    }

    // 首次运行：把旧版的目标列表收进一个默认项目，别让用户白配
    let legacy: LegacyTargetStore = fs::read_to_string(legacy_targets_path()?)
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default();
    let store = ProjectStore {
        projects: vec![NetProject {
            id: new_id(),
            name: DEFAULT_PROJECT_NAME.to_string(),
            bases: legacy.targets,
        }],
    };
    write_projects(&store)?;
    Ok(store)
}

fn write_projects(store: &ProjectStore) -> CmdResult<()> {
    let path = projects_path()?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).stringify_err()?;
    }
    let raw = serde_json::to_string_pretty(store).stringify_err()?;
    // 先写临时文件再换名，写一半断电也不会把配置写成空
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, raw).stringify_err()?;
    fs::rename(&tmp, &path).stringify_err()
}

/// `https://api.foo.com/` → `https://api.foo.com`
fn normalize_base(raw: &str) -> Result<String, String> {
    let base = raw.trim().trim_end_matches('/');
    if base.is_empty() {
        return Err("地址不能为空".into());
    }
    let parsed = reqwest::Url::parse(base).map_err(|_| "地址格式不合法".to_string())?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err("只支持 http / https 地址".into());
    }
    if parsed.host_str().unwrap_or_default().is_empty() {
        return Err("地址缺少域名".into());
    }
    Ok(base.to_string())
}

/// 这个地址属于哪个项目（取最长匹配，避免被外层地址抢走）
fn match_project(url: &str) -> Option<(NetProject, NetBase)> {
    let store = read_projects().ok()?;
    let mut best: Option<(NetProject, NetBase)> = None;
    for project in store.projects {
        for base in project.bases.clone() {
            let Some(rest) = url.strip_prefix(&base.base) else {
                continue;
            };
            // 必须在路径/域名边界上：`/api` 不能吃掉 `/api2`
            if !(rest.is_empty() || rest.starts_with('/') || rest.starts_with('?')) {
                continue;
            }
            let longer = best
                .as_ref()
                .map(|(_, current)| base.base.len() > current.base.len())
                .unwrap_or(true);
            if longer {
                best = Some((project.clone(), base));
            }
        }
    }
    best
}

fn belongs(hit: &NetHit, project: &NetProject) -> bool {
    match &hit.project_id {
        Some(id) => id == &project.id,
        // 旧记录没有 projectId，退回按地址前缀判断
        None => project
            .bases
            .iter()
            .any(|base| hit.url.starts_with(&base.base)),
    }
}

fn load_recent_into_memory() {
    let Ok(mut loaded) = LOADED.lock() else {
        return;
    };
    if *loaded {
        return;
    }
    *loaded = true;

    let Ok(dir) = netlog_dir() else {
        return;
    };
    let Ok(entries) = fs::read_dir(&dir) else {
        return;
    };
    let mut files: Vec<PathBuf> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|ext| ext == "jsonl"))
        .collect();
    files.sort();
    // 只回填最近两天，更早的按需读文件
    let take = files.len().saturating_sub(2);
    let mut hits = Vec::new();
    for path in &files[take..] {
        let Ok(raw) = fs::read_to_string(path) else {
            continue;
        };
        for line in raw.lines() {
            if let Ok(hit) = serde_json::from_str::<NetHit>(line) {
                hits.push(hit);
            }
        }
    }
    hits.sort_by_key(|hit| hit.at);
    if hits.len() > MAX_HITS {
        hits.drain(..hits.len() - MAX_HITS);
    }
    if let Ok(mut cache) = HITS.lock() {
        *cache = hits;
    }
}

/// 文本类响应才值得存：图片/字体/压缩包存下来也看不懂
fn is_textual(content_type: &str) -> bool {
    let ct = content_type.to_ascii_lowercase();
    ct.starts_with("text/")
        || ct.contains("json")
        || ct.contains("xml")
        || ct.contains("javascript")
        || ct.contains("x-www-form-urlencoded")
        || ct.contains("graphql")
}

/// 把 body 裁到可存储的长度；二进制与压缩体只留一行说明
fn capture_body(
    bytes: &[u8],
    content_type: Option<&str>,
    encoding: Option<&str>,
) -> (Option<String>, bool) {
    if bytes.is_empty() {
        return (None, false);
    }
    let ct = content_type.unwrap_or_default();
    if let Some(enc) = encoding.filter(|e| !e.is_empty() && !e.eq_ignore_ascii_case("identity")) {
        return (Some(format!("<压缩响应 {enc} · {} bytes>", bytes.len())), false);
    }
    if !ct.is_empty() && !is_textual(ct) {
        return (Some(format!("<二进制 {} bytes · {ct}>", bytes.len())), false);
    }
    let truncated = bytes.len() > MAX_STORE_BODY;
    let slice = &bytes[..bytes.len().min(MAX_STORE_BODY)];
    match std::str::from_utf8(slice) {
        Ok(text) => (Some(text.to_string()), truncated),
        // 没声明 content-type 但其实是二进制
        Err(_) => (Some(format!("<二进制 {} bytes>", bytes.len())), false),
    }
}

/// 只留用户自己加的 header，浏览器补的那一堆会被过滤掉
fn custom_headers(headers: &warp::http::HeaderMap, skip: &[&str]) -> Vec<(String, String)> {
    let mut out = Vec::new();
    for (name, value) in headers.iter() {
        let key = name.as_str();
        if skip.contains(&key)
            || key.starts_with("sec-")
            || key.starts_with("proxy-")
            || key.starts_with("access-control-")
        {
            continue;
        }
        if let Ok(text) = value.to_str() {
            out.push((key.to_string(), text.to_string()));
        }
    }
    out
}

fn record(hit: NetHit) {
    let day = hit.day.clone();
    if let Ok(path) = day_path(&day) {
        if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(&path) {
            if let Ok(line) = serde_json::to_string(&hit) {
                let _ = writeln!(file, "{line}");
            }
        }
    }

    load_recent_into_memory();
    if let Ok(mut cache) = HITS.lock() {
        cache.push(hit);
        cache.sort_by_key(|h| h.at);
        if cache.len() > MAX_HITS {
            let drop = cache.len() - MAX_HITS;
            cache.drain(..drop);
        }
    }
    if let Some(app) = APP.get() {
        let _ = app.emit(NETLOG_CHANGED_EVENT, ());
    }
}

fn client() -> &'static reqwest::Client {
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .timeout(Duration::from_secs(60))
            .redirect(reqwest::redirect::Policy::none())
            .user_agent("nvm-desktop-modded/netlog")
            .build()
            .unwrap_or_default()
    })
}

type GateResponse = warp::http::Response<warp::hyper::body::Bytes>;

fn with_cors(mut resp: GateResponse) -> GateResponse {
    let headers = resp.headers_mut();
    headers.insert(
        "access-control-allow-origin",
        HeaderValue::from_static("*"),
    );
    headers.insert(
        "access-control-allow-headers",
        HeaderValue::from_static("*"),
    );
    headers.insert(
        "access-control-allow-methods",
        HeaderValue::from_static("GET,POST,PUT,PATCH,DELETE,OPTIONS,HEAD"),
    );
    headers.insert(
        "access-control-expose-headers",
        HeaderValue::from_static("*"),
    );
    headers.insert(
        "access-control-max-age",
        HeaderValue::from_static("86400"),
    );
    resp
}

fn text_response(status: u16, message: &str) -> GateResponse {
    let mut resp = GateResponse::new(warp::hyper::body::Bytes::from(message.to_string()));
    *resp.status_mut() = warp::http::StatusCode::from_u16(status)
        .unwrap_or(warp::http::StatusCode::INTERNAL_SERVER_ERROR);
    resp.headers_mut().insert(
        "content-type",
        HeaderValue::from_static("application/json; charset=utf-8"),
    );
    with_cors(resp)
}

async fn handle_gateway(
    tail: warp::path::Tail,
    method: warp::http::Method,
    headers: warp::http::HeaderMap,
    query: String,
    body: warp::hyper::body::Bytes,
) -> Result<GateResponse, Infallible> {
    let mut url = tail.as_str().to_string();
    if !query.is_empty() {
        url.push('?');
        url.push_str(&query);
    }

    // 跨域预检不该被记成业务请求，直接放行
    if method == warp::http::Method::OPTIONS {
        let mut resp = GateResponse::new(warp::hyper::body::Bytes::new());
        *resp.status_mut() = warp::http::StatusCode::NO_CONTENT;
        return Ok(with_cors(resp));
    }

    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Ok(text_response(
            400,
            "{\"error\":\"需要 http(s) 目标地址，形如 /g/https://api.example.com/users\"}",
        ));
    }

    let Some((project, _base)) = match_project(&url) else {
        return Ok(text_response(
            409,
            "{\"error\":\"这个地址没有保存到任何项目，先在「请求监听」里保存它\"}",
        ));
    };

    let parsed = reqwest::Url::parse(&url).ok();
    let host = parsed
        .as_ref()
        .and_then(|u| u.host_str())
        .unwrap_or_default()
        .to_string();
    let path = parsed
        .as_ref()
        .map(|u| u.path().to_string())
        .unwrap_or_default();
    let query_string = parsed
        .as_ref()
        .map(|u| u.query().unwrap_or_default().to_string())
        .unwrap_or_default();

    let mut request = client().request(method.clone(), &url);
    let mut sent: HashSet<&str> = HashSet::new();
    for (name, value) in headers.iter() {
        let key = name.as_str();
        if HOP_HEADERS.contains(&key) || key.starts_with("sec-") || !sent.insert(key) {
            continue;
        }
        request = request.header(name, value);
    }

    let req_type = headers
        .get("content-type")
        .and_then(|value| value.to_str().ok())
        .map(str::to_string);
    // 只在转发前采一次：body 稍后会被移交给 reqwest
    let (req_body, req_truncated) = capture_body(&body, req_type.as_deref(), None);
    let req_headers = custom_headers(&headers, &REQ_HEADER_SKIP);

    if body.len() > MAX_BODY {
        return Ok(text_response(413, "{\"error\":\"请求体太大\"}"));
    }
    if !body.is_empty() {
        request = request.body(body.to_vec());
    }

    let started = Instant::now();
    let at = now_ms();
    let hit_id = new_id();

    match request.send().await {
        Ok(upstream) => {
            let status = upstream.status().as_u16();
            let response_headers = upstream.headers().clone();
            let bytes = upstream.bytes().await.unwrap_or_default();
            let elapsed = started.elapsed().as_millis() as u64;

            let mut resp = GateResponse::new(bytes.clone());
            *resp.status_mut() = warp::http::StatusCode::from_u16(status)
                .unwrap_or(warp::http::StatusCode::BAD_GATEWAY);
            for (name, value) in response_headers.iter() {
                let key = name.as_str();
                // 不解压响应体（没开 gzip 特性），所以 content-encoding 必须原样带回去
                if HOP_HEADERS.contains(&key) {
                    continue;
                }
                resp.headers_mut().append(name, value.clone());
            }

            let res_type = response_headers
                .get("content-type")
                .and_then(|value| value.to_str().ok())
                .map(str::to_string);
            let encoding = response_headers
                .get("content-encoding")
                .and_then(|value| value.to_str().ok());
            let (res_body, res_truncated) = capture_body(&bytes, res_type.as_deref(), encoding);
            let res_headers = custom_headers(&response_headers, &RES_HEADER_SKIP);

            record(NetHit {
                id: hit_id,
                at,
                day: day_key(at),
                method: method.as_str().to_string(),
                url,
                host,
                path,
                query: query_string,
                status,
                ms: elapsed,
                size: bytes.len() as u64,
                error: None,
                project_id: Some(project.id),
                req_headers,
                res_headers,
                req_type,
                req_body,
                req_truncated,
                res_type,
                res_body,
                res_truncated,
            });

            Ok(with_cors(resp))
        }
        Err(err) => {
            let elapsed = started.elapsed().as_millis() as u64;
            record(NetHit {
                id: hit_id,
                at,
                day: day_key(at),
                method: method.as_str().to_string(),
                url,
                host,
                path,
                query: query_string,
                status: 0,
                ms: elapsed,
                size: 0,
                error: Some(err.to_string()),
                project_id: Some(project.id),
                req_headers,
                res_headers: Vec::new(),
                req_type,
                req_body,
                req_truncated,
                res_type: None,
                res_body: None,
                res_truncated: false,
            });
            Ok(text_response(
                502,
                "{\"error\":\"转发失败，目标地址没有响应\"}",
            ))
        }
    }
}

/// 网关路由：`/g/<完整目标地址>` 转发并记录，`/` 给一句健康检查
fn gateway_routes() -> impl Filter<Extract = (GateResponse,), Error = warp::Rejection>
+ Clone
+ Send
+ Sync
+ 'static {
    let gateway = warp::path("g")
        .and(warp::path::tail())
        .and(warp::method())
        .and(warp::header::headers_cloned())
        .and(
            warp::query::raw()
                .or(warp::any().map(String::new))
                .unify(),
        )
        // 不用 content_length_limit：GET 没有 content-length 会被它拒成 411
        .and(warp::body::bytes())
        .and_then(handle_gateway);

    let root = warp::path::end().map(|| {
        let port = PORT.load(Ordering::Relaxed);
        let projects = read_projects().map(|s| s.projects.len()).unwrap_or(0);
        text_response(
            200,
            &format!(
                "{{\"app\":\"nvm-desktop netlog\",\"port\":{port},\"projects\":{projects}}}"
            ),
        )
    });

    gateway.or(root).unify()
}

/// 后台起监听。端口被占用时往后顺延，实际端口通过 `netlog_port` 读。
pub fn start_listener(app: AppHandle) {
    let _ = APP.set(app);
    AsyncHandler::spawn(|| async move {
        // 自己绑端口：warp 的 bind 失败会 panic，换个端口重试更稳
        let mut bound = None;
        for offset in 0..10u16 {
            let port = DEFAULT_PORT + offset;
            if let Ok(listener) = tokio::net::TcpListener::bind(("127.0.0.1", port)).await {
                PORT.store(port, Ordering::Relaxed);
                bound = Some(listener);
                break;
            }
        }
        if let Some(listener) = bound {
            warp::serve(gateway_routes()).incoming(listener).run().await;
        }
    });
}

#[tauri::command]
pub fn netlog_port() -> u16 {
    PORT.load(Ordering::Relaxed)
}

#[tauri::command]
pub fn netlog_projects() -> CmdResult<Vec<NetProject>> {
    let _guard = PROJECT_LOCK.lock().map_err(|e| e.to_string())?;
    Ok(read_projects()?.projects)
}

#[tauri::command]
pub fn netlog_add_project(name: String) -> CmdResult<Vec<NetProject>> {
    let name = name.trim();
    if name.is_empty() {
        return Err("项目名不能为空".into());
    }
    if name.chars().count() > 40 {
        return Err("项目名太长".into());
    }
    let _guard = PROJECT_LOCK.lock().map_err(|e| e.to_string())?;
    let mut store = read_projects()?;
    if !store.projects.iter().any(|p| p.name == name) {
        store.projects.push(NetProject {
            id: new_id(),
            name: name.to_string(),
            bases: Vec::new(),
        });
        write_projects(&store)?;
    }
    Ok(store.projects)
}

/// 把 Node 项目名一次拉过来：同名的跳过，只写一次盘
#[tauri::command]
pub fn netlog_import_projects(names: Vec<String>) -> CmdResult<Vec<NetProject>> {
    let _guard = PROJECT_LOCK.lock().map_err(|e| e.to_string())?;
    let mut store = read_projects()?;
    let mut changed = false;
    for raw in names {
        let name = raw.trim();
        if name.is_empty() || name.chars().count() > 40 {
            continue;
        }
        if store.projects.iter().any(|project| project.name == name) {
            continue;
        }
        store.projects.push(NetProject {
            id: new_id(),
            name: name.to_string(),
            bases: Vec::new(),
        });
        changed = true;
    }
    if changed {
        write_projects(&store)?;
    }
    Ok(store.projects)
}

#[tauri::command]
pub fn netlog_remove_project(id: String) -> CmdResult<Vec<NetProject>> {
    let _guard = PROJECT_LOCK.lock().map_err(|e| e.to_string())?;
    let mut store = read_projects()?;
    store.projects.retain(|project| project.id != id);
    write_projects(&store)?;
    Ok(store.projects)
}

#[tauri::command]
pub fn netlog_add_base(project_id: String, base: String) -> CmdResult<Vec<NetProject>> {
    let base = normalize_base(&base)?;
    let _guard = PROJECT_LOCK.lock().map_err(|e| e.to_string())?;
    let mut store = read_projects()?;
    let Some(project) = store
        .projects
        .iter_mut()
        .find(|project| project.id == project_id)
    else {
        return Err("项目不存在".into());
    };
    if !project.bases.iter().any(|item| item.base == base) {
        project.bases.push(NetBase {
            id: new_id(),
            base,
        });
        write_projects(&store)?;
    }
    Ok(store.projects)
}

#[tauri::command]
pub fn netlog_remove_base(project_id: String, base_id: String) -> CmdResult<Vec<NetProject>> {
    let _guard = PROJECT_LOCK.lock().map_err(|e| e.to_string())?;
    let mut store = read_projects()?;
    let Some(project) = store
        .projects
        .iter_mut()
        .find(|project| project.id == project_id)
    else {
        return Err("项目不存在".into());
    };
    project.bases.retain(|item| item.id != base_id);
    write_projects(&store)?;
    Ok(store.projects)
}

#[tauri::command]
pub fn netlog_days() -> CmdResult<Vec<String>> {
    let dir = netlog_dir()?;
    let mut days: Vec<String> = fs::read_dir(dir)
        .stringify_err()?
        .flatten()
        .filter_map(|entry| {
            let path = entry.path();
            (path.extension().is_some_and(|ext| ext == "jsonl"))
                .then(|| path.file_stem()?.to_str().map(str::to_string))
                .flatten()
        })
        .collect();
    days.sort();
    days.reverse();
    Ok(days)
}

#[tauri::command]
pub fn netlog_hits(day: String) -> CmdResult<Vec<NetHit>> {
    load_recent_into_memory();

    let (mut cached, saturated): (Vec<NetHit>, bool) = {
        let guard = HITS.lock().map_err(|e| e.to_string())?;
        let hits = guard
            .iter()
            .filter(|hit| hit.day == day)
            .cloned()
            .collect();
        // 内存满了说明早期记录已经被挤掉，这时候不能只信缓存
        (hits, guard.len() >= MAX_HITS)
    };
    cached.sort_by_key(|hit| std::cmp::Reverse(hit.at));

    // 内存里只有最近两天；更早的日期、或者缓存已被挤满时，读当天文件为准
    if !cached.is_empty() && !saturated {
        return Ok(cached);
    }

    let path = day_path(&day)?;
    let Ok(raw) = fs::read_to_string(&path) else {
        return Ok(cached);
    };
    let mut hits: Vec<NetHit> = raw
        .lines()
        .filter_map(|line| serde_json::from_str::<NetHit>(line).ok())
        .collect();
    hits.sort_by_key(|hit| std::cmp::Reverse(hit.at));
    Ok(hits)
}

/// 清空某天（可只清某个项目）；projectId 为空表示整天清掉
#[tauri::command]
pub fn netlog_clear(day: Option<String>, project_id: Option<String>) -> CmdResult<()> {
    let project = project_id.and_then(|id| {
        read_projects()
            .ok()?
            .projects
            .into_iter()
            .find(|project| project.id == id)
    });

    let days = match day {
        Some(day) => vec![day],
        None => netlog_days()?,
    };

    for day in days {
        let path = day_path(&day)?;
        if !path.exists() {
            continue;
        }
        match &project {
            None => {
                let _ = fs::remove_file(&path);
            }
            Some(project) => {
                let raw = fs::read_to_string(&path).stringify_err()?;
                let kept: Vec<&str> = raw
                    .lines()
                    .filter(|line| match serde_json::from_str::<NetHit>(line) {
                        Ok(hit) => !belongs(&hit, project),
                        // 解析不了的旧行原样留着，别顺手删数据
                        Err(_) => true,
                    })
                    .collect();
                if kept.is_empty() {
                    let _ = fs::remove_file(&path);
                } else {
                    let mut text = kept.join("\n");
                    text.push('\n');
                    fs::write(&path, text).stringify_err()?;
                }
            }
        }
    }

    // 直接从文件重建缓存，比手工剔除更不容易漏
    if let Ok(mut cache) = HITS.lock() {
        cache.clear();
    }
    if let Ok(mut loaded) = LOADED.lock() {
        *loaded = false;
    }

    if let Some(app) = APP.get() {
        let _ = app.emit(NETLOG_CHANGED_EVENT, ());
    }
    Ok(())
}

/// 重放时用浏览器 UA：有些站点会按 UA 把脚本请求挡掉
/// （原 UA 被当作样板头过滤了，这里补一个常见的）
const REPLAY_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 \
(KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";

/// 按 id 找一条记录：先看内存，再按日期倒序翻文件（早期的会被挤出缓存）
fn find_hit(id: &str) -> Option<NetHit> {
    load_recent_into_memory();
    if let Ok(cache) = HITS.lock() {
        if let Some(hit) = cache.iter().find(|hit| hit.id == id) {
            return Some(hit.clone());
        }
    }

    let mut days: Vec<String> = fs::read_dir(netlog_dir().ok()?)
        .ok()?
        .filter_map(|entry| entry.ok())
        .filter_map(|entry| entry.file_name().to_str().map(str::to_string))
        .filter(|name| name.len() == 16 && name.ends_with(".jsonl"))
        .map(|name| name[..10].to_string())
        .collect();
    days.sort_by(|a, b| b.cmp(a));

    for day in days {
        let Some(path) = day_path(&day).ok() else {
            continue;
        };
        let Ok(raw) = fs::read_to_string(&path) else {
            continue;
        };
        for line in raw.lines() {
            if let Ok(hit) = serde_json::from_str::<NetHit>(line) {
                if hit.id == id {
                    return Some(hit);
                }
            }
        }
    }
    None
}

/// 重放时能原样带回去的请求体：二进制/压缩那种说明文字不是真实内容
fn replay_body(hit: &NetHit) -> Option<Vec<u8>> {
    let body = hit.req_body.as_ref()?;
    if body.starts_with('<') && body.ends_with('>') && body.contains("bytes>") {
        return None;
    }
    Some(body.as_bytes().to_vec())
}

/// 按原样再发一次：沿用记录里的方法、地址、请求体与自定义头，
/// 新结果同样落一条记录，页面会自己刷新出来。
#[tauri::command]
pub async fn netlog_replay(id: String) -> CmdResult<NetHit> {
    let hit = find_hit(&id).ok_or_else(|| "这条记录已经不在了".to_string())?;
    let method = reqwest::Method::from_bytes(hit.method.as_bytes())
        .map_err(|_| "请求方法不合法".to_string())?;

    let mut request = client().request(method, &hit.url).header("user-agent", REPLAY_UA);
    // content-type 采集时被过滤掉了，但重放必须带上，否则服务端不按 JSON 解析
    if let Some(req_type) = &hit.req_type {
        request = request.header("content-type", req_type);
    }
    for (name, value) in &hit.req_headers {
        let key = name.to_ascii_lowercase();
        if HOP_HEADERS.contains(&key.as_str()) || key == "content-type" {
            continue;
        }
        request = request.header(name.as_str(), value.as_str());
    }
    if let Some(body) = replay_body(&hit) {
        request = request.body(body);
    }

    let started = Instant::now();
    let at = now_ms();
    let next_id = new_id();

    let next = match request.send().await {
        Ok(upstream) => {
            let status = upstream.status().as_u16();
            let headers = upstream.headers().clone();
            let bytes = upstream.bytes().await.unwrap_or_default();
            let res_type = headers
                .get("content-type")
                .and_then(|value| value.to_str().ok())
                .map(str::to_string);
            let encoding = headers
                .get("content-encoding")
                .and_then(|value| value.to_str().ok());
            let (res_body, res_truncated) = capture_body(&bytes, res_type.as_deref(), encoding);

            NetHit {
                id: next_id,
                at,
                day: day_key(at),
                method: hit.method.clone(),
                url: hit.url.clone(),
                host: hit.host.clone(),
                path: hit.path.clone(),
                query: hit.query.clone(),
                status,
                ms: started.elapsed().as_millis() as u64,
                size: bytes.len() as u64,
                error: None,
                project_id: hit.project_id.clone(),
                req_headers: hit.req_headers.clone(),
                res_headers: custom_headers(&headers, &RES_HEADER_SKIP),
                req_type: hit.req_type.clone(),
                req_body: hit.req_body.clone(),
                req_truncated: hit.req_truncated,
                res_type,
                res_body,
                res_truncated,
            }
        }
        Err(err) => NetHit {
            id: next_id,
            at,
            day: day_key(at),
            method: hit.method.clone(),
            url: hit.url.clone(),
            host: hit.host.clone(),
            path: hit.path.clone(),
            query: hit.query.clone(),
            status: 0,
            ms: started.elapsed().as_millis() as u64,
            size: 0,
            error: Some(err.to_string()),
            project_id: hit.project_id.clone(),
            req_headers: hit.req_headers.clone(),
            res_headers: Vec::new(),
            req_type: hit.req_type.clone(),
            req_body: hit.req_body.clone(),
            req_truncated: hit.req_truncated,
            res_type: None,
            res_body: None,
            res_truncated: false,
        },
    };

    record(next.clone());
    Ok(next)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 假上游：把收到的 path 原样吐回去，好断言转发有没有走对
    async fn spawn_echo() -> u16 {
        let route =
            warp::path::tail().map(|tail: warp::path::Tail| format!("tail={}", tail.as_str()));
        let listener = tokio::net::TcpListener::bind(("127.0.0.1", 0))
            .await
            .unwrap();
        let port = listener.local_addr().unwrap().port();
        tokio::spawn(warp::serve(route).incoming(listener).run());
        port
    }

    #[tokio::test]
    async fn forwards_and_records() {
        let home = std::env::temp_dir().join(format!("nvmd-netlog-{}", std::process::id()));
        let _ = fs::remove_dir_all(&home);
        fs::create_dir_all(&home).unwrap();
        unsafe { std::env::set_var("NVMD_HOME", &home) };

        let upstream = spawn_echo().await;
        let projects = netlog_add_project("测试项目".into()).unwrap();
        let project_id = projects.last().unwrap().id.clone();
        netlog_add_base(project_id.clone(), format!("http://127.0.0.1:{upstream}")).unwrap();

        let listener = tokio::net::TcpListener::bind(("127.0.0.1", 0))
            .await
            .unwrap();
        let gateway = listener.local_addr().unwrap().port();
        tokio::spawn(warp::serve(gateway_routes()).incoming(listener).run());
        tokio::time::sleep(Duration::from_millis(150)).await;

        let url =
            format!("http://127.0.0.1:{gateway}/g/http://127.0.0.1:{upstream}/api/users?x=1");
        let resp = client()
            .get(&url)
            .header("x-tenant", "42")
            .send()
            .await
            .unwrap();
        assert_eq!(resp.status(), 200);
        let body = resp.text().await.unwrap();
        assert!(body.contains("api/users"), "上游收到的 path 不对: {body}");

        let hits = netlog_hits(day_key(now_ms())).unwrap();
        assert_eq!(hits.len(), 1, "应该记下一条: {hits:?}");
        assert_eq!(hits[0].method, "GET");
        assert_eq!(hits[0].path, "/api/users");
        assert_eq!(hits[0].query, "x=1");
        assert_eq!(hits[0].status, 200);
        assert_eq!(hits[0].project_id.as_deref(), Some(project_id.as_str()));
        assert!(
            hits[0]
                .req_headers
                .iter()
                .any(|(name, value)| name == "x-tenant" && value == "42"),
            "自定义请求头没记下来: {:?}",
            hits[0].req_headers
        );
        // 响应体要留下来，页面才有「返回参数」可拆
        let res_body = hits[0].res_body.as_deref().unwrap_or_default();
        assert!(res_body.contains("api/users"), "响应体没记下来: {res_body}");

        // POST 的 JSON 请求体也要能拆
        let posted = client()
            .post(&url)
            .header("content-type", "application/json")
            .body(r#"{"name":"a","n":1}"#)
            .send()
            .await
            .unwrap();
        assert_eq!(posted.status(), 200);

        let hits = netlog_hits(day_key(now_ms())).unwrap();
        assert_eq!(hits[0].method, "POST");
        assert_eq!(hits[0].req_type.as_deref(), Some("application/json"));
        assert_eq!(hits[0].req_body.as_deref(), Some(r#"{"name":"a","n":1}"#));

        // 没保存过的地址必须是 409，不能变成开放代理
        let denied = client()
            .get(format!(
                "http://127.0.0.1:{gateway}/g/http://127.0.0.1:1/nope"
            ))
            .send()
            .await
            .unwrap();
        assert_eq!(denied.status(), 409);

        let _ = fs::remove_dir_all(&home);
    }
}
