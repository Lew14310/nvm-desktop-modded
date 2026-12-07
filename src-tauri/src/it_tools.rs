//! 独立的 `itools` URI 协议，用于在完全隔离的源上承载 it-tools。
//!
//! iframe 与宿主应用共用 devUrl（http://localhost:1420）时，dev server 的
//! SPA 回退/缓存一旦把宿主的 index.html 喂给 /it-tools/index.html，
//! iframe 就会渲染出宿主应用自己（无限套娃）。把 it-tools 挂到独立源后，
//! 这个冲突从结构上被消除：
//! - Windows/Android: `http://itools.localhost/<path>`
//! - macOS/Linux:     `itools://localhost/<path>`
//!
//! 文件来源：dev 读磁盘上的 `public/it-tools`（随改随生效，无需重新构建）；
//! 生产读编译期嵌入的资源（`it-tools/*`，来自 frontendDist）。

use std::path::PathBuf;

use tauri::{
    http::{header::CONTENT_TYPE, Request, Response},
    UriSchemeContext,
};

pub fn register<R: tauri::Runtime>(builder: tauri::Builder<R>) -> tauri::Builder<R> {
    builder.register_uri_scheme_protocol("itools", |ctx, request: Request<Vec<u8>>| {
        serve(ctx, request)
    })
}

fn serve<R: tauri::Runtime>(
    ctx: UriSchemeContext<'_, R>,
    request: Request<Vec<u8>>,
) -> Response<Vec<u8>> {
    // Windows/Android 的 URI 是 http://itools.localhost/<path>，
    // macOS/Linux 是 itools://localhost/<path>。
    // it-tools 构建时 base 是 `/it-tools/`（index.html 和 JS 内的动态
    // import 都带这个前缀），这里统一剥掉，让资源落到协议根目录。
    let raw = request.uri().path().trim_start_matches('/');
    let raw = raw.strip_prefix("it-tools/").unwrap_or(raw);
    let path = if raw.is_empty() { "index.html" } else { raw };

    // 拒绝路径穿越与 Windows 盘符写法。
    let poisoned = path
        .split(['/', '\\'])
        .any(|seg| seg == ".." || seg.contains(':'));
    if poisoned {
        return not_found();
    }

    if tauri::is_dev() {
        let Some(root) = dev_root() else {
            return not_found();
        };
        match std::fs::read(root.join(path)) {
            Ok(bytes) => ok(path, bytes),
            Err(_) => not_found(),
        }
    } else {
        match ctx
            .app_handle()
            .asset_resolver()
            .get(format!("it-tools/{path}"))
        {
            Some(asset) => ok(path, asset.bytes),
            None => not_found(),
        }
    }
}

fn ok(path: &str, bytes: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder()
        .header(CONTENT_TYPE, mime_for(path))
        .body(bytes)
        .expect("static response")
}

fn not_found() -> Response<Vec<u8>> {
    Response::builder()
        .status(404)
        .header(CONTENT_TYPE, "text/plain; charset=utf-8")
        .body(b"it-tools: not found".to_vec())
        .expect("static response")
}

/// dev 下从可执行文件位置逐级向上找 `public/it-tools`
/// （覆盖 src-tauri、target/debug 等所有可能的启动目录）。
fn dev_root() -> Option<PathBuf> {
    let mut dir = std::env::current_exe().ok()?.parent()?.to_path_buf();
    for _ in 0..6 {
        let candidate = dir.join("public/it-tools");
        if candidate.is_dir() {
            return Some(candidate);
        }
        dir = dir.parent()?.to_path_buf();
    }
    None
}

/// it-tools 的静态资源集合固定，按扩展名给 MIME 即可，无需引入 mime 库。
fn mime_for(path: &str) -> &'static str {
    match path.rsplit('.').next().unwrap_or("") {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" | "webmanifest" => "application/json",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        "txt" => "text/plain; charset=utf-8",
        "xml" => "application/xml",
        "wasm" => "application/wasm",
        "ttf" => "font/ttf",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        _ => "application/octet-stream",
    }
}
