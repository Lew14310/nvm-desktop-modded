use crate::{
    core::handle,
    logging_error,
    utils::{dirs, logging::Type},
};
use anyhow::Result;
use dark_light::{Mode as SystemTheme, detect as detect_system_theme};

pub fn open_dir(dir: String) -> Result<()> {
    open::that(&dir)?;
    Ok(())
}

/// open app config dir
pub fn open_config_dir() -> Result<()> {
    let data_dir = dirs::app_config_dir()?;
    open::that(data_dir)?;
    Ok(())
}

/// open app data dir `.nvmd`
pub fn open_data_dir() -> Result<()> {
    let data_dir = dirs::nvmd_home_dir()?;
    open::that(data_dir)?;
    Ok(())
}

/// open app logs dir
pub fn open_logs_dir() -> Result<()> {
    let logs_dir = dirs::app_logs_dir()?;
    open::that(logs_dir)?;
    Ok(())
}

/// apply the tray panel size from settings immediately
pub fn set_window_size(width: f64, height: f64) -> Result<()> {
    crate::utils::resolve::apply_window_size(width, height)
}

pub fn get_system_theme() -> Result<String> {
    let theme = match detect_system_theme() {
        Ok(SystemTheme::Dark) => "dark",
        Ok(SystemTheme::Light) => "light",
        Ok(SystemTheme::Unspecified) | Err(_) => "light",
    };
    Ok(theme.to_string())
}

/// Open the Windows Environment Variables settings dialog.
///
/// Uses `rundll32 sysdm.cpl,EditEnvironmentVariables`, which brings up the
/// user/system environment variables editor directly. No-op on other
/// platforms (the UI hides the button there anyway).
pub fn open_env_variables() -> Result<()> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const DETACHED_PROCESS: u32 = 0x0000_0008;
        std::process::Command::new("rundll32.exe")
            .args(["sysdm.cpl,EditEnvironmentVariables"])
            .creation_flags(DETACHED_PROCESS)
            .spawn()?;
    }
    Ok(())
}

pub fn open_devtools() {
    if let Some(window) = handle::Handle::global().get_main_window() {
        window.open_devtools();
    }
}

pub fn hide() {
    // 只有 macOS 需要先把 dock 图标藏掉；放到 cfg 里，Windows/Linux 不会
    // 留下一个没用的 app_handle 变量
    #[cfg(target_os = "macos")]
    let _ = handle::Handle::app_handle().set_dock_visibility(false);

    if let Some(window) = handle::Handle::global().get_main_window() {
        logging_error!(Type::Window, window.hide());
    }
}

pub fn restart(app_handle: &tauri::AppHandle) -> Result<()> {
    // In dev (`tauri dev`) a real process restart orphans the app: the CLI
    // exits when its child dies, taking the Vite dev server down with it. The
    // relaunched binary then loads `devUrl` from a dead server, so every
    // lazily-imported route fails and only the statically bundled ones work.
    // Reloading the webview gives the same fresh start without breaking dev.
    if tauri::is_dev() {
        crate::cmd::pty::kill_all();
        crate::cmd::web_ide::web_ide_lsp_stop_all();
        if let Some(window) = handle::Handle::global().get_main_window() {
            window.eval("window.location.reload()")?;
        }
        return Ok(());
    }

    crate::cmd::pty::kill_all();
    crate::cmd::web_ide::web_ide_lsp_stop_all();
    handle::Handle::global().set_is_exiting();
    app_handle.restart()
}

pub fn exit_app() {
    crate::cmd::pty::kill_all();
    crate::cmd::web_ide::web_ide_lsp_stop_all();
    handle::Handle::global().set_is_exiting();

    let app_handle = handle::Handle::app_handle();
    app_handle.exit(0);
}
