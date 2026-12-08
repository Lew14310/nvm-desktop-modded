use std::path::PathBuf;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use crate::cmd::StringifyErr;

use super::CmdResult;

/// 把工具页生成的内容写到用户选好的路径。
/// 前端用 dialog 插件的 save 拿到 `outputPath` 再调这里，省得为一个「下载」
/// 去引 tauri-plugin-fs 和它的权限配置。
#[tauri::command]
pub async fn save_text_file(output_path: PathBuf, contents: String) -> CmdResult {
    if let Some(parent) = output_path.parent() {
        tokio::fs::create_dir_all(parent).await.stringify_err()?;
    }
    tokio::fs::write(output_path, contents)
        .await
        .stringify_err()
}

/// 响应体最多回传这么多字节，再多就截断并告诉前端。
/// 不加这道闸的话，随手 GET 一个视频就把整段 base64 拉进渲染进程了。
const MAX_BODY_BYTES: usize = 2 * 1024 * 1024;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpRequestSpec {
    pub method: String,
    pub url: String,
    /// 保留顺序与重复项，前端按用户填的顺序展示
    #[serde(default)]
    pub headers: Vec<(String, String)>,
    #[serde(default)]
    pub body: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpRequestResult {
    pub status: u16,
    pub reason: String,
    pub headers: Vec<(String, String)>,
    pub body: String,
    pub duration_ms: u64,
    /// 完整响应体字节数（不是回传长度）
    pub size: usize,
    pub truncated: bool,
}

/// 简易 Postman 的请求执行端。
///
/// 走 Rust 而不是前端 `fetch`，理由有两个：webview 里跨域要被 CORS 卡一遍，
/// 而打包后的 CSP 又把 `connect-src` 限死在 ipc 上——只有后端发请求才发得出去。
#[tauri::command]
pub async fn http_request(spec: HttpRequestSpec) -> CmdResult<HttpRequestResult> {
    let url = spec.url.trim();
    if url.is_empty() {
        return Err("请求地址不能为空".into());
    }
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return Err("请求地址需要以 http:// 或 https:// 开头".into());
    }

    let method = reqwest::Method::from_bytes(spec.method.trim().to_uppercase().as_bytes())
        .map_err(|_| format!("不支持的请求方法：{}", spec.method))?;

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .redirect(reqwest::redirect::Policy::limited(10))
        .user_agent("nvm-desktop-modded/poston")
        .build()
        .stringify_err()?;

    let mut request = client.request(method, url);
    for (key, value) in &spec.headers {
        let name = key.trim();
        if name.is_empty() {
            continue;
        }
        let parsed = reqwest::header::HeaderName::from_bytes(name.as_bytes())
            .map_err(|_| format!("请求头名称不合法：{name}"))?;
        let parsed_value = reqwest::header::HeaderValue::from_str(value.trim())
            .map_err(|_| format!("请求头 {name} 的值不合法"))?;
        request = request.header(parsed, parsed_value);
    }
    if let Some(body) = spec.body {
        if !body.is_empty() {
            request = request.body(body);
        }
    }

    let started = Instant::now();
    let response = request.send().await.stringify_err()?;
    let duration_ms = started.elapsed().as_millis() as u64;

    let status = response.status();
    let headers = response
        .headers()
        .iter()
        .map(|(key, value)| {
            (
                key.as_str().to_string(),
                value.to_str().unwrap_or("<非文本值>").to_string(),
            )
        })
        .collect::<Vec<_>>();

    let bytes = response.bytes().await.stringify_err()?;
    let size = bytes.len();
    let take = size.min(MAX_BODY_BYTES);
    let body = String::from_utf8_lossy(&bytes[..take]).to_string();

    Ok(HttpRequestResult {
        status: status.as_u16(),
        reason: status.canonical_reason().unwrap_or_default().to_string(),
        headers,
        body,
        duration_ms,
        size,
        truncated: size > take,
    })
}
