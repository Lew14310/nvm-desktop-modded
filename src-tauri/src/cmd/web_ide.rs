// 网页版 IDE（Monaco）的文件访问：列目录 / 读文本 / 写文本 / 新建 / 新建目录 / 重命名 / 删除（移入回收站，可撤销）/
// 复制 / 属性 / 搜索 / Git 状态 / 在系统文件管理器与终端中打开。
// 目录按需逐层展开，避免一上来递归整棵项目树把前端卡住；体量大或纯产物的
// 目录在列表里默认隐藏（可在界面上切到显示），JSON 能看懂的文件全部保留。
use std::{
    borrow::Cow,
    collections::HashMap,
    ffi::OsStr,
    fs,
    io::{BufRead, BufReader, Read, Write},
    path::{Path, PathBuf},
    process::{Child, ChildStdin, Command, Stdio},
    sync::{Arc, LazyLock, Mutex},
    time::{SystemTime, UNIX_EPOCH},
};

use base64::Engine as _;
use serde::{Deserialize, Serialize};
use tauri::ipc::Channel;

use super::{CmdResult, StringifyErr};
use crate::utils::dirs as nvmd_dirs;

/// 单个文件可打开的上限：再大就不是「看一眼改一行」的场景，交给本地编辑器
const MAX_FILE_BYTES: u64 = 2 * 1024 * 1024;

/// 把阻塞的文件 / 进程操作丢到独立阻塞线程执行：
/// 不占主线程（窗口创建/重绘不被卡住），也不占 tokio 异步 worker（不饿死 IPC 运行时）。
async fn on_blocking<T, F>(job: F) -> CmdResult<T>
where
    T: Send + 'static,
    F: FnOnce() -> CmdResult<T> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(job)
        .await
        .map_err(|err| err.to_string())?
}

/// 图片 / SVG 预览读取上限：base64 后约 21MB，超出让用户用外部程序打开
const MAX_ASSET_BYTES: u64 = 16 * 1024 * 1024;

/// 列表里直接隐藏的目录：依赖缓存与构建产物，展开没有意义
const HIDDEN_DIRS: &[&str] = &[
    "node_modules",
    ".git",
    ".svn",
    ".hg",
    "target",
    "dist",
    "build",
    "out",
    ".next",
    ".nuxt",
    ".output",
    ".svelte-kit",
    ".turbo",
    ".cache",
    ".parcel-cache",
    ".pnpm-store",
    ".venv",
    "venv",
    "__pycache__",
    ".gradle",
    "coverage",
];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdeEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    /// 修改时间（unix 毫秒），排序 / 展示用，读不到就是 0
    pub mtime: u64,
}

fn mtime_ms(path: &Path) -> u64 {
    fs::metadata(path)
        .and_then(|meta| meta.modified())
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

#[tauri::command]
pub async fn web_ide_list(dir: String, show_ignored: Option<bool>) -> CmdResult<Vec<IdeEntry>> {
    on_blocking(move || web_ide_list_sync(dir, show_ignored)).await
}

fn web_ide_list_sync(dir: String, show_ignored: Option<bool>) -> CmdResult<Vec<IdeEntry>> {
    let show_ignored = show_ignored.unwrap_or(false);
    let mut entries = Vec::new();
    for entry in fs::read_dir(&dir).stringify_err()? {
        let Ok(entry) = entry else {
            continue;
        };
        let name = entry.file_name().to_string_lossy().to_string();
        let path = entry.path();
        // 符号链接按目标判定类型：指向目录的链接也当目录，展开后继续走这里
        let is_dir = match fs::metadata(&path) {
            Ok(meta) => meta.is_dir(),
            Err(_) => false,
        };
        if is_dir {
            if !show_ignored && HIDDEN_DIRS.contains(&name.as_str()) {
                continue;
            }
        } else if name == ".DS_Store" || name == "Thumbs.db" {
            continue;
        }
        entries.push(IdeEntry {
            name,
            path: path.to_string_lossy().to_string(),
            is_dir,
            mtime: mtime_ms(&path),
        });
    }
    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(entries)
}

#[tauri::command]
pub async fn web_ide_read(path: String) -> CmdResult<String> {
    on_blocking(move || web_ide_read_sync(path)).await
}

fn web_ide_read_sync(path: String) -> CmdResult<String> {
    let file = Path::new(&path);
    let meta = fs::metadata(file).stringify_err()?;
    if !meta.is_file() {
        return Err("not a regular file".into());
    }
    if meta.len() > MAX_FILE_BYTES {
        return Err("file is larger than 2 MB, open it in a local editor".into());
    }
    let bytes = fs::read(file).stringify_err()?;
    // 头 8KB 里出现 NUL 就当二进制，不往 Monaco 里塞乱码
    if bytes.iter().take(8192).any(|byte| *byte == 0) {
        return Err("binary files are not editable here".into());
    }
    String::from_utf8(bytes).map_err(|_| "file is not valid UTF-8 text".to_string())
}

#[tauri::command]
pub async fn web_ide_read_asset(path: String) -> CmdResult<String> {
    on_blocking(move || web_ide_read_asset_sync(path)).await
}

fn web_ide_read_asset_sync(path: String) -> CmdResult<String> {
    let file = Path::new(&path);
    let meta = fs::metadata(file).stringify_err()?;
    if !meta.is_file() {
        return Err("not a regular file".into());
    }
    if meta.len() > MAX_ASSET_BYTES {
        return Err("image is larger than 16 MB, open it in a local app".into());
    }
    let bytes = fs::read(file).stringify_err()?;
    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}

#[tauri::command]
pub async fn web_ide_write(path: String, content: String) -> CmdResult<()> {
    on_blocking(move || web_ide_write_sync(path, content)).await
}

fn web_ide_write_sync(path: String, content: String) -> CmdResult<()> {
    fs::write(path, content).stringify_err()
}

/// 新建文本文件：已存在时报错不覆盖；名称里带子目录（如 `.devcontainer/devcontainer.json`）时自动建父目录
#[tauri::command]
pub async fn web_ide_create(path: String, content: String) -> CmdResult<()> {
    on_blocking(move || web_ide_create_sync(path, content)).await
}

fn web_ide_create_sync(path: String, content: String) -> CmdResult<()> {
    let file = Path::new(&path);
    if file.symlink_metadata().is_ok() {
        return Err("already exists".into());
    }
    if let Some(parent) = file.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent).stringify_err()?;
        }
    }
    let mut handle = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(file)
        .stringify_err()?;
    if !content.is_empty() {
        handle.write_all(content.as_bytes()).stringify_err()?;
    }
    Ok(())
}

/// 新建目录（可一次建多层）
#[tauri::command]
pub async fn web_ide_mkdir(path: String) -> CmdResult<()> {
    on_blocking(move || web_ide_mkdir_sync(path)).await
}

fn web_ide_mkdir_sync(path: String) -> CmdResult<()> {
    let dir = Path::new(&path);
    if dir.symlink_metadata().is_ok() {
        return Err("already exists".into());
    }
    fs::create_dir_all(dir).stringify_err()
}

/// 重命名 / 移动文件或目录：目标已存在时报错不覆盖
#[tauri::command]
pub async fn web_ide_rename(from: String, to: String) -> CmdResult<()> {
    on_blocking(move || web_ide_rename_sync(from, to)).await
}

fn web_ide_rename_sync(from: String, to: String) -> CmdResult<()> {
    let source = Path::new(&from);
    let target = Path::new(&to);
    if from == to {
        return Ok(());
    }
    if source.symlink_metadata().is_err() {
        return Err("source does not exist".into());
    }
    if target.symlink_metadata().is_ok() {
        return Err("target already exists".into());
    }
    if let Some(parent) = target.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent).stringify_err()?;
        }
    }
    fs::rename(source, target).stringify_err()
}

// ---- 回收站（删除可撤销）：删除 = 移动到 ~/.nvmd/ide-trash/<token>，恢复 = 移回原路径 ----

const TRASH_TTL_MS: u64 = 24 * 60 * 60 * 1000;

#[derive(Serialize, Deserialize)]
struct TrashMeta {
    path: String,
    name: String,
    at: u64,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

fn trash_root() -> CmdResult<PathBuf> {
    Ok(nvmd_dirs::nvmd_home_dir()
        .stringify_err()?
        .join("ide-trash"))
}

fn safe_token(token: &str) -> bool {
    !token.is_empty()
        && token
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || ch == '-')
}

fn copy_recursive(from: &Path, to: &Path) -> std::io::Result<()> {
    let meta = fs::symlink_metadata(from)?;
    if meta.file_type().is_symlink() {
        #[cfg(unix)]
        {
            let link = fs::read_link(from)?;
            std::os::unix::fs::symlink(&link, to)?;
            return Ok(());
        }
        #[cfg(not(unix))]
        {
            if from.is_dir() {
                fs::create_dir_all(to)?;
            } else {
                fs::copy(from, to)?;
            }
            return Ok(());
        }
    }
    if meta.is_dir() {
        fs::create_dir_all(to)?;
        for entry in fs::read_dir(from)? {
            let entry = entry?;
            copy_recursive(&entry.path(), &to.join(entry.file_name()))?;
        }
        return Ok(());
    }
    fs::copy(from, to).map(|_| ())
}

/// 移动路径：同分区直接 rename；跨分区（如 Windows 不同盘）退回复制 + 删除源
fn move_path(from: &Path, to: &Path) -> std::io::Result<()> {
    if let Some(parent) = to.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent)?;
        }
    }
    if fs::rename(from, to).is_ok() {
        return Ok(());
    }
    copy_recursive(from, to)?;
    let meta = fs::symlink_metadata(from)?;
    if meta.is_dir() {
        fs::remove_dir_all(from)
    } else {
        fs::remove_file(from)
    }
}

/// 顺手清理超过保留时长的回收站条目；失败忽略，不影响本次删除
fn cleanup_trash(root: &Path) {
    let Ok(entries) = fs::read_dir(root) else {
        return;
    };
    let now = now_ms();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|ext| ext.to_str()) != Some("json") {
            continue;
        }
        let Ok(raw) = fs::read_to_string(&path) else {
            continue;
        };
        let Ok(meta) = serde_json::from_str::<TrashMeta>(&raw) else {
            continue;
        };
        if now.saturating_sub(meta.at) <= TRASH_TTL_MS {
            continue;
        }
        if let Some(token) = path.file_stem().and_then(|stem| stem.to_str()) {
            let _ = fs::remove_dir_all(root.join(token));
        }
        let _ = fs::remove_file(&path);
    }
}

/// 删除文件或目录：移入网页 IDE 的回收站并返回 token，可配合 web_ide_restore 撤销
#[tauri::command]
pub async fn web_ide_delete(path: String) -> CmdResult<String> {
    on_blocking(move || web_ide_delete_sync(path)).await
}

fn web_ide_delete_sync(path: String) -> CmdResult<String> {
    let target = Path::new(&path);
    fs::symlink_metadata(target).stringify_err()?;
    let name = target
        .file_name()
        .map(|value| value.to_string_lossy().to_string())
        .filter(|value| !value.is_empty())
        .ok_or_else(|| "invalid path".to_string())?;
    let root = trash_root()?;
    fs::create_dir_all(&root).stringify_err()?;
    cleanup_trash(&root);
    let millis = now_ms();
    let mut token = format!("t{millis}");
    let mut suffix = 1u32;
    while root.join(&token).exists() {
        suffix += 1;
        token = format!("t{millis}-{suffix}");
    }
    let entry_dir = root.join(&token);
    fs::create_dir_all(&entry_dir).stringify_err()?;
    move_path(target, &entry_dir.join(&name)).stringify_err()?;
    let meta_json = serde_json::to_string(&TrashMeta {
        path,
        name,
        at: millis,
    })
    .stringify_err()?;
    fs::write(root.join(format!("{token}.json")), meta_json).stringify_err()?;
    Ok(token)
}

/// 从回收站恢复到原路径（原位置已被占用时报错不覆盖）
#[tauri::command]
pub async fn web_ide_restore(token: String) -> CmdResult<String> {
    on_blocking(move || web_ide_restore_sync(token)).await
}

fn web_ide_restore_sync(token: String) -> CmdResult<String> {
    if !safe_token(&token) {
        return Err("invalid token".into());
    }
    let root = trash_root()?;
    let meta_path = root.join(format!("{token}.json"));
    let raw = fs::read_to_string(&meta_path).map_err(|_| "trash entry not found".to_string())?;
    let meta: TrashMeta = serde_json::from_str(&raw).stringify_err()?;
    let stored = root.join(&token).join(&meta.name);
    if stored.symlink_metadata().is_err() {
        let _ = fs::remove_file(&meta_path);
        return Err("trash entry is empty".into());
    }
    let target = Path::new(&meta.path);
    if target.symlink_metadata().is_ok() {
        return Err("target already exists".into());
    }
    move_path(&stored, target).stringify_err()?;
    let _ = fs::remove_dir_all(root.join(&token));
    let _ = fs::remove_file(&meta_path);
    Ok(meta.path)
}

/// 彻底清除回收站里的某一条（不影响原路径）
#[tauri::command]
pub async fn web_ide_purge(token: String) -> CmdResult<()> {
    on_blocking(move || web_ide_purge_sync(token)).await
}

fn web_ide_purge_sync(token: String) -> CmdResult<()> {
    if !safe_token(&token) {
        return Ok(());
    }
    let root = trash_root()?;
    let _ = fs::remove_dir_all(root.join(&token));
    let _ = fs::remove_file(root.join(format!("{token}.json")));
    Ok(())
}

fn unique_dest(dir: &Path, name: &str) -> PathBuf {
    let first = dir.join(name);
    if fs::symlink_metadata(&first).is_err() {
        return first;
    }
    let path = Path::new(name);
    let stem = path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or(name);
    let extension = path.extension().and_then(|value| value.to_str());
    let mut index = 2u64;
    loop {
        let next = match extension {
            Some(ext) => format!("{stem} ({index}).{ext}"),
            None => format!("{name} ({index})"),
        };
        let candidate = dir.join(next);
        if fs::symlink_metadata(&candidate).is_err() {
            return candidate;
        }
        index += 1;
    }
}

/// 复制文件或目录到目标目录：同名已存在时自动加 ` (2)` 之类的后缀，不覆盖；返回实际落盘路径
#[tauri::command]
pub async fn web_ide_copy(
    from: String,
    to_dir: String,
    new_name: Option<String>,
) -> CmdResult<String> {
    on_blocking(move || web_ide_copy_sync(from, to_dir, new_name)).await
}

fn web_ide_copy_sync(from: String, to_dir: String, new_name: Option<String>) -> CmdResult<String> {
    let source = Path::new(&from);
    let source_meta = fs::symlink_metadata(source).stringify_err()?;
    let dest_dir = Path::new(&to_dir);
    let dest_meta = fs::metadata(dest_dir).stringify_err()?;
    if !dest_meta.is_dir() {
        return Err("target is not a folder".into());
    }
    let base = match new_name {
        Some(name) => {
            let trimmed = name.trim();
            if trimmed.is_empty()
                || trimmed == "."
                || trimmed == ".."
                || trimmed.contains('/')
                || trimmed.contains('\\')
            {
                return Err("invalid name".into());
            }
            trimmed.to_string()
        }
        None => source
            .file_name()
            .map(|value| value.to_string_lossy().to_string())
            .ok_or_else(|| "invalid source".to_string())?,
    };
    if source_meta.is_dir() {
        let canon_source = fs::canonicalize(source).stringify_err()?;
        let canon_dest = fs::canonicalize(dest_dir).stringify_err()?;
        if canon_dest == canon_source || canon_dest.starts_with(&canon_source) {
            return Err("cannot copy a folder into itself".into());
        }
    }
    let target = unique_dest(dest_dir, &base);
    copy_recursive(source, &target).stringify_err()?;
    Ok(target.to_string_lossy().to_string())
}

// ---- 属性 / 搜索 / Git 状态 / 系统文件管理器与终端 ----

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdeStat {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    /// 文件字节数；目录为 0
    pub size: u64,
    pub mtime: u64,
}

#[tauri::command]
pub async fn web_ide_stat(path: String) -> CmdResult<IdeStat> {
    on_blocking(move || web_ide_stat_sync(path)).await
}

fn web_ide_stat_sync(path: String) -> CmdResult<IdeStat> {
    let target = Path::new(&path);
    let meta = fs::metadata(target).stringify_err()?;
    let is_dir = meta.is_dir();
    Ok(IdeStat {
        name: target
            .file_name()
            .map(|value| value.to_string_lossy().to_string())
            .unwrap_or_default(),
        path: path.clone(),
        is_dir,
        size: if is_dir { 0 } else { meta.len() },
        mtime: mtime_ms(target),
    })
}

const MAX_SEARCH_HITS: usize = 200;
const MAX_SEARCH_FILES: usize = 20_000;
const MAX_SEARCH_BYTES: u64 = 512 * 1024;
const MAX_SEARCH_LINE_HITS: usize = 5;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdeSearchHit {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub mtime: u64,
    /// 内容命中时是 1 起始的行号，纯文件名命中为 None
    pub line: Option<u32>,
    /// 内容命中的那一行预览（截到 140 字符）
    pub preview: Option<String>,
}

/// 全词匹配的单词字符：与前端 `[A-Za-z0-9_$]` 保持一致
fn is_word_char(ch: char) -> bool {
    ch.is_ascii_alphanumeric() || ch == '_' || ch == '$'
}

/// 全词匹配：在已统一大小写的文本里找 needle，避免 `(?<!…)` 一类依赖；
/// 命中在词中间时从命中的下一个字符继续找，不会漏掉紧邻的候选
fn whole_word_contains(hay: &str, needle: &str) -> bool {
    let mut offset = 0usize;
    while offset < hay.len() {
        let Some(found) = hay[offset..].find(needle) else {
            return false;
        };
        let start = offset + found;
        let end = start + needle.len();
        let before = hay[..start].chars().next_back();
        let after = hay[end..].chars().next();
        if before.map_or(true, |ch| !is_word_char(ch)) && after.map_or(true, |ch| !is_word_char(ch))
        {
            return true;
        }
        let Some(ch) = hay[start..].chars().next() else {
            return false;
        };
        offset = start + ch.len_utf8();
        if offset >= hay.len() {
            break;
        }
    }
    false
}

/// 搜索 / 待办扫描共用的匹配器：查询串（及小写形式）只预计算一次，逐行 / 逐文件名复用
struct TextMatcher<'a> {
    query: Cow<'a, str>,
    match_case: bool,
    whole_word: bool,
}

impl<'a> TextMatcher<'a> {
    fn new(needle: &'a str, match_case: bool, whole_word: bool) -> Self {
        let query = if match_case {
            Cow::Borrowed(needle)
        } else {
            Cow::Owned(needle.to_lowercase())
        };
        Self {
            query,
            match_case,
            whole_word,
        }
    }

    /// 按字面量匹配一段文本：可选区分大小写与全词匹配（全词两侧不能紧邻字母 / 数字 / _ / $）
    fn matches(&self, text: &str) -> bool {
        if self.query.is_empty() {
            return false;
        }
        if self.match_case {
            if self.whole_word {
                whole_word_contains(text, &self.query)
            } else {
                text.contains(self.query.as_ref())
            }
        } else {
            let hay = text.to_lowercase();
            if self.whole_word {
                whole_word_contains(&hay, &self.query)
            } else {
                hay.contains(self.query.as_ref())
            }
        }
    }
}

fn search_walk(
    dir: &Path,
    matcher: &TextMatcher,
    search_content: bool,
    hits: &mut Vec<IdeSearchHit>,
    visited: &mut usize,
) {
    if hits.len() >= MAX_SEARCH_HITS || *visited >= MAX_SEARCH_FILES {
        return;
    }
    let Ok(read) = fs::read_dir(dir) else {
        return;
    };
    let mut items: Vec<(String, PathBuf, bool)> = Vec::new();
    for entry in read.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let path = entry.path();
        let is_dir = fs::metadata(&path)
            .map(|meta| meta.is_dir())
            .unwrap_or(false);
        if is_dir {
            if HIDDEN_DIRS.contains(&name.as_str()) {
                continue;
            }
        } else if name == ".DS_Store" || name == "Thumbs.db" {
            continue;
        }
        items.push((name, path, is_dir));
    }
    items.sort_by(|a, b| {
        b.2.cmp(&a.2)
            .then_with(|| a.0.to_lowercase().cmp(&b.0.to_lowercase()))
    });
    for (name, path, is_dir) in items {
        if hits.len() >= MAX_SEARCH_HITS || *visited >= MAX_SEARCH_FILES {
            return;
        }
        *visited += 1;
        if matcher.matches(&name) {
            hits.push(IdeSearchHit {
                name: name.clone(),
                path: path.to_string_lossy().to_string(),
                is_dir,
                mtime: mtime_ms(&path),
                line: None,
                preview: None,
            });
        }
        if is_dir {
            search_walk(&path, matcher, search_content, hits, visited);
            continue;
        }
        if !search_content {
            continue;
        }
        let Ok(meta) = fs::metadata(&path) else {
            continue;
        };
        if meta.len() > MAX_SEARCH_BYTES {
            continue;
        }
        let Ok(bytes) = fs::read(&path) else {
            continue;
        };
        if bytes.iter().take(4096).any(|byte| *byte == 0) {
            continue;
        }
        let Ok(text) = String::from_utf8(bytes) else {
            continue;
        };
        let mut in_file = 0usize;
        for (index, line) in text.lines().enumerate() {
            if in_file >= MAX_SEARCH_LINE_HITS || hits.len() >= MAX_SEARCH_HITS {
                break;
            }
            if !matcher.matches(line) {
                continue;
            }
            let preview: String = line.trim().chars().take(140).collect();
            hits.push(IdeSearchHit {
                name: name.clone(),
                path: path.to_string_lossy().to_string(),
                is_dir: false,
                mtime: mtime_ms(&path),
                line: Some((index + 1) as u32),
                preview: Some(preview),
            });
            in_file += 1;
        }
    }
}

/// 按文件名（以及可选的文件内容）在工作区里递归搜索，跳过依赖与构建产物目录
#[tauri::command]
pub async fn web_ide_search(
    root: String,
    query: String,
    content: Option<bool>,
    match_case: Option<bool>,
    whole_word: Option<bool>,
) -> CmdResult<Vec<IdeSearchHit>> {
    on_blocking(move || web_ide_search_sync(root, query, content, match_case, whole_word)).await
}

fn web_ide_search_sync(
    root: String,
    query: String,
    content: Option<bool>,
    match_case: Option<bool>,
    whole_word: Option<bool>,
) -> CmdResult<Vec<IdeSearchHit>> {
    let needle = query.trim().to_string();
    if needle.is_empty() {
        return Ok(Vec::new());
    }
    let root_path = Path::new(&root);
    if !root_path.is_dir() {
        return Err("root is not a folder".into());
    }
    let matcher = TextMatcher::new(
        &needle,
        match_case.unwrap_or(false),
        whole_word.unwrap_or(false),
    );
    let mut hits = Vec::new();
    let mut visited = 0usize;
    search_walk(
        root_path,
        &matcher,
        content.unwrap_or(true),
        &mut hits,
        &mut visited,
    );
    Ok(hits)
}

const MAX_TODOS: usize = 400;
const MAX_TODOS_PER_FILE: usize = 30;
const TODO_KEYWORDS: &[&str] = &["TODO", "FIXME", "HACK", "NOTE", "XXX"];

/// 行首关键词匹配：返回关键词长度（字节），大小写不敏感
fn todo_keyword_len(rest: &str) -> Option<usize> {
    for keyword in TODO_KEYWORDS {
        let len = keyword.len();
        let Some(head) = rest.as_bytes().get(..len) else {
            continue;
        };
        if head.eq_ignore_ascii_case(keyword.as_bytes()) {
            return Some(len);
        }
    }
    None
}

/// 跳过空白并告诉调用方是否真的跳过了
fn skip_leading_ws(text: &str) -> (&str, bool) {
    let trimmed = text.trim_start();
    (trimmed, trimmed.len() != text.len())
}

/// 关键词后面是否跟着 `(负责人)` / `[标签]` 与冒号 / 短横线 / 空白 / 行尾；
/// 与前端 TODO_PATTERN 同口径，避免后端命中但前端解析丢弃
fn todo_separator_follows(rest: &str) -> bool {
    let (after_ws, had_ws) = skip_leading_ws(rest);
    let mut tail = after_ws;
    let mut had_ws = had_ws;
    if let Some(open) = tail.chars().next().filter(|ch| *ch == '(' || *ch == '[') {
        let close = if open == '(' { ')' } else { ']' };
        let Some(close_offset) = tail.find(close) else {
            return false;
        };
        let inner = &tail[1..close_offset];
        if inner.chars().next().map_or(true, |ch| ch.is_whitespace())
            || inner.contains(')')
            || inner.contains(']')
        {
            return false;
        }
        let (after_bracket, bracket_ws) = skip_leading_ws(&tail[close_offset + 1..]);
        tail = after_bracket;
        had_ws = bracket_ws;
    }
    if tail.is_empty() {
        return true;
    }
    match tail.chars().next() {
        Some(ch) if ch == ':' || ch == '：' || ch == '-' => true,
        _ => had_ws,
    }
}

/// 一行是否包含 TODO / FIXME / HACK / NOTE / XXX 关键词（不区分大小写，整词，且后接分隔符）
fn line_has_todo(line: &str) -> bool {
    let lower = line.to_lowercase();
    let mut prev: Option<char> = None;
    for (start, ch) in lower.char_indices() {
        if prev.map_or(true, |prev_ch| !is_word_char(prev_ch)) {
            if let Some(len) = todo_keyword_len(&lower[start..]) {
                if todo_separator_follows(&lower[start + len..]) {
                    return true;
                }
            }
        }
        prev = Some(ch);
    }
    false
}

fn todo_walk(dir: &Path, hits: &mut Vec<IdeSearchHit>, visited: &mut usize) {
    if hits.len() >= MAX_TODOS || *visited >= MAX_SEARCH_FILES {
        return;
    }
    let Ok(read) = fs::read_dir(dir) else {
        return;
    };
    let mut items: Vec<(String, PathBuf, bool)> = Vec::new();
    for entry in read.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let path = entry.path();
        let is_dir = fs::metadata(&path)
            .map(|meta| meta.is_dir())
            .unwrap_or(false);
        if is_dir {
            if HIDDEN_DIRS.contains(&name.as_str()) {
                continue;
            }
        } else if name == ".DS_Store" || name == "Thumbs.db" {
            continue;
        }
        items.push((name, path, is_dir));
    }
    items.sort_by(|a, b| {
        b.2.cmp(&a.2)
            .then_with(|| a.0.to_lowercase().cmp(&b.0.to_lowercase()))
    });
    for (name, path, is_dir) in items {
        if hits.len() >= MAX_TODOS || *visited >= MAX_SEARCH_FILES {
            return;
        }
        *visited += 1;
        if is_dir {
            todo_walk(&path, hits, visited);
            continue;
        }
        let Ok(meta) = fs::metadata(&path) else {
            continue;
        };
        if meta.len() > MAX_SEARCH_BYTES {
            continue;
        }
        let Ok(bytes) = fs::read(&path) else {
            continue;
        };
        if bytes.iter().take(4096).any(|byte| *byte == 0) {
            continue;
        }
        let Ok(text) = String::from_utf8(bytes) else {
            continue;
        };
        let mut in_file = 0usize;
        for (index, line) in text.lines().enumerate() {
            if in_file >= MAX_TODOS_PER_FILE || hits.len() >= MAX_TODOS {
                break;
            }
            if !line_has_todo(line) {
                continue;
            }
            let preview: String = line.trim().chars().take(160).collect();
            hits.push(IdeSearchHit {
                name: name.clone(),
                path: path.to_string_lossy().to_string(),
                is_dir: false,
                mtime: mtime_ms(&path),
                line: Some((index + 1) as u32),
                preview: Some(preview),
            });
            in_file += 1;
        }
    }
}

/// 扫描工作区里的 TODO / FIXME / HACK / NOTE / XXX 注释行，按文件顺序返回命中
#[tauri::command]
pub async fn web_ide_todos(root: String) -> CmdResult<Vec<IdeSearchHit>> {
    on_blocking(move || web_ide_todos_sync(root)).await
}

fn web_ide_todos_sync(root: String) -> CmdResult<Vec<IdeSearchHit>> {
    let root_path = Path::new(&root);
    if !root_path.is_dir() {
        return Err("root is not a folder".into());
    }
    let mut hits = Vec::new();
    let mut visited = 0usize;
    todo_walk(root_path, &mut hits, &mut visited);
    Ok(hits)
}

const MAX_REVIEW_FILES: usize = 800;
const MAX_REVIEW_BYTES: u64 = 512 * 1024;
const REVIEW_EXTENSIONS: &[&str] = &[
    "js", "mjs", "cjs", "jsx", "ts", "mts", "cts", "tsx", "vue", "html", "htm",
];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdeReviewFile {
    pub path: String,
    pub size: u64,
    pub mtime: u64,
}

fn review_walk(dir: &Path, files: &mut Vec<IdeReviewFile>, visited: &mut usize) {
    if files.len() >= MAX_REVIEW_FILES || *visited >= MAX_SEARCH_FILES {
        return;
    }
    let Ok(read) = fs::read_dir(dir) else {
        return;
    };
    let mut items: Vec<(String, PathBuf, bool)> = Vec::new();
    for entry in read.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let path = entry.path();
        let is_dir = fs::metadata(&path)
            .map(|meta| meta.is_dir())
            .unwrap_or(false);
        if is_dir {
            if HIDDEN_DIRS.contains(&name.as_str()) {
                continue;
            }
        } else if name == ".DS_Store" || name == "Thumbs.db" {
            continue;
        }
        items.push((name, path, is_dir));
    }
    items.sort_by(|a, b| {
        b.2.cmp(&a.2)
            .then_with(|| a.0.to_lowercase().cmp(&b.0.to_lowercase()))
    });
    for (_, path, is_dir) in items {
        if files.len() >= MAX_REVIEW_FILES || *visited >= MAX_SEARCH_FILES {
            return;
        }
        *visited += 1;
        if is_dir {
            review_walk(&path, files, visited);
            continue;
        }
        let Ok(meta) = fs::metadata(&path) else {
            continue;
        };
        if meta.len() > MAX_REVIEW_BYTES {
            continue;
        }
        let ext = path
            .extension()
            .and_then(|value| value.to_str())
            .map(|value| value.to_ascii_lowercase())
            .unwrap_or_default();
        if !REVIEW_EXTENSIONS.contains(&ext.as_str()) {
            continue;
        }
        files.push(IdeReviewFile {
            path: path.to_string_lossy().to_string(),
            size: meta.len(),
            mtime: mtime_ms(&path),
        });
    }
}

/// 列出工作区里需要自动审查的前端源码文件（跳过依赖 / 构建目录与超大文件）
#[tauri::command]
pub async fn web_ide_review_files(root: String) -> CmdResult<Vec<IdeReviewFile>> {
    tauri::async_runtime::spawn_blocking(move || review_files_sync(root))
        .await
        .map_err(|err| err.to_string())?
}

fn review_files_sync(root: String) -> CmdResult<Vec<IdeReviewFile>> {
    let root_path = Path::new(&root);
    if !root_path.is_dir() {
        return Err("root is not a folder".into());
    }
    let mut files = Vec::new();
    let mut visited = 0usize;
    review_walk(root_path, &mut files, &mut visited);
    Ok(files)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdeGitEntry {
    pub path: String,
    /// 单字母状态：U 未跟踪 / A 新增 / M 修改 / D 删除 / R 重命名 / C 冲突
    pub status: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdeGitStatus {
    pub available: bool,
    pub branch: String,
    pub entries: Vec<IdeGitEntry>,
}

#[allow(unused_mut)]
fn git_command(root: &str, args: &[&str]) -> Command {
    let mut command = Command::new("git");
    command
        .arg("-C")
        .arg(root)
        .args(args)
        // 绝不让 git 在后台等账号密码输入（否则前端会一直转圈）
        .env("GIT_TERMINAL_PROMPT", "0");
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    command
}

fn join_root_path(root: &str, rel: &str) -> String {
    let sep = if root.contains('\\') && !root.contains('/') {
        '\\'
    } else {
        '/'
    };
    let trimmed = root.trim_end_matches(['/', '\\']);
    let rel = rel.replace('/', &sep.to_string());
    format!("{trimmed}{sep}{rel}")
}

fn git_status_letter(x: char, y: char) -> Option<char> {
    if x == '!' {
        return None;
    }
    if x == '?' {
        return Some('U');
    }
    if x == 'U' || y == 'U' || (x == 'A' && y == 'A') || (x == 'D' && y == 'D') {
        return Some('C');
    }
    if x == 'R' || y == 'R' || x == 'C' || y == 'C' {
        return Some('R');
    }
    if x == 'A' || y == 'A' {
        return Some('A');
    }
    if x == 'D' || y == 'D' {
        return Some('D');
    }
    Some('M')
}

/// 项目根目录的 Git 变更清单（`git status --porcelain -z -uall`）；不是仓库就返回 available=false
#[tauri::command]
pub async fn web_ide_git_status(root: String) -> CmdResult<IdeGitStatus> {
    tauri::async_runtime::spawn_blocking(move || git_status_sync(root))
        .await
        .map_err(|err| err.to_string())?
}

fn git_status_sync(root: String) -> CmdResult<IdeGitStatus> {
    let empty = IdeGitStatus {
        available: false,
        branch: String::new(),
        entries: Vec::new(),
    };
    let Ok(output) = git_command(&root, &["status", "--porcelain=v1", "-z", "-uall"]).output()
    else {
        return Ok(empty);
    };
    if !output.status.success() {
        return Ok(empty);
    }
    let branch = git_command(&root, &["rev-parse", "--abbrev-ref", "HEAD"])
        .output()
        .ok()
        .filter(|out| out.status.success())
        .map(|out| String::from_utf8_lossy(&out.stdout).trim().to_string())
        .unwrap_or_default();
    let raw = String::from_utf8_lossy(&output.stdout).to_string();
    let mut entries = Vec::new();
    let mut records = raw.split('\0');
    while let Some(record) = records.next() {
        let bytes = record.as_bytes();
        if bytes.len() < 4 {
            continue;
        }
        let x = bytes[0] as char;
        let y = bytes[1] as char;
        let Some(status) = git_status_letter(x, y) else {
            continue;
        };
        entries.push(IdeGitEntry {
            path: join_root_path(&root, &record[3..]),
            status: status.to_string(),
        });
        if x == 'R' || y == 'R' || x == 'C' || y == 'C' {
            // 重命名 / 复制记录后面还跟着原路径，跳过
            records.next();
        }
    }
    Ok(IdeGitStatus {
        available: true,
        branch,
        entries,
    })
}

/// 前端传来的绝对路径换成相对仓库根目录的路径（统一 `/` 分隔，禁止跳出项目）
fn rel_in_root(root: &str, path: &str) -> Result<String, String> {
    let normalized_root = root.trim_end_matches(['/', '\\']).replace('\\', "/");
    let normalized_path = path.replace('\\', "/");
    if normalized_path == normalized_root {
        return Err("path is the project root".into());
    }
    let prefix = format!("{normalized_root}/");
    let rel = normalized_path
        .strip_prefix(&prefix)
        .ok_or_else(|| "path outside project".to_string())?;
    if rel.is_empty()
        || rel
            .split('/')
            .any(|segment| segment.is_empty() || segment == "." || segment == "..")
    {
        return Err("invalid path".into());
    }
    Ok(rel.to_string())
}

fn git_stdout_trim(output: &std::process::Output) -> String {
    String::from_utf8_lossy(&output.stdout).trim().to_string()
}

fn git_error_text(output: &std::process::Output) -> String {
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    if !stderr.is_empty() {
        return stderr;
    }
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if !stdout.is_empty() {
        return stdout;
    }
    format!("git exited with {}", output.status)
}

/// 执行一条 git 命令：成功返回 stdout（trim 后），失败把 git 的 stderr 原样带回给前端展示
fn git_run_ok(root: &str, args: &[&str]) -> Result<String, String> {
    let output = git_command(root, args)
        .output()
        .map_err(|error| error.to_string())?;
    if output.status.success() {
        Ok(git_stdout_trim(&output))
    } else {
        Err(git_error_text(&output))
    }
}

/// 需要联网的 git（push / pull）：禁用交互式凭据提示与编辑器，避免进程卡住
fn git_network(root: &str, args: &[&str]) -> Result<String, String> {
    let output = git_command(root, args)
        .env("GIT_EDITOR", "true")
        .env("GCM_INTERACTIVE", "never")
        .output()
        .map_err(|error| error.to_string())?;
    if !output.status.success() {
        return Err(git_error_text(&output));
    }
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    Ok(if stdout.is_empty() { stderr } else { stdout })
}

/// 未跟踪 / 首次提交前的文件：`git diff HEAD` 看不到，按整份新增拼一份 unified diff
fn synth_new_file_diff(rel: &str, abs_path: &str) -> String {
    let path = Path::new(abs_path);
    let Ok(metadata) = fs::metadata(path) else {
        return String::new();
    };
    if !metadata.is_file() {
        return String::new();
    }
    if metadata.len() > MAX_FILE_BYTES {
        return format!("diff --git a/{rel} b/{rel}\n(new file is larger than 2 MB)\n");
    }
    let Ok(bytes) = fs::read(path) else {
        return String::new();
    };
    if bytes.iter().take(4096).any(|byte| *byte == 0) {
        return format!("diff --git a/{rel} b/{rel}\nBinary file\n");
    }
    let content = String::from_utf8_lossy(&bytes).to_string();
    let trimmed = content.strip_suffix('\n').unwrap_or(&content);
    let lines: Vec<&str> = if content.is_empty() {
        Vec::new()
    } else {
        trimmed.split('\n').collect()
    };
    let mut diff = format!(
        "diff --git a/{rel} b/{rel}\nnew file mode 100644\n--- /dev/null\n+++ b/{rel}\n@@ -0,0 +1,{} @@\n",
        lines.len()
    );
    for line in lines {
        diff.push('+');
        diff.push_str(line);
        diff.push('\n');
    }
    diff
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdeGitCommitResult {
    pub hash: String,
    pub summary: String,
    pub push_error: Option<String>,
}

/// 提交勾选的文件：只把选中路径 `git add` 并随本次提交写进索引/提交
/// （其余已暂存内容不会被一起带上，语义同 `git commit -- <paths>`）；
/// `amend` 修正上一次提交，`push` 提交成功后接着 `git push`（推送失败不算提交失败，放在 pushError 里返回）
#[tauri::command]
pub async fn web_ide_git_commit(
    root: String,
    message: String,
    paths: Vec<String>,
    amend: Option<bool>,
    push: Option<bool>,
) -> CmdResult<IdeGitCommitResult> {
    on_blocking(move || web_ide_git_commit_sync(root, message, paths, amend, push)).await
}

fn web_ide_git_commit_sync(
    root: String,
    message: String,
    paths: Vec<String>,
    amend: Option<bool>,
    push: Option<bool>,
) -> CmdResult<IdeGitCommitResult> {
    let message = message.trim().to_string();
    if message.is_empty() {
        return Err("commit message is empty".into());
    }
    let amend = amend.unwrap_or(false);
    let mut rels = Vec::new();
    for path in &paths {
        rels.push(rel_in_root(&root, path)?);
    }
    if rels.is_empty() && !amend {
        return Err("no files selected".into());
    }
    if !rels.is_empty() {
        let mut args: Vec<&str> = vec!["add", "-A", "--"];
        for rel in &rels {
            args.push(rel);
        }
        git_run_ok(&root, &args).map_err(|error| format!("git add failed: {error}"))?;
    }
    let mut args: Vec<String> = vec!["commit".into(), "-m".into(), message];
    if amend {
        args.push("--amend".into());
    }
    if !rels.is_empty() {
        args.push("--".into());
        for rel in &rels {
            args.push(rel.clone());
        }
    }
    let arg_refs: Vec<&str> = args.iter().map(String::as_str).collect();
    git_run_ok(&root, &arg_refs).map_err(|error| format!("git commit failed: {error}"))?;
    let hash = git_run_ok(&root, &["rev-parse", "--short", "HEAD"]).unwrap_or_default();
    let summary = git_run_ok(&root, &["log", "-1", "--pretty=%s"]).unwrap_or_default();
    let mut push_error = None;
    if push.unwrap_or(false) {
        if let Err(error) = git_network(&root, &["push"]) {
            push_error = Some(error);
        }
    }
    Ok(IdeGitCommitResult {
        hash,
        summary,
        push_error,
    })
}

/// 单个文件的工作区差异（相对 HEAD，已暂存 + 未暂存的修改合在一起；未跟踪文件按整份新增展示）
#[tauri::command]
pub async fn web_ide_git_diff(root: String, path: String) -> CmdResult<String> {
    on_blocking(move || web_ide_git_diff_sync(root, path)).await
}

fn web_ide_git_diff_sync(root: String, path: String) -> CmdResult<String> {
    let rel = rel_in_root(&root, &path)?;
    let output = git_command(&root, &["diff", "HEAD", "--", &rel])
        .output()
        .stringify_err()?;
    let text = String::from_utf8_lossy(&output.stdout).to_string();
    if output.status.success() && !text.trim().is_empty() {
        return Ok(text);
    }
    // HEAD 还不存在（仓库里一次提交都没有）或文件未跟踪：退回按整份新增生成
    let status = git_command(
        &root,
        &["status", "--porcelain=v1", "-z", "-uall", "--", &rel],
    )
    .output()
    .ok()
    .map(|out| String::from_utf8_lossy(&out.stdout).to_string())
    .unwrap_or_default();
    if status.starts_with("??") || status.starts_with("A ") {
        return Ok(synth_new_file_diff(&rel, &path));
    }
    Ok(text)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdeGitCommitFile {
    pub path: String,
    pub rel: String,
    pub status: String,
}

/// 某次提交改动的文件清单（相对仓库根路径）
#[tauri::command]
pub async fn web_ide_git_commit_files(
    root: String,
    hash: String,
) -> CmdResult<Vec<IdeGitCommitFile>> {
    on_blocking(move || web_ide_git_commit_files_sync(root, hash)).await
}

fn web_ide_git_commit_files_sync(root: String, hash: String) -> CmdResult<Vec<IdeGitCommitFile>> {
    let safe_hash = hash.trim();
    if safe_hash.is_empty() || safe_hash.starts_with('-') {
        return Err("invalid commit hash".into());
    }
    let output = git_command(
        &root,
        &[
            "diff-tree",
            "--no-commit-id",
            "--name-status",
            "-r",
            "--no-renames",
            safe_hash,
        ],
    )
    .output()
    .stringify_err()?;
    if !output.status.success() {
        return Err(format!("git show failed: {}", git_error_text(&output)).into());
    }
    let raw = String::from_utf8_lossy(&output.stdout).to_string();
    let mut files = Vec::new();
    for line in raw.lines() {
        let mut parts = line.split('\t');
        let Some(code) = parts.next() else { continue };
        let Some(rel) = parts.next() else { continue };
        let status = code.chars().next().unwrap_or('M').to_string();
        files.push(IdeGitCommitFile {
            path: join_root_path(&root, rel),
            rel: rel.to_string(),
            status,
        });
    }
    Ok(files)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdeGitFileVersions {
    pub old: String,
    pub new: String,
}

/// 某次提交里单个文件改动前后的内容（用于并排 diff；新增时 old 为空，删除时 new 为空）
#[tauri::command]
pub async fn web_ide_git_commit_file(
    root: String,
    hash: String,
    path: String,
) -> CmdResult<IdeGitFileVersions> {
    on_blocking(move || web_ide_git_commit_file_sync(root, hash, path)).await
}

fn web_ide_git_commit_file_sync(
    root: String,
    hash: String,
    path: String,
) -> CmdResult<IdeGitFileVersions> {
    let safe_hash = hash.trim();
    if safe_hash.is_empty() || safe_hash.starts_with('-') {
        return Err("invalid commit hash".into());
    }
    let rel = rel_in_root(&root, &path)?;
    let read_blob = |spec: String| -> String {
        git_command(&root, &["show", &spec])
            .output()
            .ok()
            .filter(|out| out.status.success())
            .map(|out| String::from_utf8_lossy(&out.stdout).to_string())
            .unwrap_or_default()
    };
    let old = read_blob(format!("{safe_hash}^:{rel}"));
    let new = read_blob(format!("{safe_hash}:{rel}"));
    Ok(IdeGitFileVersions { old, new })
}

/// 丢弃选中文件的未提交更改：未跟踪文件直接删除；已暂存的新文件取消暂存并删除；其余还原到 HEAD
#[tauri::command]
pub async fn web_ide_git_discard(root: String, paths: Vec<String>) -> CmdResult<()> {
    on_blocking(move || web_ide_git_discard_sync(root, paths)).await
}

fn web_ide_git_discard_sync(root: String, paths: Vec<String>) -> CmdResult<()> {
    let mut rels = Vec::new();
    for path in &paths {
        rels.push((rel_in_root(&root, path)?, path.clone()));
    }
    let output = git_command(&root, &["status", "--porcelain=v1", "-z", "-uall"])
        .output()
        .stringify_err()?;
    if !output.status.success() {
        return Err(format!("git status failed: {}", git_error_text(&output)).into());
    }
    let raw = String::from_utf8_lossy(&output.stdout).to_string();
    let mut codes: std::collections::HashMap<String, (char, char)> =
        std::collections::HashMap::new();
    let mut records = raw.split('\0');
    while let Some(record) = records.next() {
        let bytes = record.as_bytes();
        if bytes.len() < 4 {
            continue;
        }
        let x = bytes[0] as char;
        let y = bytes[1] as char;
        codes.insert(record[3..].to_string(), (x, y));
        if x == 'R' || y == 'R' || x == 'C' || y == 'C' {
            records.next();
        }
    }
    let mut failures: Vec<String> = Vec::new();
    for (rel, abs) in rels {
        let Some(&(x, y)) = codes.get(&rel) else {
            continue;
        };
        if x == '?' && y == '?' {
            let target = Path::new(&abs);
            let removed = if target.is_dir() {
                fs::remove_dir_all(target)
            } else {
                fs::remove_file(target)
            };
            if let Err(error) = removed {
                failures.push(format!("{rel}: {error}"));
            }
            continue;
        }
        if x == 'A' {
            let _ = git_command(
                &root,
                &["rm", "-f", "--cached", "--ignore-unmatch", "--", &rel],
            )
            .output();
            let target = Path::new(&abs);
            if target.exists() {
                if let Err(error) = fs::remove_file(target) {
                    failures.push(format!("{rel}: {error}"));
                }
            }
            continue;
        }
        if let Err(error) = git_run_ok(&root, &["checkout", "HEAD", "--", &rel]) {
            failures.push(format!("{rel}: {error}"));
        }
    }
    if failures.is_empty() {
        Ok(())
    } else {
        Err(failures.join("; ").into())
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdeGitCommit {
    pub hash: String,
    pub short_hash: String,
    pub author: String,
    pub date: String,
    pub subject: String,
}

/// 提交历史（`path` 给定时只看该文件的历史）
#[tauri::command]
pub async fn web_ide_git_log(
    root: String,
    limit: Option<u32>,
    path: Option<String>,
) -> CmdResult<Vec<IdeGitCommit>> {
    on_blocking(move || web_ide_git_log_sync(root, limit, path)).await
}

fn web_ide_git_log_sync(
    root: String,
    limit: Option<u32>,
    path: Option<String>,
) -> CmdResult<Vec<IdeGitCommit>> {
    let max = limit.unwrap_or(30).clamp(1, 200).to_string();
    let rel = match path {
        Some(value) if !value.trim().is_empty() => Some(rel_in_root(&root, value.trim())?),
        _ => None,
    };
    let mut args: Vec<&str> = vec![
        "log",
        "-n",
        &max,
        "--pretty=format:%H%x1f%h%x1f%an%x1f%ar%x1f%s%x1e",
    ];
    if let Some(rel) = &rel {
        args.push("--");
        args.push(rel);
    }
    let Ok(output) = git_command(&root, &args).output() else {
        return Ok(Vec::new());
    };
    if !output.status.success() {
        return Ok(Vec::new());
    }
    let raw = String::from_utf8_lossy(&output.stdout).to_string();
    let commits = raw
        .split('\u{1e}')
        .filter_map(|record| {
            let record = record.trim();
            if record.is_empty() {
                return None;
            }
            let fields: Vec<&str> = record.split('\u{1f}').collect();
            if fields.len() < 5 {
                return None;
            }
            Some(IdeGitCommit {
                hash: fields[0].to_string(),
                short_hash: fields[1].to_string(),
                author: fields[2].to_string(),
                date: fields[3].to_string(),
                subject: fields[4].to_string(),
            })
        })
        .collect();
    Ok(commits)
}

/// 提交图谱节点：包含父提交与分支装饰，前端按拓扑顺序绘制分支合并线
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdeGitGraphCommit {
    pub hash: String,
    pub short_hash: String,
    pub parents: Vec<String>,
    pub author: String,
    pub date: String,
    pub subject: String,
    pub refs: Vec<String>,
}

/// 全部分支的提交图谱（拓扑顺序，带父提交与分支/标签装饰）
#[tauri::command]
pub async fn web_ide_git_graph(
    root: String,
    limit: Option<u32>,
) -> CmdResult<Vec<IdeGitGraphCommit>> {
    on_blocking(move || web_ide_git_graph_sync(root, limit)).await
}

fn web_ide_git_graph_sync(root: String, limit: Option<u32>) -> CmdResult<Vec<IdeGitGraphCommit>> {
    let max = limit.unwrap_or(80).clamp(1, 300).to_string();
    let args = [
        "log",
        "--all",
        "--topo-order",
        "-n",
        &max,
        "--pretty=format:%H%x1f%h%x1f%P%x1f%an%x1f%ar%x1f%s%x1f%D%x1e",
    ];
    let Ok(output) = git_command(&root, &args).output() else {
        return Ok(Vec::new());
    };
    if !output.status.success() {
        return Ok(Vec::new());
    }
    let raw = String::from_utf8_lossy(&output.stdout).to_string();
    let commits = raw
        .split('\u{1e}')
        .filter_map(|record| {
            let record = record.trim();
            if record.is_empty() {
                return None;
            }
            let fields: Vec<&str> = record.split('\u{1f}').collect();
            if fields.len() < 7 {
                return None;
            }
            let parents = fields[2]
                .split_whitespace()
                .map(|value| value.to_string())
                .collect();
            let refs = fields[6]
                .split(',')
                .map(|value| value.trim())
                .filter(|value| !value.is_empty())
                .map(|value| {
                    value
                        .trim_start_matches("HEAD -> ")
                        .trim_start_matches("tag: ")
                        .to_string()
                })
                .collect();
            Some(IdeGitGraphCommit {
                hash: fields[0].to_string(),
                short_hash: fields[1].to_string(),
                parents,
                author: fields[3].to_string(),
                date: fields[4].to_string(),
                subject: fields[5].to_string(),
                refs,
            })
        })
        .collect();
    Ok(commits)
}

/// 将补丁（区块级 diff）应用到仓库：cached=true 只改暂存区，reverse=true 反向应用（放弃修改）
#[tauri::command]
pub async fn web_ide_git_apply_patch(
    root: String,
    patch: String,
    cached: Option<bool>,
    reverse: Option<bool>,
) -> CmdResult<()> {
    on_blocking(move || web_ide_git_apply_patch_sync(root, patch, cached, reverse)).await
}

fn web_ide_git_apply_patch_sync(
    root: String,
    patch: String,
    cached: Option<bool>,
    reverse: Option<bool>,
) -> CmdResult<()> {
    if patch.trim().is_empty() {
        return Err("empty patch".into());
    }
    let mut args: Vec<&str> = vec!["apply", "--whitespace=nowarn"];
    if cached.unwrap_or(false) {
        args.push("--cached");
    }
    if reverse.unwrap_or(false) {
        args.push("-R");
    }
    args.push("-");
    let mut child = git_command(&root, &args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .stringify_err()?;
    if let Some(mut stdin) = child.stdin.take() {
        stdin.write_all(patch.as_bytes()).stringify_err()?;
    }
    let output = child.wait_with_output().stringify_err()?;
    if !output.status.success() {
        let message = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if message.is_empty() {
            "git apply failed".into()
        } else {
            message
        });
    }
    Ok(())
}

/// 正在运行的脚本任务：key = root + NUL + script，value = 进程 pid
static RUNNING_SCRIPTS: LazyLock<Mutex<HashMap<String, u32>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdeScriptRunResult {
    pub code: i32,
    pub duration_ms: u64,
    pub output: String,
}

fn ide_package_manager(root: &Path) -> String {
    if root.join("pnpm-lock.yaml").exists() {
        "pnpm".into()
    } else if root.join("yarn.lock").exists() {
        "yarn".into()
    } else if root.join("bun.lockb").exists() || root.join("bun.lock").exists() {
        "bun".into()
    } else {
        "npm".into()
    }
}

/// 任务面板运行 package.json 脚本：阻塞等待退出并返回退出码 / 耗时 / 输出
#[tauri::command]
pub async fn web_ide_script_run(root: String, name: String) -> CmdResult<IdeScriptRunResult> {
    let trimmed = name.trim();
    if trimmed.is_empty()
        || trimmed.starts_with('-')
        || !trimmed
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, ':' | '_' | '-' | '.' | '/'))
    {
        return Err("invalid script name".into());
    }
    let manager = ide_package_manager(Path::new(&root));
    let key = format!("{root}\0{trimmed}");
    let started = SystemTime::now();
    #[cfg(target_os = "windows")]
    let mut command = {
        let mut cmd = Command::new("cmd");
        cmd.args(["/C", &format!("{manager} run {trimmed}")]);
        cmd
    };
    #[cfg(not(target_os = "windows"))]
    let mut command = {
        let mut cmd = Command::new("sh");
        cmd.args(["-c", &format!("{manager} run {trimmed}")]);
        cmd
    };
    let child = command
        .current_dir(&root)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .stringify_err()?;
    if let Ok(mut map) = RUNNING_SCRIPTS.lock() {
        map.insert(key.clone(), child.id());
    }
    let output = child.wait_with_output().stringify_err()?;
    if let Ok(mut map) = RUNNING_SCRIPTS.lock() {
        map.remove(&key);
    }
    let duration_ms = started
        .elapsed()
        .ok()
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0);
    let mut text = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();
    if !stderr.trim().is_empty() {
        if !text.is_empty() && !text.ends_with('\n') {
            text.push('\n');
        }
        text.push_str(&stderr);
    }
    let text: String = text.chars().take(64_000).collect();
    Ok(IdeScriptRunResult {
        code: output.status.code().unwrap_or(-1),
        duration_ms,
        output: text,
    })
}

/// 结束任务面板里正在运行的脚本
#[tauri::command]
pub async fn web_ide_script_stop(root: String, name: String) -> CmdResult<()> {
    on_blocking(move || web_ide_script_stop_sync(root, name)).await
}

fn web_ide_script_stop_sync(root: String, name: String) -> CmdResult<()> {
    let key = format!("{root}\0{}", name.trim());
    let pid = RUNNING_SCRIPTS
        .lock()
        .ok()
        .and_then(|map| map.get(&key).copied());
    let Some(pid) = pid else {
        return Ok(());
    };
    #[cfg(target_os = "windows")]
    {
        let _ = Command::new("taskkill")
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .status();
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = Command::new("kill").args(["-9", &pid.to_string()]).status();
    }
    Ok(())
}

/// 结束监听指定端口的进程（端口面板一键释放）
#[tauri::command]
pub async fn web_ide_kill_port(port: u16) -> CmdResult<String> {
    on_blocking(move || web_ide_kill_port_sync(port)).await
}

fn web_ide_kill_port_sync(port: u16) -> CmdResult<String> {
    if port < 1024 {
        return Err("refusing to kill privileged port".into());
    }
    let port_text = port.to_string();
    #[cfg(target_os = "windows")]
    {
        let output = Command::new("netstat")
            .args(["-ano", "-p", "tcp"])
            .output()
            .stringify_err()?;
        let raw = String::from_utf8_lossy(&output.stdout).to_string();
        let suffix = format!(":{}", port);
        let mut pids: Vec<String> = Vec::new();
        for line in raw.lines() {
            let cols: Vec<&str> = line.split_whitespace().collect();
            if cols.len() < 5 {
                continue;
            }
            if cols[1].ends_with(&suffix) && cols[3].eq_ignore_ascii_case("LISTENING") {
                pids.push(cols[4].to_string());
            }
        }
        pids.sort();
        pids.dedup();
        if pids.is_empty() {
            return Err(format!("no process listening on port {port}"));
        }
        for pid in &pids {
            let _ = Command::new("taskkill")
                .args(["/PID", pid, "/T", "/F"])
                .status();
        }
        return Ok(format!("killed pid {}", pids.join(",")));
    }
    #[cfg(not(target_os = "windows"))]
    {
        let output = Command::new("lsof")
            .args(["-ti", &format!("tcp:{}", port_text), "-sTCP:LISTEN"])
            .output()
            .stringify_err()?;
        let raw = String::from_utf8_lossy(&output.stdout).to_string();
        let pids: Vec<String> = raw
            .split_whitespace()
            .filter(|value| value.chars().all(|ch| ch.is_ascii_digit()))
            .map(|value| value.to_string())
            .collect();
        if pids.is_empty() {
            return Err(format!("no process listening on port {port}"));
        }
        for pid in &pids {
            let _ = Command::new("kill").args(["-9", pid]).status();
        }
        Ok(format!("killed pid {}", pids.join(",")))
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdeGitBlameLine {
    pub line: u32,
    pub hash: String,
    pub short_hash: String,
    pub author: String,
    pub author_time: i64,
    pub summary: String,
    pub uncommitted: bool,
}

/// 按行读取 git blame（工作区文件当前状态）。未跟踪 / 无提交返回空列表，不当作错误。
#[tauri::command]
pub async fn web_ide_git_blame(root: String, path: String) -> CmdResult<Vec<IdeGitBlameLine>> {
    on_blocking(move || web_ide_git_blame_sync(root, path)).await
}

fn web_ide_git_blame_sync(root: String, path: String) -> CmdResult<Vec<IdeGitBlameLine>> {
    let rel = rel_in_root(&root, &path)?;
    let output = git_command(&root, &["blame", "--line-porcelain", "--", &rel])
        .output()
        .stringify_err()?;
    if !output.status.success() {
        return Ok(Vec::new());
    }
    let raw = String::from_utf8_lossy(&output.stdout).to_string();
    let mut lines = Vec::new();
    let mut pending: Option<(String, u32)> = None;
    let mut author = String::new();
    let mut author_time = 0i64;
    let mut summary = String::new();
    for raw_line in raw.lines() {
        if let Some((hash, line_no)) = pending.as_ref() {
            // 块内：元数据若干行，最后以 `\t` 开头的原始行结束
            if raw_line.strip_prefix('\t').is_some() {
                let uncommitted = hash.chars().all(|ch| ch == '0');
                let short_hash: String = hash.chars().take(7).collect();
                lines.push(IdeGitBlameLine {
                    line: *line_no,
                    hash: hash.clone(),
                    short_hash,
                    author: if uncommitted {
                        String::new()
                    } else {
                        std::mem::take(&mut author)
                    },
                    author_time: if uncommitted { 0 } else { author_time },
                    summary: if uncommitted {
                        String::new()
                    } else {
                        std::mem::take(&mut summary)
                    },
                    uncommitted,
                });
                author_time = 0;
                pending = None;
                continue;
            }
            if let Some(rest) = raw_line.strip_prefix("author ") {
                author = rest.trim().to_string();
            } else if let Some(rest) = raw_line.strip_prefix("author-time ") {
                author_time = rest.trim().parse::<i64>().unwrap_or(0);
            } else if let Some(rest) = raw_line.strip_prefix("summary ") {
                summary = rest.trim().to_string();
            }
            continue;
        }
        // header: `<sha> <orig-line> <final-line> [<num-lines>]`
        let mut parts = raw_line.split_whitespace();
        let Some(hash_raw) = parts.next() else {
            continue;
        };
        if hash_raw.len() < 7
            || !hash_raw
                .chars()
                .all(|ch| ch.is_ascii_hexdigit() || ch == '^')
        {
            continue;
        }
        let _orig = parts.next();
        let Some(final_line) = parts.next() else {
            continue;
        };
        let Ok(line_no) = final_line.parse::<u32>() else {
            continue;
        };
        let hash = hash_raw.trim_start_matches('^').to_string();
        if hash.len() < 7 {
            continue;
        }
        author.clear();
        author_time = 0;
        summary.clear();
        pending = Some((hash, line_no));
    }
    Ok(lines)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdeGitBranches {
    pub current: String,
    pub branches: Vec<String>,
}

#[tauri::command]
pub async fn web_ide_git_branches(root: String) -> CmdResult<IdeGitBranches> {
    on_blocking(move || web_ide_git_branches_sync(root)).await
}

fn web_ide_git_branches_sync(root: String) -> CmdResult<IdeGitBranches> {
    let current = git_command(&root, &["rev-parse", "--abbrev-ref", "HEAD"])
        .output()
        .ok()
        .filter(|out| out.status.success())
        .map(|out| git_stdout_trim(&out))
        .unwrap_or_default();
    let branches = git_command(&root, &["branch", "--format=%(refname:short)"])
        .output()
        .ok()
        .filter(|out| out.status.success())
        .map(|out| {
            String::from_utf8_lossy(&out.stdout)
                .lines()
                .map(|line| line.trim().to_string())
                .filter(|line| !line.is_empty())
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    Ok(IdeGitBranches { current, branches })
}

fn validate_branch_name(name: &str) -> Result<String, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("branch name is empty".into());
    }
    if name.starts_with('-')
        || name.chars().any(char::is_whitespace)
        || name.contains("..")
        || name.contains('~')
        || name.contains('^')
        || name.contains(':')
    {
        return Err("invalid branch name".into());
    }
    Ok(name.to_string())
}

#[tauri::command]
pub async fn web_ide_git_checkout(root: String, branch: String) -> CmdResult<()> {
    on_blocking(move || web_ide_git_checkout_sync(root, branch)).await
}

fn web_ide_git_checkout_sync(root: String, branch: String) -> CmdResult<()> {
    let branch = validate_branch_name(&branch)?;
    git_run_ok(&root, &["checkout", &branch]).map(|_| ())
}

#[tauri::command]
pub async fn web_ide_git_branch_create(
    root: String,
    name: String,
    checkout: Option<bool>,
) -> CmdResult<()> {
    on_blocking(move || web_ide_git_branch_create_sync(root, name, checkout)).await
}

fn web_ide_git_branch_create_sync(
    root: String,
    name: String,
    checkout: Option<bool>,
) -> CmdResult<()> {
    let name = validate_branch_name(&name)?;
    if checkout.unwrap_or(true) {
        git_run_ok(&root, &["checkout", "-b", &name]).map(|_| ())
    } else {
        git_run_ok(&root, &["branch", &name]).map(|_| ())
    }
}

#[tauri::command]
pub async fn web_ide_git_push(root: String) -> CmdResult<String> {
    on_blocking(move || web_ide_git_push_sync(root)).await
}

fn web_ide_git_push_sync(root: String) -> CmdResult<String> {
    git_network(&root, &["push"])
}

#[tauri::command]
pub async fn web_ide_git_pull(root: String) -> CmdResult<String> {
    on_blocking(move || web_ide_git_pull_sync(root)).await
}

fn web_ide_git_pull_sync(root: String) -> CmdResult<String> {
    git_network(&root, &["pull", "--no-edit"])
}

/// 与远端改动撞车的本地文件
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdeGitConflictFile {
    /// 绝对路径
    pub path: String,
    /// 相对仓库根目录（`/` 分隔）
    pub rel: String,
    /// 本地状态字母（M / A / D / U / R / C）
    pub status: String,
}

/// 提交前的远端冲突检查结果
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdeGitConflictCheck {
    pub available: bool,
    pub branch: String,
    /// 跟踪的远端分支（origin/master 等）；没配 upstream 时为 None
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub local_changed: u32,
    pub remote_changed: u32,
    /// 远端新提交也改到、且本地有改动的文件（提交 / 推送时可能冲突）
    pub conflicts: Vec<IdeGitConflictFile>,
    /// 这次是否成功连上远端拉取了最新状态
    pub fetched: bool,
    /// fetch 或计算失败的原因（离线时仍有上次 fetch 的比对结果）
    pub error: Option<String>,
}

fn git_first_line(text: &str) -> String {
    text.lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or("git error")
        .chars()
        .take(240)
        .collect()
}

/// 提交前检查远端更新：先 fetch，再比对「本地改动文件」与「远端新提交涉及的文件」，
/// 两者的交集就是可能冲突的文件；顺带给出领先 / 落后提交数
#[tauri::command]
pub async fn web_ide_git_check_conflicts(root: String) -> CmdResult<IdeGitConflictCheck> {
    on_blocking(move || web_ide_git_check_conflicts_sync(root)).await
}

fn web_ide_git_check_conflicts_sync(root: String) -> CmdResult<IdeGitConflictCheck> {
    let blank = |branch: String| IdeGitConflictCheck {
        available: true,
        branch,
        upstream: None,
        ahead: 0,
        behind: 0,
        local_changed: 0,
        remote_changed: 0,
        conflicts: Vec::new(),
        fetched: false,
        error: None,
    };
    let Ok(status_out) = git_command(&root, &["status", "--porcelain=v1", "-z", "-uall"]).output()
    else {
        return Ok(IdeGitConflictCheck {
            available: false,
            ..blank(String::new())
        });
    };
    if !status_out.status.success() {
        return Ok(IdeGitConflictCheck {
            available: false,
            ..blank(String::new())
        });
    }
    let branch = git_command(&root, &["rev-parse", "--abbrev-ref", "HEAD"])
        .output()
        .ok()
        .filter(|out| out.status.success())
        .map(|out| git_stdout_trim(&out))
        .unwrap_or_default();

    // 本地改动（含未跟踪文件）：相对路径 -> 状态字母
    let mut locals: Vec<(String, String)> = Vec::new();
    let raw = String::from_utf8_lossy(&status_out.stdout).to_string();
    let mut records = raw.split('\0');
    while let Some(record) = records.next() {
        let bytes = record.as_bytes();
        if bytes.len() < 4 {
            continue;
        }
        let x = bytes[0] as char;
        let y = bytes[1] as char;
        let Some(letter) = git_status_letter(x, y) else {
            continue;
        };
        locals.push((record[3..].to_string(), letter.to_string()));
        if x == 'R' || y == 'R' || x == 'C' || y == 'C' {
            records.next();
        }
    }

    let upstream = git_command(
        &root,
        &["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"],
    )
    .output()
    .ok()
    .filter(|out| out.status.success())
    .map(|out| git_stdout_trim(&out))
    .filter(|text| !text.is_empty());

    let Some(upstream_ref) = upstream else {
        let mut result = blank(branch);
        result.local_changed = locals.len() as u32;
        return Ok(result);
    };

    let mut fetched = false;
    let mut error: Option<String> = None;
    match git_network(&root, &["fetch", "--prune"]) {
        Ok(_) => fetched = true,
        Err(message) => error = Some(git_first_line(&message)),
    }

    let merge_base = match git_run_ok(&root, &["merge-base", "HEAD", &upstream_ref]) {
        Ok(text) => text,
        Err(message) => {
            let mut result = blank(branch);
            result.upstream = Some(upstream_ref);
            result.local_changed = locals.len() as u32;
            result.fetched = fetched;
            result.error = Some(error.unwrap_or_else(|| git_first_line(&message)));
            return Ok(result);
        }
    };

    let (mut ahead, mut behind) = (0u32, 0u32);
    if let Ok(counts) = git_run_ok(
        &root,
        &[
            "rev-list",
            "--left-right",
            "--count",
            &format!("HEAD...{upstream_ref}"),
        ],
    ) {
        let mut parts = counts.split_whitespace();
        ahead = parts.next().and_then(|v| v.parse().ok()).unwrap_or(0);
        behind = parts.next().and_then(|v| v.parse().ok()).unwrap_or(0);
    }

    let remote_files: Vec<String> = git_run_ok(
        &root,
        &[
            "diff",
            "--name-only",
            &format!("{merge_base}..{upstream_ref}"),
        ],
    )
    .map(|text| {
        text.lines()
            .map(|line| line.trim().replace('\\', "/"))
            .filter(|line| !line.is_empty())
            .collect()
    })
    .unwrap_or_default();

    let conflicts: Vec<IdeGitConflictFile> = locals
        .iter()
        .filter(|(rel, _)| remote_files.iter().any(|remote| remote == rel))
        .map(|(rel, status)| IdeGitConflictFile {
            path: join_root_path(&root, rel),
            rel: rel.clone(),
            status: status.clone(),
        })
        .collect();

    Ok(IdeGitConflictCheck {
        available: true,
        branch,
        upstream: Some(upstream_ref),
        ahead,
        behind,
        local_changed: locals.len() as u32,
        remote_changed: remote_files.len() as u32,
        conflicts,
        fetched,
        error,
    })
}

/// 语言服务器经 Channel 回传的事件：解析好的一整条 JSON-RPC 消息 / 进程退出码
#[derive(Clone, Serialize)]
#[serde(tag = "type", content = "data")]
pub enum LspEvent {
    Message(String),
    Exit(i32),
}

struct LspSession {
    child: Child,
    stdin: Arc<Mutex<ChildStdin>>,
    /// 发起该会话的窗口 label：窗口关闭/重载时按窗口清理，避免 tsserver 变孤儿
    window: String,
}

static LSP_SESSIONS: LazyLock<Mutex<HashMap<String, LspSession>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

/// 预加载给 typescript-language-server 进程的补丁：强制它 fork/spawn 的子进程带 `windowsHide: true`。
/// cli 本身由 CREATE_NO_WINDOW 启动，但它内部 fork tsserver 时没传 windowsHide，
/// Windows 下每个 tsserver 会弹一个独立控制台窗口，任务管理器里就是一堆「控制台窗口主进程」。
const LSP_HIDE_CONSOLE_JS: &str = r#"const cp = require('child_process');
function hide(args) {
  const last = args[args.length - 1];
  if (last && typeof last === 'object' && !Array.isArray(last)) {
    args[args.length - 1] = Object.assign({}, last, { windowsHide: true });
  } else {
    args.push({ windowsHide: true });
  }
  return args;
}
for (const name of ['fork', 'spawn']) {
  const original = cp[name];
  if (typeof original !== 'function') continue;
  cp[name] = function (...args) {
    return original.apply(this, hide(args));
  };
}
"#;

/// 把上面的补丁写到应用数据目录，返回 `NODE_OPTIONS` 需要的值（内容没变时不重复写盘）
fn lsp_node_options() -> Option<String> {
    let path = nvmd_dirs::nvmd_home_dir()
        .ok()?
        .join("lsp-hide-console.cjs");
    let unchanged = fs::read(&path)
        .map(|current| current == LSP_HIDE_CONSOLE_JS.as_bytes())
        .unwrap_or(false);
    if !unchanged {
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if fs::write(&path, LSP_HIDE_CONSOLE_JS).is_err() {
            return None;
        }
    }
    let raw = path.to_string_lossy();
    let quoted = if raw.contains(' ') {
        format!("\"{raw}\"")
    } else {
        raw.to_string()
    };
    let mut value = std::env::var("NODE_OPTIONS").unwrap_or_default();
    if !value.trim().is_empty() {
        value.push(' ');
    }
    value.push_str("--require ");
    value.push_str(&quoted);
    Some(value)
}

/// 仓库里随应用一起安装的语言服务：typescript-language-server 入口 + 经典 tsserver（TS7 原生包不带 lib/tsserver.js）
fn find_lsp_install() -> Option<(PathBuf, PathBuf)> {
    let mut roots: Vec<PathBuf> = vec![PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..")];
    if let Ok(resource) = nvmd_dirs::app_resources_dir() {
        roots.push(resource);
    }
    for root in roots {
        let cli = root
            .join("node_modules")
            .join("typescript-language-server")
            .join("lib")
            .join("cli.mjs");
        if cli.is_file() {
            let tsserver = root
                .join("node_modules")
                .join("ts-lsp")
                .join("lib")
                .join("tsserver.js");
            return Some((cli, tsserver));
        }
    }
    None
}

fn resolve_in_path(name: &str, path: &OsStr) -> Option<PathBuf> {
    std::env::split_paths(path)
        .map(|dir| dir.join(name))
        .find(|candidate| candidate.is_file())
}

/// 连同子进程（cli fork 出来的 tsserver）一起结束：Windows 上只 kill 父进程会留下孤儿 tsserver 继续吃 CPU
fn kill_lsp_process(child: &mut Child) {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        let pid = child.id().to_string();
        let _ = Command::new("taskkill")
            .args(["/F", "/T", "/PID", &pid])
            .creation_flags(0x0800_0000)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
    let _ = child.kill();
    let _ = child.wait();
}

fn stop_lsp_session(id: &str) {
    let Some(mut session) = LSP_SESSIONS.lock().unwrap().remove(id) else {
        return;
    };
    kill_lsp_process(&mut session.child);
}

/// 停止某个窗口名下的全部语言服务会话（窗口关闭、页面重载时调用）
pub fn web_ide_lsp_stop_for_window(label: &str) {
    let ids: Vec<String> = LSP_SESSIONS
        .lock()
        .unwrap()
        .iter()
        .filter(|(_, session)| session.window == label)
        .map(|(id, _)| id.clone())
        .collect();
    for id in ids {
        stop_lsp_session(&id);
    }
}

/// 拉起 `typescript-language-server --stdio`，按 `Content-Length` 解析 stdout 帧并经 Channel 回传；
/// 返回 tsserver 路径供前端写进 initializationOptions（找不到时为空串）
#[tauri::command]
pub async fn web_ide_lsp_start(
    window: tauri::WebviewWindow,
    id: String,
    root: String,
    on_message: Channel<LspEvent>,
) -> CmdResult<String> {
    let dir = PathBuf::from(&root);
    if !dir.is_dir() {
        return Err(format!("project folder no longer exists: {root}"));
    }
    let (cli, tsserver) = find_lsp_install()
        .ok_or_else(|| "typescript-language-server is not installed".to_string())?;
    let window_label = window.label().to_string();
    // 同一个窗口重复 start（页面刷新 / 重新打开项目）时先回收旧会话，避免语言服务越积越多
    stop_lsp_session(&id);
    web_ide_lsp_stop_for_window(&window_label);

    let path_env = crate::cmd::pty::search_path(&root).await;
    let node_name = if cfg!(target_os = "windows") {
        "node.exe"
    } else {
        "node"
    };
    let node = path_env
        .as_deref()
        .and_then(|path| resolve_in_path(node_name, path))
        .unwrap_or_else(|| PathBuf::from(node_name));

    let mut command = Command::new(node);
    command
        .arg(&cli)
        .arg("--stdio")
        .current_dir(&dir)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if let Some(path) = path_env {
        command.env("PATH", path);
    }
    // 让 cli 内部 fork 出来的 tsserver 也隐藏控制台窗口（Windows）
    if let Some(node_options) = lsp_node_options() {
        command.env("NODE_OPTIONS", node_options);
    }
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    let mut child = command
        .spawn()
        .map_err(|err| format!("failed to spawn typescript-language-server: {err}"))?;
    let stdin =
        Arc::new(Mutex::new(child.stdin.take().ok_or_else(|| {
            "language server stdin unavailable".to_string()
        })?));
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "language server stdout unavailable".to_string())?;
    let stderr = child.stderr.take();

    LSP_SESSIONS.lock().unwrap().insert(
        id.clone(),
        LspSession {
            child,
            stdin,
            window: window_label,
        },
    );

    let session_id = id.clone();
    std::thread::spawn(move || {
        let mut reader = BufReader::new(stdout);
        loop {
            // 响应头：若干 `Key: Value\r\n`，空行结束
            let mut length: Option<usize> = None;
            let mut eof = false;
            loop {
                let mut line = String::new();
                match reader.read_line(&mut line) {
                    Ok(0) | Err(_) => {
                        eof = true;
                        break;
                    }
                    Ok(_) => {
                        let trimmed = line.trim_end_matches(['\r', '\n']);
                        if trimmed.is_empty() {
                            break;
                        }
                        if let Some((key, value)) = trimmed.split_once(':') {
                            if key.trim().eq_ignore_ascii_case("content-length") {
                                length = value.trim().parse::<usize>().ok();
                            }
                        }
                    }
                }
            }
            if eof {
                break;
            }
            let Some(length) = length else {
                continue;
            };
            let mut payload = vec![0u8; length];
            if reader.read_exact(&mut payload).is_err() {
                break;
            }
            let message = String::from_utf8_lossy(&payload).to_string();
            if on_message.send(LspEvent::Message(message)).is_err() {
                break;
            }
        }

        // stdout 关闭：回收进程并通知前端
        let session = LSP_SESSIONS.lock().unwrap().remove(&session_id);
        let code = match session {
            Some(mut session) => {
                let _ = session.child.kill();
                session
                    .child
                    .wait()
                    .ok()
                    .and_then(|status| status.code())
                    .unwrap_or(0)
            }
            None => 0,
        };
        let _ = on_message.send(LspEvent::Exit(code));
    });

    if let Some(stderr) = stderr {
        let session_id = id.clone();
        std::thread::spawn(move || {
            let reader = BufReader::new(stderr);
            for line in reader.lines().map_while(Result::ok) {
                let text = line.trim();
                if !text.is_empty() {
                    log::warn!("[lsp:{session_id}] {text}");
                }
            }
        });
    }

    Ok(if tsserver.is_file() {
        tsserver.to_string_lossy().to_string()
    } else {
        String::new()
    })
}

/// 往语言服务器 stdin 写一条 LSP 帧（`Content-Length` 头 + UTF-8 JSON）
#[tauri::command]
pub async fn web_ide_lsp_send(id: String, message: String) -> CmdResult<()> {
    let stdin = {
        let sessions = LSP_SESSIONS.lock().unwrap();
        sessions
            .get(&id)
            .map(|session| Arc::clone(&session.stdin))
            .ok_or_else(|| "language server is not running".to_string())?
    };
    let payload = message.into_bytes();
    tauri::async_runtime::spawn_blocking(move || -> CmdResult<()> {
        let mut stdin = stdin.lock().map_err(|err| err.to_string())?;
        stdin
            .write_all(format!("Content-Length: {}\r\n\r\n", payload.len()).as_bytes())
            .map_err(|err| err.to_string())?;
        stdin.write_all(&payload).map_err(|err| err.to_string())?;
        stdin.flush().map_err(|err| err.to_string())
    })
    .await
    .map_err(|err| err.to_string())?
}

/// 停止语言服务器并回收会话
#[tauri::command]
pub async fn web_ide_lsp_stop(id: String) -> CmdResult<()> {
    tauri::async_runtime::spawn_blocking(move || stop_lsp_session(&id))
        .await
        .map_err(|err| err.to_string())
}

/// 页面刷新/关闭时兜底终止所有语言服务会话
#[tauri::command]
pub fn web_ide_lsp_stop_all() {
    let sessions: Vec<LspSession> = LSP_SESSIONS
        .lock()
        .unwrap()
        .drain()
        .map(|(_, session)| session)
        .collect();
    for mut session in sessions {
        kill_lsp_process(&mut session.child);
    }
}

/// 在系统文件管理器中显示（macOS 访达里选中、Windows 资源管理器选中）
#[tauri::command]
pub async fn web_ide_reveal(path: String) -> CmdResult<()> {
    on_blocking(move || web_ide_reveal_sync(path)).await
}

fn web_ide_reveal_sync(path: String) -> CmdResult<()> {
    let target = Path::new(&path);
    if target.symlink_metadata().is_err() {
        return Err("path does not exist".into());
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .args(["-R", &path])
            .spawn()
            .stringify_err()?;
    }
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer")
            .arg(format!("/select,{path}"))
            .spawn()
            .stringify_err()?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let dir = if target.is_dir() {
            target.to_path_buf()
        } else {
            target
                .parent()
                .map(|value| value.to_path_buf())
                .unwrap_or_else(|| PathBuf::from("."))
        };
        Command::new("xdg-open").arg(dir).spawn().stringify_err()?;
    }
    Ok(())
}

/// 在系统终端里打开某个目录
#[tauri::command]
pub async fn web_ide_open_terminal(dir: String) -> CmdResult<()> {
    on_blocking(move || web_ide_open_terminal_sync(dir)).await
}

fn web_ide_open_terminal_sync(dir: String) -> CmdResult<()> {
    crate::core::project::open_terminal(dir, None).stringify_err()
}

// ---- 第三方依赖类型声明：给 TS worker 做 import 补全用 ----

/// 单个包最多读取的类型文件数 / 总字节数：防止超大类型把 worker 拖垮
const MAX_TYPE_FILES: usize = 1500;
const MAX_TYPE_BYTES: usize = 4500 * 1024;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdePackage {
    pub name: String,
    pub dir: String,
    /// package.json 里的 types / typings 字段（相对包目录），没有就是 None
    pub types: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdeTypeFile {
    /// 相对包目录的路径（统一用 `/` 分隔）
    pub path: String,
    pub content: String,
}

/// 列出项目 package.json 里 dependencies 声明的包（devDependencies 不读，太大且用不上）
#[tauri::command]
pub async fn web_ide_packages(root: String) -> CmdResult<Vec<IdePackage>> {
    on_blocking(move || web_ide_packages_sync(root)).await
}

fn web_ide_packages_sync(root: String) -> CmdResult<Vec<IdePackage>> {
    let root_path = Path::new(&root);
    let manifest = root_path.join("package.json");
    let Ok(text) = fs::read_to_string(&manifest) else {
        return Ok(Vec::new());
    };
    let Ok(json) = serde_json::from_str::<serde_json::Value>(&text) else {
        return Ok(Vec::new());
    };
    let Some(deps) = json.get("dependencies").and_then(|value| value.as_object()) else {
        return Ok(Vec::new());
    };
    let mut names: Vec<&String> = deps.keys().collect();
    names.sort();
    let mut packages = Vec::new();
    for name in names {
        // 可见包名带 scope（@scope/name），join 会按路径分隔符拆开
        let dir = root_path.join("node_modules").join(name);
        let package_json = dir.join("package.json");
        let Ok(pkg_text) = fs::read_to_string(&package_json) else {
            continue;
        };
        let Ok(pkg) = serde_json::from_str::<serde_json::Value>(&pkg_text) else {
            continue;
        };
        let types = pkg
            .get("types")
            .or_else(|| pkg.get("typings"))
            .and_then(|value| value.as_str())
            .map(|value| value.trim_start_matches("./").to_string());
        packages.push(IdePackage {
            name: name.clone(),
            dir: dir.to_string_lossy().to_string(),
            types,
        });
    }
    Ok(packages)
}

/// 从声明文件里抠出所有相对路径引用（`from './x'`、`import('./x')` 等）
fn relative_specifiers(text: &str) -> Vec<String> {
    let bytes = text.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < bytes.len() {
        let quote = bytes[i];
        if quote == b'"' || quote == b'\'' {
            let start = i + 1;
            let mut j = start;
            while j < bytes.len() && bytes[j] != quote && bytes[j] != b'\n' {
                j += 1;
            }
            if j < bytes.len() && bytes[j] == quote {
                let spec = &text[start..j];
                if spec.starts_with("./") || spec.starts_with("../") {
                    out.push(spec.to_string());
                }
            }
            i = j + 1;
        } else {
            i += 1;
        }
    }
    out
}

fn normalize_rel(path: &str) -> String {
    let mut parts: Vec<&str> = Vec::new();
    for part in path.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop();
            }
            other => parts.push(other),
        }
    }
    parts.join("/")
}

fn resolve_relative(current_rel: &str, spec: &str) -> Option<String> {
    let base = match current_rel.rfind('/') {
        Some(index) => &current_rel[..index],
        None => "",
    };
    let joined = normalize_rel(&format!("{base}/{spec}"));
    if joined.is_empty() {
        return None;
    }
    Some(joined)
}

/// 以入口声明文件为起点做闭包遍历：只收集真正被引用的 `.d.ts`，
/// 避免把同包里无用的副本（如 element-plus 的 lib/ 与 es/ 各一份）也塞进 worker。
#[tauri::command]
pub async fn web_ide_package_types(dir: String, types: String) -> CmdResult<Vec<IdeTypeFile>> {
    on_blocking(move || web_ide_package_types_sync(dir, types)).await
}

fn web_ide_package_types_sync(dir: String, types: String) -> CmdResult<Vec<IdeTypeFile>> {
    let root = Path::new(&dir);
    let mut files: Vec<IdeTypeFile> = Vec::new();
    let mut total = 0usize;
    if let Ok(pkg_text) = fs::read_to_string(root.join("package.json")) {
        total += pkg_text.len();
        files.push(IdeTypeFile {
            path: "package.json".to_string(),
            content: pkg_text,
        });
    }

    let types = types.trim().trim_start_matches("./").to_string();
    let entry = if !types.is_empty() {
        types
    } else if root.join("index.d.ts").is_file() {
        "index.d.ts".to_string()
    } else {
        return Ok(files);
    };

    let mut seen: Vec<String> = Vec::new();
    let mut queue: Vec<String> = vec![entry];
    while let Some(rel) = queue.pop() {
        if seen.iter().any(|item| item == &rel) {
            continue;
        }
        if seen.len() >= MAX_TYPE_FILES || total >= MAX_TYPE_BYTES {
            break;
        }
        let full = root.join(&rel);
        let Ok(meta) = fs::metadata(&full) else {
            continue;
        };
        if !meta.is_file() || meta.len() > 2 * 1024 * 1024 {
            continue;
        }
        let Ok(content) = fs::read_to_string(&full) else {
            continue;
        };
        if total + content.len() > MAX_TYPE_BYTES {
            continue;
        }
        seen.push(rel.clone());
        total += content.len();
        for spec in relative_specifiers(&content) {
            let Some(base) = resolve_relative(&rel, &spec) else {
                continue;
            };
            let mut candidates = vec![
                base.clone(),
                format!("{base}.d.ts"),
                format!("{base}.d.mts"),
                format!("{base}.d.cts"),
                format!("{base}/index.d.ts"),
            ];
            // 声明文件里按 ESM 习惯写成 `.js` / `.mjs` / `.cjs`，要映射回同名 `.d.ts`
            for (ext, repl) in [(".js", ".d.ts"), (".mjs", ".d.mts"), (".cjs", ".d.cts")] {
                if let Some(stem) = base.strip_suffix(ext) {
                    candidates.push(format!("{stem}{repl}"));
                    if repl != ".d.ts" {
                        candidates.push(format!("{stem}.d.ts"));
                    }
                }
            }
            for candidate in candidates {
                if root.join(&candidate).is_file() {
                    queue.push(candidate);
                    break;
                }
            }
        }
        files.push(IdeTypeFile { path: rel, content });
    }
    Ok(files)
}

/// 最多同时打开的独立开发窗口数，与前端 MAX_IDE_WINDOWS 保持一致
const IDE_WINDOW_LIMIT: usize = 2;

/// 从桌面端打开网页版 IDE 的独立无边框窗口。
/// 浏览器首页 / 预览页面里点「窗口开发」时经预览桥调用这条命令，复用同一套窗口配置；
/// 已存在同项目窗口则聚焦并还原，不重复创建；全局最多同时开 2 个。
#[tauri::command]
pub async fn open_web_ide_window(
    app: tauri::AppHandle,
    project: String,
    path: String,
    label: String,
) -> CmdResult<()> {
    use tauri::Manager;

    let trimmed = path.trim();
    if !trimmed.starts_with('/')
        || trimmed.starts_with("//")
        || trimmed.contains('\\')
        || trimmed.contains(':')
    {
        return Err("invalid ide path".into());
    }
    if !label.starts_with("web-ide-")
        || label.len() > 64
        || !label
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || ch == '-')
    {
        return Err("invalid window label".into());
    }
    if let Some(window) = app.get_webview_window(&label) {
        let _ = window.unminimize();
        let _ = window.set_focus();
        return Ok(());
    }
    let opened = app
        .webview_windows()
        .keys()
        .filter(|name| name.starts_with("web-ide-"))
        .count();
    if opened >= IDE_WINDOW_LIMIT {
        return Err("ide window limit".into());
    }
    let relative = trimmed.trim_start_matches('/');
    let window =
        tauri::WebviewWindowBuilder::new(&app, label, tauri::WebviewUrl::App(relative.into()))
            .title(project)
            .inner_size(1280.0, 840.0)
            .min_inner_size(900.0, 600.0)
            .center()
            .decorations(false)
            .build()
            .stringify_err()?;
    let _ = window.set_focus();
    Ok(())
}
