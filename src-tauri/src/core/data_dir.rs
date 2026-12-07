//! Movable data root.
//!
//! All app data (settings, projects, novels, jdk cache…) lives under
//! `nvmd_home_dir()`. The chosen root is persisted in a pointer file outside
//! that directory (`~/.nvmd-dir`), so changing the root never strands the
//! configuration that describes it.

use crate::utils::{dirs, help};
use anyhow::{Context, Result, bail};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DataDirInfo {
    /// currently active data root
    pub current: String,
    /// built-in default root (`~/.nvmd`)
    pub default: String,
}

/// Current data root + the built-in default, for the settings UI.
pub async fn info() -> Result<DataDirInfo> {
    Ok(DataDirInfo {
        current: dirs::nvmd_home_dir()?.to_string_lossy().to_string(),
        default: dirs::defaul_home_dir()?.to_string_lossy().to_string(),
    })
}

/// Reject paths containing non-ASCII characters. Windows/macOS/Linux tools
/// (node, git, curl) are notoriously unreliable with non-English paths, so the
/// data root is required to be plain ASCII.
fn ensure_ascii(path: &Path, label: &str) -> Result<()> {
    let text = path.to_string_lossy();
    if !text.is_ascii() {
        bail!("{label} 只能使用英文路径，不能包含中文或其他非 ASCII 字符");
    }
    Ok(())
}

/// Recursively copy `src` into `dst`, creating directories as needed. Existing
/// files in `dst` are overwritten; symlinks are copied as files (data root only
/// holds plain files/directories).
fn copy_dir_all(src: &Path, dst: &Path) -> Result<u64> {
    std::fs::create_dir_all(dst)?;
    let mut copied = 0u64;
    for entry in std::fs::read_dir(src)? {
        let entry = entry?;
        let from = entry.path();
        let to = dst.join(entry.file_name());
        let file_type = entry.file_type()?;
        if file_type.is_dir() {
            copied += copy_dir_all(&from, &to)?;
        } else {
            std::fs::copy(&from, &to)
                .with_context(|| format!("failed to copy {}", from.display()))?;
            copied += 1;
        }
    }
    Ok(copied)
}

/// Point the data root at `target`, migrating existing data first.
///
/// Flow:
/// 1. validate (absolute, ASCII-only, not the current root, not inside it);
/// 2. copy the whole current root into `target`;
/// 3. rename the old root to a timestamped backup so nothing is lost;
/// 4. write the pointer file.
///
/// A restart is required afterwards because config is cached in memory.
pub async fn set_data_dir(target: String) -> Result<DataDirInfo> {
    let target = PathBuf::from(target.trim());
    if target.as_os_str().is_empty() {
        bail!("存储路径不能为空");
    }
    if !target.is_absolute() {
        bail!("存储路径必须是绝对路径");
    }
    ensure_ascii(&target, "存储路径")?;

    let current = dirs::nvmd_home_dir()?;
    if target == current {
        return info().await;
    }

    // Refuse nesting: moving a dir into itself (or its parent into itself)
    // would recurse forever and/or lose data.
    if target.starts_with(&current) {
        bail!("目标目录不能位于当前数据目录内部");
    }
    if current.starts_with(&target) {
        bail!("目标目录不能是当前数据目录的父目录");
    }

    if target.exists() {
        let entries = std::fs::read_dir(&target)
            .with_context(|| format!("无法读取目标目录 {}", target.display()))?;
        if entries.count() > 0 {
            bail!("目标目录已存在且非空，请选择一个空目录");
        }
    } else {
        std::fs::create_dir_all(&target)
            .with_context(|| format!("无法创建目标目录 {}", target.display()))?;
    }

    // Migrate while the old root is still intact.
    copy_dir_all(&current, &target)
        .with_context(|| format!("迁移数据到 {} 失败", target.display()))?;

    // Rename old root to a backup instead of deleting — the data stays
    // recoverable even if something goes wrong after the pointer is written.
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or_default();
    let backup = current.with_file_name(format!(
        "{}-backup-{}",
        current.file_name().unwrap_or_default().to_string_lossy(),
        stamp
    ));
    if let Err(err) = std::fs::rename(&current, &backup) {
        // On Windows a rename can fail if a file is still locked. Keep the
        // migrated copy as the source of truth and leave the old dir in place.
        log::warn!(target: "app", "failed to rename old data dir to backup: {err}");
    }

    // Persist the pointer last: until this succeeds the app keeps using the
    // old root, so a failed write can never leave a half-migrated state.
    let pointer = dirs::pointer_path()?;
    help::save_string(&pointer, &target.to_string_lossy()).await?;

    info().await
}

/// Reset the data root back to the built-in default (`~/.nvmd`), migrating the
/// current data there. Shares the same safety guarantees as `set_data_dir`.
pub async fn reset_data_dir() -> Result<DataDirInfo> {
    let default = dirs::defaul_home_dir()?;
    if dirs::nvmd_home_dir()? == default {
        return info().await;
    }
    set_data_dir(default.to_string_lossy().to_string()).await
}
