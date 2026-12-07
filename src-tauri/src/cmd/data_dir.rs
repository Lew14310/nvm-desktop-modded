use super::CmdResult;
use crate::{cmd::StringifyErr, core::data_dir, core::data_dir::DataDirInfo};

#[tauri::command]
pub async fn get_data_dir_info() -> CmdResult<DataDirInfo> {
    data_dir::info().await.stringify_err()
}

#[tauri::command]
pub async fn set_data_dir(target: String) -> CmdResult<DataDirInfo> {
    data_dir::set_data_dir(target).await.stringify_err()
}

#[tauri::command]
pub async fn reset_data_dir() -> CmdResult<DataDirInfo> {
    data_dir::reset_data_dir().await.stringify_err()
}
