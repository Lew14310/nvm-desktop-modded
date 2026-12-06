use super::CmdResult;
use crate::{
    cmd::StringifyErr,
    core::jdk::{self, JdkRelease},
};

/// Oracle and OpenJDK releases; `fetch` bypasses the cached copy.
#[tauri::command]
pub async fn jdk_version_list(fetch: bool) -> CmdResult<Vec<JdkRelease>> {
    jdk::version_list(fetch).await.stringify_err()
}

/// archives already downloaded into the local JDK folder
#[tauri::command]
pub async fn jdk_downloaded() -> CmdResult<Vec<String>> {
    Ok(jdk::downloaded().await)
}

/// local folder every archive is written to
#[tauri::command]
pub fn jdk_download_dir() -> CmdResult<String> {
    crate::utils::dirs::jdk_dir()
        .map(|path| path.to_string_lossy().to_string())
        .stringify_err()
}

/// stream one archive to disk; progress arrives on `JDK_DOWNLOAD_EVENT`
#[tauri::command]
pub async fn jdk_download(url: String, filename: String, total: u64) -> CmdResult {
    jdk::download(url, filename, total).await.stringify_err()
}
