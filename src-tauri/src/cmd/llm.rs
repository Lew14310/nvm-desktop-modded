//! 本地大模型（Qwen3.5-4B GGUF）导入与推理引擎管理：
//! - 模型以 `.zip`（含一个 `.gguf`）或 `.gguf` 文件在「设置 → 翻译」导入，
//!   解压/复制到 `<数据目录>/llm-models/model.gguf`，不进安装包
//! - 推理进程用随应用内置的 llama.cpp `llama-server`（`resources/llama/<平台>/`），
//!   只在首次提问时启动并监听 `127.0.0.1` 随机端口，前端直接向它流式请求
//! - 模型变更时清掉运行中的服务并发事件，前端收到后重置状态

use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::OnceLock;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use tauri::{Emitter, Manager};
use zip::ZipArchive;

use super::CmdResult;
use crate::utils::dirs;

const MODEL_DIR: &str = "llm-models";
const MODEL_STAGING: &str = "llm-models.tmp";
const MODEL_FILE: &str = "model.gguf";
const META_FILE: &str = "llm-model.json";
const LOG_FILE: &str = "server.log";
/// 模型体积上限：8GB，足够 4B/8B 的 Q4~Q8 量化
const MAX_MODEL_BYTES: u64 = 8 * 1024 * 1024 * 1024;
/// 上下文窗口：前端只带最近几轮短对话，4K 足够且 KV 缓存更省、首字更快
const SERVER_CTX: &str = "4096";

pub const LLM_CHANGED_EVENT: &str = "nvmd-llm-changed";
/// 本地推理服务启停广播：让桌面端与网页预览的挂载状态实时一致
pub const LLM_ENGINE_EVENT: &str = "nvmd-llm-engine-changed";

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct StoredLlmMeta {
    #[serde(default)]
    name: String,
    #[serde(default)]
    bytes: u64,
    #[serde(default)]
    imported_at: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LlmModelStatus {
    pub installed: bool,
    pub name: String,
    pub bytes: u64,
    pub imported_at: u64,
    /// 模型文件绝对路径；未安装时为空
    pub path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LlmServerInfo {
    pub port: u16,
    /// 每次启动随机生成的本地访问密钥，前端以 Bearer 头带上，避免其他网页盗用本地端口
    pub api_key: String,
}

struct RunningServer {
    child: Child,
    port: u16,
    api_key: String,
}

/// 本地推理服务当前是否在运行（跨窗口 / 网页共享）
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LlmEngineStatus {
    pub running: bool,
}

static SERVER: OnceLock<Mutex<Option<RunningServer>>> = OnceLock::new();
static START_LOCK: Mutex<()> = Mutex::new(());

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn server_slot() -> &'static Mutex<Option<RunningServer>> {
    SERVER.get_or_init(|| Mutex::new(None))
}

fn llm_paths() -> Result<(PathBuf, PathBuf), String> {
    let base = dirs::nvmd_home_dir().map_err(|err| format!("无法定位数据目录：{err}"))?;
    Ok((base.join(MODEL_DIR), base.join(MODEL_STAGING)))
}

fn log_tail(path: &Path) -> String {
    let bytes = fs::read(path).unwrap_or_default();
    let start = bytes.len().saturating_sub(1600);
    let text = String::from_utf8_lossy(&bytes[start..]);
    let text = text.trim();
    if text.chars().count() > 500 {
        text.chars()
            .rev()
            .take(500)
            .collect::<String>()
            .chars()
            .rev()
            .collect()
    } else {
        text.to_string()
    }
}

fn llm_status_sync() -> Result<LlmModelStatus, String> {
    let (dir, _) = llm_paths()?;
    let model = dir.join(MODEL_FILE);
    let empty = LlmModelStatus {
        installed: false,
        name: String::new(),
        bytes: 0,
        imported_at: 0,
        path: String::new(),
    };
    if !model.is_file() {
        return Ok(empty);
    }
    let meta = fs::read_to_string(dir.join(META_FILE))
        .ok()
        .and_then(|text| serde_json::from_str::<StoredLlmMeta>(&text).ok())
        .unwrap_or_default();
    let bytes = fs::metadata(&model).map(|entry| entry.len()).unwrap_or(0);
    Ok(LlmModelStatus {
        installed: true,
        name: meta.name,
        bytes,
        imported_at: meta.imported_at,
        path: model.to_string_lossy().into_owned(),
    })
}

/// 校验文件头确实是 GGUF，避免把别的模型/损坏文件当成可用模型
fn verify_gguf(path: &Path) -> Result<(), String> {
    let mut file = File::open(path).map_err(|err| format!("无法读取模型文件：{err}"))?;
    let mut magic = [0u8; 4];
    file.read_exact(&mut magic)
        .map_err(|_| "模型文件过小，不是有效的 GGUF 文件".to_string())?;
    if &magic != b"GGUF" {
        return Err("所选文件不是有效的 GGUF 模型（缺少 GGUF 文件头）".to_string());
    }
    Ok(())
}

fn copy_limited(input: &Path, output: &Path) -> Result<u64, String> {
    let file = File::open(input).map_err(|err| format!("无法打开模型文件：{err}"))?;
    let mut limited = file.take(MAX_MODEL_BYTES + 1);
    let mut out = File::create(output).map_err(|err| format!("写入模型文件失败：{err}"))?;
    let copied =
        std::io::copy(&mut limited, &mut out).map_err(|err| format!("复制模型文件失败：{err}"))?;
    if copied > MAX_MODEL_BYTES {
        return Err("模型文件超出体积上限（8GB）".to_string());
    }
    out.flush()
        .map_err(|err| format!("写入模型文件失败：{err}"))?;
    Ok(copied)
}

/// 从 zip 中找出体积最大的 .gguf 条目并解压到 target
fn extract_gguf_from_zip(input: &Path, target: &Path) -> Result<String, String> {
    let file = File::open(input).map_err(|err| format!("无法打开模型压缩包：{err}"))?;
    let mut archive =
        ZipArchive::new(file).map_err(|err| format!("模型压缩包不是有效的 ZIP 文件：{err}"))?;
    let mut chosen: Option<(usize, u64, String)> = None;
    for index in 0..archive.len() {
        let entry = archive
            .by_index(index)
            .map_err(|err| format!("读取模型压缩包失败：{err}"))?;
        if entry.is_dir() {
            continue;
        }
        let Some(rel) = entry.enclosed_name() else {
            continue;
        };
        let name = rel
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or_default()
            .to_string();
        if !name.to_lowercase().ends_with(".gguf") {
            continue;
        }
        let size = entry.size();
        if chosen
            .as_ref()
            .map(|(_, best, _)| size > *best)
            .unwrap_or(true)
        {
            chosen = Some((index, size, name));
        }
    }
    let Some((index, size, name)) = chosen else {
        return Err("模型压缩包内没有 .gguf 模型文件".to_string());
    };
    if size > MAX_MODEL_BYTES {
        return Err("模型文件超出体积上限（8GB）".to_string());
    }
    let mut entry = archive
        .by_index(index)
        .map_err(|err| format!("读取模型压缩包失败：{err}"))?;
    let mut out = File::create(target).map_err(|err| format!("写入模型文件失败：{err}"))?;
    let mut limited = (&mut entry).take(MAX_MODEL_BYTES + 1);
    let copied =
        std::io::copy(&mut limited, &mut out).map_err(|err| format!("解压模型文件失败：{err}"))?;
    if copied > MAX_MODEL_BYTES {
        return Err("模型文件超出体积上限（8GB）".to_string());
    }
    out.flush()
        .map_err(|err| format!("写入模型文件失败：{err}"))?;
    Ok(name)
}

fn import_model_sync(source: &str) -> Result<LlmModelStatus, String> {
    let input = PathBuf::from(source.trim());
    if input.as_os_str().is_empty() {
        return Err("模型文件路径不能为空".to_string());
    }
    if !input.is_file() {
        return Err("找不到所选的模型文件".to_string());
    }
    let ext = input
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_lowercase();
    if ext != "zip" && ext != "gguf" {
        return Err("请选择 GGUF 模型压缩包（.zip）或 .gguf 文件".to_string());
    }

    let (root, staging) = llm_paths()?;
    if let Some(parent) = root.parent() {
        fs::create_dir_all(parent).map_err(|err| format!("无法创建模型目录：{err}"))?;
    }
    if staging.exists() {
        fs::remove_dir_all(&staging).map_err(|err| format!("清理临时目录失败：{err}"))?;
    }
    fs::create_dir_all(&staging).map_err(|err| format!("无法创建临时目录：{err}"))?;

    let target = staging.join(MODEL_FILE);
    let name = if ext == "zip" {
        extract_gguf_from_zip(&input, &target).inspect_err(|_| {
            let _ = fs::remove_dir_all(&staging);
        })?
    } else {
        copy_limited(&input, &target).inspect_err(|_| {
            let _ = fs::remove_dir_all(&staging);
        })?;
        input
            .file_stem()
            .and_then(|value| value.to_str())
            .unwrap_or("本地模型")
            .to_string()
    };
    if let Err(err) = verify_gguf(&target) {
        let _ = fs::remove_dir_all(&staging);
        return Err(err);
    }
    let bytes = fs::metadata(&target).map(|entry| entry.len()).unwrap_or(0);
    let meta = StoredLlmMeta {
        name,
        bytes,
        imported_at: now_ms(),
    };
    let meta_text =
        serde_json::to_string_pretty(&meta).map_err(|err| format!("写入模型信息失败：{err}"))?;
    if let Err(err) = fs::write(staging.join(META_FILE), meta_text) {
        let _ = fs::remove_dir_all(&staging);
        return Err(format!("写入模型信息失败：{err}"));
    }

    // 换模型前先停掉旧服务，避免 Windows 上模型文件被占用
    stop_server();
    if root.exists() {
        if let Err(err) = fs::remove_dir_all(&root) {
            let _ = fs::remove_dir_all(&staging);
            return Err(format!("清理旧模型失败：{err}"));
        }
    }
    if let Err(err) = fs::rename(&staging, &root) {
        let _ = fs::remove_dir_all(&staging);
        return Err(format!("保存模型文件失败：{err}"));
    }
    llm_status_sync()
}

fn remove_model_sync() -> Result<LlmModelStatus, String> {
    stop_server();
    let (root, staging) = llm_paths()?;
    if root.exists() {
        fs::remove_dir_all(&root).map_err(|err| format!("移除模型失败：{err}"))?;
    }
    if staging.exists() {
        let _ = fs::remove_dir_all(&staging);
    }
    llm_status_sync()
}

/// 按平台找随应用内置的 llama-server；顺便兼容开发态直接读 src-tauri/resources
fn find_server_binary(app: &tauri::AppHandle) -> Option<PathBuf> {
    let (subdir, exe) = if cfg!(target_os = "windows") {
        ("win-x64", "llama-server.exe")
    } else if cfg!(target_os = "macos") {
        if cfg!(target_arch = "aarch64") {
            ("mac-arm64", "llama-server")
        } else {
            ("mac-x64", "llama-server")
        }
    } else {
        ("linux-x64", "llama-server")
    };
    let mut candidates = Vec::new();
    if let Ok(resource_dir) = app.path().resource_dir() {
        candidates.push(
            resource_dir
                .join("resources")
                .join("llama")
                .join(subdir)
                .join(exe),
        );
        candidates.push(resource_dir.join("llama").join(subdir).join(exe));
    }
    if let Ok(exe_dir) = std::env::current_exe()
        && let Some(dir) = exe_dir.parent()
    {
        candidates.push(dir.join("resources").join("llama").join(subdir).join(exe));
    }
    candidates.push(
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("resources")
            .join("llama")
            .join(subdir)
            .join(exe),
    );
    candidates.into_iter().find(|path| path.is_file())
}

fn free_port() -> Result<u16, String> {
    let listener = std::net::TcpListener::bind(("127.0.0.1", 0))
        .map_err(|err| format!("无法分配本地端口：{err}"))?;
    listener
        .local_addr()
        .map(|addr| addr.port())
        .map_err(|err| format!("无法读取本地端口：{err}"))
}

/// 停掉 llama-server；应用退出、导入新模型、移除模型时都会调用
pub fn stop_server() {
    let mut slot = server_slot().lock();
    if let Some(mut running) = slot.take() {
        let _ = running.child.kill();
        let _ = running.child.wait();
    }
}

fn running_server() -> Option<(u16, String)> {
    let mut slot = server_slot().lock();
    let running = slot.as_mut()?;
    match running.child.try_wait() {
        Ok(None) => Some((running.port, running.api_key.clone())),
        _ => {
            *slot = None;
            None
        }
    }
}

fn new_api_key() -> String {
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let seq = COUNTER.fetch_add(1, Ordering::Relaxed);
    format!("{:x}{:x}{:x}", nanos, std::process::id(), seq)
}

fn start_server_sync(app: &tauri::AppHandle) -> Result<LlmServerInfo, String> {
    let _guard = START_LOCK.lock();
    if let Some((port, api_key)) = running_server() {
        return Ok(LlmServerInfo { port, api_key });
    }
    let status = llm_status_sync()?;
    if !status.installed {
        return Err(
            "还没有导入本地大模型，请先到「设置 → 翻译」导入 Qwen3.5-4B 模型包".to_string(),
        );
    }
    let exe = find_server_binary(app)
        .ok_or_else(|| "安装目录缺少 llama-server 运行库，请重新安装或更新应用".to_string())?;
    let (root, _) = llm_paths()?;
    let log_path = root.join(LOG_FILE);
    let port = free_port()?;
    let api_key = new_api_key();
    let cores = std::thread::available_parallelism()
        .map(|count| count.get())
        .unwrap_or(4);
    // 留一个核给界面和其他进程：实测 8 核用 7 线程比 8 线程快约 15%
    let threads = if cores > 4 { cores - 1 } else { cores }.clamp(1, 8);

    let log_file = File::create(&log_path).map_err(|err| format!("无法创建引擎日志：{err}"))?;
    let log_err = log_file
        .try_clone()
        .map_err(|err| format!("无法创建引擎日志：{err}"))?;

    let mut command = Command::new(&exe);
    if let Some(dir) = exe.parent() {
        command.current_dir(dir);
    }
    command
        .arg("-m")
        .arg(root.join(MODEL_FILE))
        .arg("--host")
        .arg("127.0.0.1")
        .arg("--port")
        .arg(port.to_string())
        .arg("-c")
        .arg(SERVER_CTX)
        .arg("-ngl")
        .arg("0")
        .arg("-t")
        .arg(threads.to_string())
        .arg("-np")
        .arg("1")
        .arg("--jinja")
        .arg("--no-webui")
        // 允许按请求开关思考（默认请求里 enable_thinking=false）
        .arg("--reasoning")
        .arg("auto")
        .arg("--reasoning-format")
        .arg("deepseek")
        .arg("--api-key")
        .arg(&api_key)
        .stdin(Stdio::null())
        .stdout(Stdio::from(log_file))
        .stderr(Stdio::from(log_err));
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child = command
        .spawn()
        .map_err(|err| format!("启动本地大模型引擎失败：{err}"))?;

    let client = reqwest::blocking::Client::builder()
        .no_proxy()
        .timeout(Duration::from_secs(2))
        .build()
        .map_err(|err| format!("初始化健康检查失败：{err}"))?;
    let health = format!("http://127.0.0.1:{port}/health");
    let deadline = Instant::now() + Duration::from_secs(120);
    loop {
        if let Ok(Some(code)) = child.try_wait() {
            let tail = log_tail(&log_path);
            return Err(format!(
                "本地大模型引擎启动失败（退出码 {code}）{}",
                if tail.is_empty() {
                    String::new()
                } else {
                    format!("：{tail}")
                }
            ));
        }
        if let Ok(response) = client.get(&health).send()
            && response.status().is_success()
        {
            *server_slot().lock() = Some(RunningServer {
                child,
                port,
                api_key: api_key.clone(),
            });
            return Ok(LlmServerInfo { port, api_key });
        }
        if Instant::now() >= deadline {
            let _ = child.kill();
            let _ = child.wait();
            let tail = log_tail(&log_path);
            return Err(format!(
                "本地大模型引擎加载超时{}",
                if tail.is_empty() {
                    String::new()
                } else {
                    format!("：{tail}")
                }
            ));
        }
        std::thread::sleep(Duration::from_millis(250));
    }
}

/// 查询本地大模型是否已导入
#[tauri::command]
pub async fn llm_model_status() -> CmdResult<LlmModelStatus> {
    tauri::async_runtime::spawn_blocking(llm_status_sync)
        .await
        .map_err(|err| err.to_string())?
}

/// 导入本地大模型（.zip 压缩包或 .gguf 文件），替换旧模型
#[tauri::command]
pub async fn llm_model_import(app: tauri::AppHandle, path: String) -> CmdResult<LlmModelStatus> {
    let result = tauri::async_runtime::spawn_blocking(move || import_model_sync(&path))
        .await
        .map_err(|err| err.to_string())?;
    if let Ok(status) = &result {
        let _ = app.emit(LLM_CHANGED_EVENT, status);
        let _ = app.emit(LLM_ENGINE_EVENT, false);
    }
    result
}

/// 移除已导入的本地大模型
#[tauri::command]
pub async fn llm_model_remove(app: tauri::AppHandle) -> CmdResult<LlmModelStatus> {
    let result = tauri::async_runtime::spawn_blocking(remove_model_sync)
        .await
        .map_err(|err| err.to_string())?;
    if let Ok(status) = &result {
        let _ = app.emit(LLM_CHANGED_EVENT, status);
        let _ = app.emit(LLM_ENGINE_EVENT, false);
    }
    result
}

/// 启动本地大模型服务（已启动则复用），返回前端要访问的本地端口
#[tauri::command]
pub async fn llm_server_start(app: tauri::AppHandle) -> CmdResult<LlmServerInfo> {
    let handle = app.clone();
    let result = tauri::async_runtime::spawn_blocking(move || start_server_sync(&handle))
        .await
        .map_err(|err| err.to_string())?;
    if result.is_ok() {
        let _ = app.emit(LLM_ENGINE_EVENT, true);
    }
    result
}

/// 停止本地大模型服务，释放模型占用的内存
#[tauri::command]
pub async fn llm_server_stop(app: tauri::AppHandle) -> CmdResult<()> {
    tauri::async_runtime::spawn_blocking(stop_server)
        .await
        .map_err(|err| err.to_string())?;
    let _ = app.emit(LLM_ENGINE_EVENT, false);
    Ok(())
}

/// 查询本地大模型服务是否在运行；网页预览与桌面端用来对齐挂载状态
#[tauri::command]
pub async fn llm_server_status() -> CmdResult<LlmEngineStatus> {
    Ok(LlmEngineStatus {
        running: running_server().is_some(),
    })
}
