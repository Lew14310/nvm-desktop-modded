use crate::{
    config::Config,
    core::handle,
    logging,
    utils::{dirs, help, logging::Type},
};
use anyhow::{Context, Result, bail};
use serde::Serialize;
use std::{collections::HashMap, env, path::PathBuf, process::Stdio, sync::Arc};
use tauri::Emitter;
use tokio::{
    io::{AsyncBufReadExt, BufReader},
    process::Command,
    sync::Mutex,
};

pub const PNPM_PROGRESS_EVENT: &str = "nvm-desktop://pnpm-install-progress";

static INSTALL_LOCK: Mutex<()> = Mutex::const_new(());

type PnpmMap = HashMap<String, String>;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PnpmProgress {
    pub version: String,
    pub stage: &'static str,
    pub percent: u32,
    pub message: String,
}

fn emit(version: &str, stage: &'static str, percent: u32, message: impl Into<String>) {
    // Headless (MCP) installs have no window to stream progress to.
    let Some(app) = handle::Handle::try_app_handle() else {
        return;
    };
    let _ = app.emit(
        PNPM_PROGRESS_EVENT,
        PnpmProgress {
            version: version.to_string(),
            stage,
            percent,
            message: message.into(),
        },
    );
}

/// Only accept plain version specs. The value is passed as one CLI argument,
/// but keeping it strict avoids surprising npm configs and path traversal.
fn clean_spec(spec: &str) -> Result<String> {
    let spec = spec.trim().trim_start_matches(['v', 'V']);
    if spec.is_empty()
        || !spec
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'+' | b'_'))
    {
        bail!("Invalid pnpm version");
    }
    Ok(spec.to_string())
}

async fn read_map() -> PnpmMap {
    help::read_json::<PnpmMap>(&dirs::pnpm_versions_path().unwrap_or_default())
        .await
        .unwrap_or_default()
}

async fn write_map(map: &PnpmMap) -> Result<()> {
    help::save_json(&dirs::pnpm_versions_path()?, map, None).await
}

/// Installed pnpm versions keyed by Node version (without the leading `v`).
pub async fn installed_versions() -> Result<PnpmMap> {
    Ok(read_map().await)
}

/// Drop the record when its Node version is removed.
pub async fn forget(version: &str) {
    let key = version.trim_start_matches('v').to_string();
    let mut map = read_map().await;
    if map.remove(&key).is_some() {
        write_map(&map).await.ok();
    }
}

async fn node_bin_dir(version: &str) -> Result<PathBuf> {
    let directory = Config::settings()
        .await
        .data_arc()
        .get_directory()
        .context("Node installation directory is not configured")?;
    Ok(PathBuf::from(directory).join(version.trim_start_matches('v')))
}

async fn read_lines<R: tokio::io::AsyncRead + Unpin + Send + 'static>(
    reader: R,
    version: Arc<String>,
) -> String {
    let mut lines = BufReader::new(reader).lines();
    let mut count = 0u32;
    let mut last = String::new();
    while let Ok(Some(line)) = lines.next_line().await {
        let line = line.trim().to_string();
        if line.is_empty() {
            continue;
        }
        count += 1;
        let percent = if line.contains("added") || line.contains("packages in") {
            95
        } else {
            (15 + count * 3).min(90)
        };
        emit(&version, "running", percent, &line);
        last = line;
    }
    last
}

/// Install a chosen pnpm version globally into one Node version's own prefix.
pub async fn install(version: &str, pnpm_version: &str) -> Result<String> {
    let _guard = INSTALL_LOCK.lock().await;
    let version = version.trim_start_matches('v').to_string();
    let spec = clean_spec(pnpm_version)?;
    let node_dir = node_bin_dir(&version).await?;
    let node_exe = {
        #[cfg(windows)]
        {
            node_dir.join("node.exe")
        }
        #[cfg(not(windows))]
        {
            node_dir.join("bin/node")
        }
    };
    let npm_cli = node_dir.join("node_modules/npm/bin/npm-cli.js");
    if !tokio::fs::try_exists(&node_exe).await.unwrap_or(false) {
        bail!("Node {} is not installed", version);
    }
    if !tokio::fs::try_exists(&npm_cli).await.unwrap_or(false) {
        bail!("npm is missing from Node {}", version);
    }

    emit(&version, "start", 5, "Preparing npm");

    let mut paths = vec![node_dir.clone()];
    #[cfg(not(windows))]
    paths.push(node_dir.join("bin"));
    if let Some(path) = env::var_os("PATH") {
        paths.extend(env::split_paths(&path));
    }
    let search_path = env::join_paths(&paths)?;

    let mut child = Command::new(&node_exe)
        .arg(&npm_cli)
        .args([
            "install",
            "-g",
            "--prefix",
            &node_dir.to_string_lossy(),
            "--no-audit",
            "--no-fund",
            "--progress=false",
            &format!("pnpm@{spec}"),
        ])
        .env("PATH", &search_path)
        .env_remove("npm_config_prefix")
        .current_dir(&node_dir)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .with_context(|| format!("failed to start npm for Node {}", version))?;

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let out_version = Arc::new(version.clone());
    let err_version = out_version.clone();
    let out_fut = async move {
        match stdout {
            Some(stream) => read_lines(stream, out_version).await,
            None => String::new(),
        }
    };
    let err_fut = async move {
        match stderr {
            Some(stream) => read_lines(stream, err_version).await,
            None => String::new(),
        }
    };
    let (out, err) = tokio::join!(out_fut, err_fut);
    let status = child.wait().await?;

    if !status.success() {
        let message = if err.is_empty() { out } else { err };
        emit(&version, "failed", 0, &message);
        bail!(
            "pnpm install failed: {}",
            message.lines().last().unwrap_or("unknown error")
        );
    }

    // Ask the freshly installed binary for its real version so the UI can
    // display e.g. `10.15.0` even when the user picked `latest`.
    let bin = {
        #[cfg(windows)]
        {
            node_dir.join("pnpm.cmd")
        }
        #[cfg(not(windows))]
        {
            node_dir.join("bin/pnpm")
        }
    };
    let installed = if tokio::fs::try_exists(&bin).await.unwrap_or(false) {
        Command::new(&bin)
            .arg("--version")
            .env("PATH", &search_path)
            .output()
            .await
            .ok()
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
            .filter(|v| !v.is_empty())
            .unwrap_or(spec)
    } else {
        spec
    };

    let mut map = read_map().await;
    map.insert(version.clone(), installed.clone());
    write_map(&map).await?;
    emit(&version, "complete", 100, format!("pnpm {}", installed));
    logging!(
        info,
        Type::Setup,
        "Installed pnpm {} for Node {}",
        installed,
        version
    );
    Ok(installed)
}
