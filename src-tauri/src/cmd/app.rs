use super::CmdResult;
use crate::{cmd::StringifyErr, core::app};

/// open project dir with the File Explorer
#[tauri::command]
pub fn open_dir(dir: String) -> CmdResult<()> {
    app::open_dir(dir).stringify_err()
}

#[tauri::command]
pub fn get_system_theme() -> CmdResult<String> {
    app::get_system_theme().stringify_err()
}

/// restart app
#[tauri::command]
pub fn restart(app_handle: tauri::AppHandle) -> CmdResult {
    app::restart(&app_handle).stringify_err()
}

/// quit the application completely (bypassing the close-button preference)
#[tauri::command]
pub fn exit_app() -> CmdResult<()> {
    app::exit_app();
    Ok(())
}

/// open the Windows environment variables settings dialog (no-op elsewhere)
#[tauri::command]
pub fn open_env_variables() -> CmdResult<()> {
    app::open_env_variables().stringify_err()
}

/// absolute path of the running executable, used to render the MCP config
#[tauri::command]
pub fn get_exe_path() -> CmdResult<String> {
    std::env::current_exe()
        .map(|path| path.to_string_lossy().to_string())
        .stringify_err()
}

/// apply the tray panel size immediately (validated + clamped by resolve)
#[tauri::command]
pub fn set_window_size(width: f64, height: f64) -> CmdResult<()> {
    app::set_window_size(width, height).stringify_err()
}
