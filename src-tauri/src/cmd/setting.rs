use crate::{
    cmd::StringifyErr,
    config::{ISettings, SharedDraft},
    core::setting,
};

use super::CmdResult;

/// read settings
#[tauri::command]
pub async fn read_settings() -> CmdResult<SharedDraft<ISettings>> {
    setting::fetch_settings().await.stringify_err()
}

/// 最近一次注册全局快捷键的失败原因（None 表示正常）
#[tauri::command]
pub fn shortcut_status() -> CmdResult<Option<String>> {
    Ok(crate::utils::resolve::shortcut_error())
}

/// update settings
#[tauri::command]
pub async fn update_settings(payload: ISettings) -> CmdResult<()> {
    setting::patch_settings(&payload, true)
        .await
        .stringify_err()
}
