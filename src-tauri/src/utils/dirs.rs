use anyhow::Result;
use dirs::home_dir;
use std::{env, fs, path::PathBuf};
use tauri::Manager;

use crate::core::handle;

/// get the nvmd home dir
///
/// Resolution order (highest priority first):
/// 1. `NVMD_HOME` env var — deliberate power-user / test override.
/// 2. the pointer file `~/.nvmd-dir` — written when the user changes the data
///    directory from settings. It lives outside the data dir so moving the
///    data dir can never make it unreachable.
/// 3. the built-in default `~/.nvmd`.
pub fn nvmd_home_dir() -> Result<PathBuf> {
    #[cfg(feature = "e2e")]
    return Ok(PathBuf::from(env::var_os("NVMD_E2E_DATA_DIR").ok_or_else(
        || anyhow::anyhow!("missing isolated E2E data directory"),
    )?));

    #[cfg(not(feature = "e2e"))]
    {
        if let Some(home) = env::var_os("NVMD_HOME") {
            return Ok(PathBuf::from(home));
        }
        if let Ok(path) = pointer_path() {
            if let Ok(content) = fs::read_to_string(&path) {
                let configured = content.trim();
                let candidate = PathBuf::from(configured);
                // Only honour absolute, still-existing directories to avoid
                // pointing at a stale/removed location after manual edits.
                if !configured.is_empty() && candidate.is_absolute() && candidate.is_dir() {
                    return Ok(candidate);
                }
            }
        }
        defaul_home_dir()
    }
}

/// the default nvmd home dir
pub fn defaul_home_dir() -> Result<PathBuf> {
    Ok(home_dir()
        .ok_or(anyhow::anyhow!("failed to get app home dir"))?
        .join(".nvmd"))
}

/// Fixed location of the pointer file that stores the chosen data directory.
pub fn pointer_path() -> Result<PathBuf> {
    Ok(home_dir()
        .ok_or(anyhow::anyhow!("failed to get app home dir"))?
        .join(".nvmd-dir"))
}

/// get the `settings.json` path
pub fn settings_path() -> Result<PathBuf> {
    Ok(nvmd_home_dir()?.join("setting.json"))
}

/// get the `projects.json` file path
pub fn projects_path() -> Result<PathBuf> {
    Ok(nvmd_home_dir()?.join("projects.json"))
}

/// get the `groups.json` file path
pub fn groups_path() -> Result<PathBuf> {
    Ok(nvmd_home_dir()?.join("groups.json"))
}

/// get the `git.json` file path (git accounts + the shared workspace root)
pub fn git_config_path() -> Result<PathBuf> {
    Ok(nvmd_home_dir()?.join("git.json"))
}

/// get the `novels.json` file path (local novel library + reading progress)
pub fn novels_path() -> Result<PathBuf> {
    Ok(nvmd_home_dir()?.join("novels.json"))
}

/// get the per-Node global pnpm version map
pub fn pnpm_versions_path() -> Result<PathBuf> {
    Ok(nvmd_home_dir()?.join("pnpm-versions.json"))
}

/// get the memo directory (one `.md` file per memo)
pub fn memos_dir() -> Result<PathBuf> {
    Ok(nvmd_home_dir()?.join("memos"))
}

/// get the clipboard history store
pub fn clipboard_path() -> Result<PathBuf> {
    Ok(nvmd_home_dir()?.join("clipboard.json"))
}

/// get the bookmark shelf path (local web links)
pub fn bookmarks_path() -> Result<PathBuf> {
    Ok(nvmd_home_dir()?.join("bookmarks.json"))
}

/// get the launcher usage store (open counts / pinned / shortcuts)
pub fn launcher_path() -> Result<PathBuf> {
    Ok(nvmd_home_dir()?.join("launcher.json"))
}

/// get the cached JDK release catalog path
pub fn jdk_versions_path() -> Result<PathBuf> {
    Ok(nvmd_home_dir()?.join("jdk-versions.json"))
}

/// get the directory downloaded JDK archives land in
pub fn jdk_dir() -> Result<PathBuf> {
    Ok(nvmd_home_dir()?.join("jdk"))
}

/// get the installed runtime state path
pub fn runtime_state_path() -> Result<PathBuf> {
    Ok(nvmd_home_dir()?.join("runtime-state.json"))
}

/// get the runtime binary directory
pub fn bin_path() -> Result<PathBuf> {
    Ok(nvmd_home_dir()?.join("bin"))
}

/// get the default version path
pub fn default_version_path() -> Result<PathBuf> {
    Ok(nvmd_home_dir()?.join("default"))
}

/// get the version list path
pub fn version_list_path() -> Result<PathBuf> {
    Ok(nvmd_home_dir()?.join("versions.json"))
}

/// get the default install directory
pub fn default_install_dir() -> PathBuf {
    match nvmd_home_dir() {
        Ok(home_dir) => {
            let install_dir = home_dir.join("versions");
            if !install_dir.exists() {
                let _ = fs::create_dir_all(&install_dir);
            }
            install_dir
        }
        Err(_) => PathBuf::from(""),
    }
}

/// get the resources dir
pub fn app_resources_dir() -> Result<PathBuf> {
    let app_handle = handle::Handle::app_handle();
    match app_handle.path().resource_dir() {
        Ok(dir) => Ok(dir.join("resources")),
        Err(e) => {
            log::error!(target:"app", "Failed to get the resource directory: {}", e);
            Err(anyhow::anyhow!("Failed to get the resource directory"))
        }
    }
}

/// get the logs dir
pub fn app_config_dir() -> Result<PathBuf> {
    let app_handle = handle::Handle::app_handle();
    match app_handle.path().app_config_dir() {
        Ok(dir) => Ok(dir),
        Err(e) => {
            log::error!(target:"app", "Failed to get the config directory: {}", e);
            Err(anyhow::anyhow!("Failed to get the config directory"))
        }
    }
}

/// get the logs dir
pub fn app_logs_dir() -> Result<PathBuf> {
    let app_handle = handle::Handle::app_handle();
    match app_handle.path().app_log_dir() {
        Ok(dir) => Ok(dir),
        Err(e) => {
            log::error!(target:"app", "Failed to get the logs directory: {}", e);
            Err(anyhow::anyhow!("Failed to get the logs directory"))
        }
    }
}
