//! 把本机 Chrome / Edge 里已安装的 FeHelper 扩展页面接进应用。
//!
//! 扩展页面（`chrome-extension://<id>/...`）在 WebView2 里根本不存在，
//! 但它的文件就躺在浏览器 profile 里。这里注册独立的 `fhx` 协议直接读
//! 那个目录，并在每个 HTML 里注入一个 `chrome.*` 兼容层（storage /
//! runtime / tabs / notifications ...），让工具页以为自己在扩展环境里跑。
//!
//! - Windows/Android: `http://fhx.localhost/<tool>/index.html`
//! - macOS/Linux:     `fhx://localhost/<tool>/index.html`

use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
    time::{Duration, Instant, SystemTime},
};

use serde::Serialize;
use tauri::{
    http::{header::CONTENT_TYPE, Request, Response},
    UriSchemeContext,
};

/// FeHelper（前端助手）在 Chrome 商店里的扩展 ID
const EXT_ID: &str = "pkgccpejnmalmdinmhkkfafefagiiiad";
const SHIM_PATH: &str = "__fh_shim.js";
const SHIM_JS: &str = include_str!("../assets/fehelper-shim.js");
/// 扩展目录缓存 30s：Chrome 更新扩展后版本目录会变，过期后重新解析
const CACHE_TTL: Duration = Duration::from_secs(30);

static ROOT_CACHE: Mutex<Option<(Instant, PathBuf)>> = Mutex::new(None);

pub fn register<R: tauri::Runtime>(builder: tauri::Builder<R>) -> tauri::Builder<R> {
    builder.register_uri_scheme_protocol("fhx", |ctx, request: Request<Vec<u8>>| {
        serve(ctx, request)
    })
}

fn serve<R: tauri::Runtime>(
    _ctx: UriSchemeContext<'_, R>,
    request: Request<Vec<u8>>,
) -> Response<Vec<u8>> {
    let raw = request.uri().path().trim_start_matches('/');
    // 根路径落到控制台页面，方便手动排查
    let path = if raw.is_empty() {
        "options/index.html"
    } else {
        raw
    };

    // 拒绝路径穿越与 Windows 盘符写法
    if path
        .split(['/', '\\'])
        .any(|seg| seg == ".." || seg.contains(':'))
    {
        return text(404, "fehelper: bad path");
    }

    if path == SHIM_PATH {
        return Response::builder()
            .header(CONTENT_TYPE, "text/javascript; charset=utf-8")
            .body(SHIM_JS.as_bytes().to_vec())
            .expect("static response");
    }

    let Some(root) = resolve_root() else {
        return text(
            503,
            "未检测到 FeHelper 扩展。请先在 Chrome / Edge 里安装并打开一次 FeHelper，然后重启应用。",
        );
    };

    match read_asset(&root, path) {
        Some(bytes) => {
            if is_html(path) {
                let version = manifest_version(&root).unwrap_or_default();
                let html = String::from_utf8_lossy(&bytes);
                ok(path, inject_shim(&html, &version).into_bytes())
            } else {
                ok(path, bytes)
            }
        }
        None => {
            // 版本目录可能刚被 Chrome 更新替换掉，清缓存重试一次
            invalidate();
            let Some(root) = resolve_root() else {
                return text(404, "fehelper: extension not found");
            };
            match read_asset(&root, path) {
                Some(bytes) => ok(path, bytes),
                None => text(404, "fehelper: not found"),
            }
        }
    }
}

fn read_asset(root: &Path, path: &str) -> Option<Vec<u8>> {
    fs::read(root.join(path)).ok()
}

fn ok(path: &str, bytes: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder()
        .header(CONTENT_TYPE, mime_for(path))
        .header("Cache-Control", "no-cache")
        .body(bytes)
        .expect("static response")
}

fn text(status: u16, body: &str) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header(CONTENT_TYPE, "text/plain; charset=utf-8")
        .body(body.as_bytes().to_vec())
        .expect("static response")
}

fn is_html(path: &str) -> bool {
    path.ends_with(".html") || path.ends_with(".htm")
}

/// 在 `<head>` 之后插入版本号 + chrome API 兼容层，保证先于页面脚本执行
fn inject_shim(html: &str, version: &str) -> String {
    let version = serde_json::to_string(version).unwrap_or_else(|_| "\"\"".to_string());
    let tag = format!(
        "<script>window.__FH_VERSION__={version};</script><script src=\"/{SHIM_PATH}\"></script>"
    );

    let lower = html.to_ascii_lowercase();
    let pos = lower
        .find("<head")
        .and_then(|start| html[start..].find('>').map(|offset| start + offset + 1))
        .unwrap_or(0);

    if pos == 0 {
        format!("{tag}{html}")
    } else {
        format!("{}{}{}", &html[..pos], tag, &html[pos..])
    }
}

fn invalidate() {
    if let Ok(mut guard) = ROOT_CACHE.lock() {
        *guard = None;
    }
}

/// 解析 FeHelper 的安装目录（带缓存）。Chrome 更新后会换版本目录，
/// 所以缓存过期或文件读不到时会重新扫描。
fn resolve_root() -> Option<PathBuf> {
    if let Ok(guard) = ROOT_CACHE.lock() {
        if let Some((at, dir)) = guard.as_ref() {
            if at.elapsed() < CACHE_TTL && dir.join("manifest.json").is_file() {
                return Some(dir.clone());
            }
        }
    }

    let dir = scan_root()?;
    if let Ok(mut guard) = ROOT_CACHE.lock() {
        *guard = Some((Instant::now(), dir.clone()));
    }
    Some(dir)
}

fn scan_root() -> Option<PathBuf> {
    // 手动指定优先，方便调试和扩展装在非默认位置的情况
    if let Ok(manual) = std::env::var("NVM_DESKTOP_FEHELPER_DIR") {
        let dir = PathBuf::from(manual);
        if dir.join("manifest.json").is_file() {
            return Some(dir);
        }
    }

    user_data_dirs()
        .into_iter()
        .find_map(|base| best_profile_version(&base))
}

fn user_data_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        let local = PathBuf::from(local);
        for browser in [
            "Google/Chrome",
            "Microsoft/Edge",
            "BraveSoftware/Brave-Browser",
            "Chromium",
        ] {
            dirs.push(local.join(browser).join("User Data"));
        }
    }
    dirs
}

/// 遍历一个浏览器的 User Data 目录下所有 profile，取最新的扩展版本目录
fn best_profile_version(user_data: &Path) -> Option<PathBuf> {
    let mut newest: Option<(SystemTime, PathBuf)> = None;

    for entry in fs::read_dir(user_data).ok()?.flatten() {
        let profile = entry.path();
        if !profile.is_dir() {
            continue;
        }
        let ext_dir = profile.join("Extensions").join(EXT_ID);
        if !ext_dir.is_dir() {
            continue;
        }
        let Some((mtime, version_dir)) = newest_version(&ext_dir) else {
            continue;
        };
        if newest.as_ref().map_or(true, |(best, _)| mtime > *best) {
            newest = Some((mtime, version_dir));
        }
    }

    newest.map(|(_, dir)| dir)
}

fn newest_version(ext_dir: &Path) -> Option<(SystemTime, PathBuf)> {
    let mut newest: Option<(SystemTime, PathBuf)> = None;

    for entry in fs::read_dir(ext_dir).ok()?.flatten() {
        let dir = entry.path();
        if !dir.is_dir() || !dir.join("manifest.json").is_file() {
            continue;
        }
        let mtime = entry
            .metadata()
            .and_then(|meta| meta.modified())
            .unwrap_or(SystemTime::UNIX_EPOCH);
        if newest.as_ref().map_or(true, |(best, _)| mtime > *best) {
            newest = Some((mtime, dir));
        }
    }

    newest
}

fn manifest_version(root: &Path) -> Option<String> {
    let raw = fs::read_to_string(root.join("manifest.json")).ok()?;
    let value: serde_json::Value = serde_json::from_str(&raw).ok()?;
    value.get("version")?.as_str().map(str::to_string)
}

fn page_title(index: &Path) -> Option<String> {
    let html = fs::read_to_string(index).ok()?;
    let lower = html.to_ascii_lowercase();
    let start = lower.find("<title>")? + "<title>".len();
    let end = lower[start..].find("</title>")? + start;
    let title = html[start..end].trim();
    (!title.is_empty()).then(|| title.to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FeHelperTool {
    /// 扩展内的目录名，同时也是 iframe 的路径段
    pub key: String,
    /// 页面 `<title>`，用于兜底展示
    pub title: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FeHelperInfo {
    pub root: String,
    pub version: String,
    pub tools: Vec<FeHelperTool>,
}

/// 列出扩展里所有带独立页面的工具（控制台 / popup / devtools 除外）
#[tauri::command]
pub fn fehelper_info() -> Result<FeHelperInfo, String> {
    let root = resolve_root().ok_or_else(|| {
        "未检测到 FeHelper 扩展。请先在 Chrome / Edge 里安装并打开一次 FeHelper。".to_string()
    })?;

    let mut tools = Vec::new();
    for entry in fs::read_dir(&root).map_err(|err| err.to_string())?.flatten() {
        let dir = entry.path();
        if !dir.is_dir() {
            continue;
        }
        let key = entry.file_name().to_string_lossy().to_string();
        if key.starts_with('_')
            || matches!(key.as_str(), "options" | "popup" | "devtools" | "dynamic")
        {
            continue;
        }
        let index = dir.join("index.html");
        if !index.is_file() {
            continue;
        }
        let title = page_title(&index).unwrap_or_else(|| key.clone());
        tools.push(FeHelperTool { key, title });
    }
    tools.sort_by(|a, b| a.key.cmp(&b.key));

    Ok(FeHelperInfo {
        root: root.to_string_lossy().to_string(),
        version: manifest_version(&root).unwrap_or_default(),
        tools,
    })
}

fn mime_for(path: &str) -> &'static str {
    match path.rsplit('.').next().unwrap_or("").to_ascii_lowercase().as_str() {
        "html" | "htm" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" | "map" | "webmanifest" => "application/json",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        "bmp" => "image/bmp",
        "txt" => "text/plain; charset=utf-8",
        "xml" => "application/xml",
        "wasm" => "application/wasm",
        "ttf" => "font/ttf",
        "eot" => "application/vnd.ms-fontobject",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        _ => "application/octet-stream",
    }
}
