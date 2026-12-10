use std::{fs, io::Read, path::Path, path::PathBuf, time::UNIX_EPOCH};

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
    /// first screenful of body text, for the list preview
    pub excerpt: String,
}

/// 列表摘要：只读文件头 1KB，跳过标题行，去掉行首 markdown 标记后压成一行。
/// 读不全也无所谓——摘要只是用来扫一眼辨认的。
fn excerpt_of(path: &Path) -> String {
    let Ok(mut file) = fs::File::open(path) else {
        return String::new();
    };
    let mut buf = [0u8; 1024];
    let Ok(read) = file.read(&mut buf) else {
        return String::new();
    };
    let text = String::from_utf8_lossy(&buf[..read]);
    let joined = text
        .lines()
        .filter(|line| !line.trim_start().starts_with('#'))
        .map(|line| line.trim().trim_start_matches(&['-', '*', '>', '`', ' ', '\t'][..]))
        .filter(|line| !line.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    joined.chars().take(90).collect()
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
    list_inner(&dir)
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

/// rename a memo file on disk; refuses to overwrite an existing one so a
/// typo can never swallow another memo. returns the stored file stem
#[tauri::command]
pub fn memo_rename(name: String, new_name: String) -> CmdResult<String> {
    let from = memo_path(&name).stringify_err()?;
    let to = memo_path(&new_name).stringify_err()?;
    let stem = to
        .file_stem()
        .unwrap_or_default()
        .to_string_lossy()
        .to_string();
    if from == to {
        return Ok(stem);
    }
    if to.exists() {
        return Err(format!("已存在同名备忘录「{stem}」"));
    }
    fs::rename(&from, &to).stringify_err()?;
    Ok(stem)
}

/// import picked .md files by absolute path (the HTML file input is
/// unreliable inside the WebView, so the dialog plugin yields paths);
/// returns the refreshed shelf, newest first
#[tauri::command]
pub fn memo_import(paths: Vec<String>) -> CmdResult<Vec<MemoItem>> {
    let dir = memos_dir().stringify_err()?;
    for raw in &paths {
        let source = PathBuf::from(raw);
        let stem = source
            .file_stem()
            .and_then(|s| s.to_str())
            .map(str::to_string)
            .unwrap_or_default();
        let Ok(cleaned) = sanitize(&stem) else {
            continue;
        };
        let bytes = fs::read(&source).map_err(|e| format!("{cleaned}: {e}"))?;
        let content = String::from_utf8_lossy(&bytes).into_owned();
        fs::write(dir.join(format!("{cleaned}.md")), content)
            .map_err(|e| format!("{cleaned}: {e}"))?;
    }
    list_inner(&dir)
}

fn list_inner(dir: &std::path::Path) -> CmdResult<Vec<MemoItem>> {
    let mut items = Vec::new();
    for entry in fs::read_dir(dir).stringify_err()?.flatten() {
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
            excerpt: excerpt_of(&path),
        });
    }
    items.sort_by(|a, b| b.updated.cmp(&a.updated).then(a.name.cmp(&b.name)));
    Ok(items)
}

#[tauri::command]
pub fn memo_delete(name: String) -> CmdResult {
    fs::remove_file(memo_path(&name).stringify_err()?).stringify_err()
}
