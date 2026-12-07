use std::{fs, path::PathBuf, time::UNIX_EPOCH};

use anyhow::Result;
use serde::Serialize;

use super::{CmdResult, StringifyErr};
use crate::utils::dirs;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoItem {
    /// file stem without the `.md` extension
    pub name: String,
    /// last-modified unix seconds, for sorting the list
    pub updated: u64,
}

fn memos_dir() -> Result<PathBuf> {
    let dir = dirs::memos_dir()?;
    if !dir.exists() {
        fs::create_dir_all(&dir)?;
    }
    Ok(dir)
}

/// keep only the bare file stem: no directory parts the caller may have
/// smuggled in, no filesystem-hostile characters, no leading dots.
fn sanitize(name: &str) -> Result<String> {
    let stem = name.trim();
    let stem = stem.rsplit(['/', '\\']).next().unwrap_or(stem);
    let cleaned: String = stem
        .chars()
        .filter(|c| !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
        .collect();
    let cleaned = cleaned.trim().trim_start_matches('.').to_string();
    if cleaned.is_empty() {
        return Err(anyhow::anyhow!("invalid memo name"));
    }
    Ok(cleaned)
}

/// resolved on-disk path for a memo, extension normalized to `.md`
fn memo_path(name: &str) -> Result<PathBuf> {
    let cleaned = sanitize(name)?;
    let with_ext = if cleaned.to_lowercase().ends_with(".md") {
        cleaned
    } else {
        format!("{cleaned}.md")
    };
    Ok(memos_dir()?.join(with_ext))
}

#[tauri::command]
pub fn memo_list() -> CmdResult<Vec<MemoItem>> {
    let dir = memos_dir().stringify_err()?;
    let mut items = Vec::new();

    for entry in fs::read_dir(&dir).stringify_err()?.flatten() {
        let path = entry.path();
        let is_md = path
            .extension()
            .and_then(|e| e.to_str())
            .is_some_and(|e| e.eq_ignore_ascii_case("md"));
        if !is_md {
            continue;
        }
        let Some(name) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        let updated = entry
            .metadata()
            .ok()
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs())
            .unwrap_or(0);
        items.push(MemoItem {
            name: name.to_string(),
            updated,
        });
    }

    items.sort_by(|a, b| b.updated.cmp(&a.updated).then(a.name.cmp(&b.name)));
    Ok(items)
}

#[tauri::command]
pub fn memo_read(name: String) -> CmdResult<String> {
    fs::read_to_string(memo_path(&name).stringify_err()?).stringify_err()
}

/// write the memo body, return the stored file stem for the UI to select
#[tauri::command]
pub fn memo_save(name: String, content: String) -> CmdResult<String> {
    let path = memo_path(&name).stringify_err()?;
    fs::write(&path, content).stringify_err()?;
    Ok(path
        .file_stem()
        .unwrap_or_default()
        .to_string_lossy()
        .to_string())
}

#[tauri::command]
pub fn memo_delete(name: String) -> CmdResult {
    fs::remove_file(memo_path(&name).stringify_err()?).stringify_err()
}
