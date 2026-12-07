use std::path::PathBuf;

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
    tokio::fs::write(output_path, contents).await.stringify_err()
}
