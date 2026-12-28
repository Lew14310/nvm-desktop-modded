//! 剪贴板历史。
//!
//! 后台每 700ms 轮询一次系统剪贴板（`arboard`），只记纯文本：
//! - 相同内容不重复记；再复制一次已有内容就把它挪到最前面并刷新时间；
//! - 按自然日限制 200 条，超出时从最旧的非星标条目开始挤掉；
//! - 星标条目参与当天额度，但永远不会被挤掉。
//!
//! 存盘是 `~/.nvmd/clipboard.json`，没有加密——它是本机历史，和 memo 同级。

use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use chrono::TimeZone;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

use super::{CmdResult, StringifyErr};
use crate::utils::dirs as nvmd_dirs;

/// 前端监听这个事件刷新列表（后台线程开着，页面不能靠轮询）
pub const CLIPBOARD_CHANGED_EVENT: &str = "nvmd-clipboard-changed";

/// 每个自然日的条数上限（星标也占额度）
const DAY_LIMIT: usize = 200;
/// 单条最大字节数：再大就不像「要粘贴的东西」了，存进来只会把文件撑大
const MAX_TEXT: usize = 200_000;
/// 轮询间隔：700ms 够快，又不至于把 CPU 拖起来
const POLL: Duration = Duration::from_millis(700);

/// 划词翻译模拟复制期间，在指定时刻前不把剪贴板变化记进历史。
/// 只影响历史记录，不影响正常剪贴板读写。
static SUPPRESS_UNTIL_MS: AtomicU64 = AtomicU64::new(0);

/// 供系统级划词翻译调用：模拟 Ctrl+C 前后短暂暂停剪贴板历史采集，
/// 避免把「临时复制出来的选中词」和「随后恢复的原内容」记成两条历史。
pub fn suppress_capture_for(duration: Duration) {
    let until = now_ms().saturating_add(duration.as_millis() as u64);
    SUPPRESS_UNTIL_MS.store(until, Ordering::Relaxed);
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ClipItem {
    pub id: String,
    pub text: String,
    /// 毫秒时间戳：同秒多次复制也要能排出先后
    pub at: u64,
    pub starred: bool,
}

#[derive(Serialize, Deserialize, Default)]
struct Store {
    /// 新 → 旧
    items: Vec<ClipItem>,
}

/// 文件读写与后台线程之间的互斥；历史文件不大（一天 200 条），全量读改写足够
static LOCK: Mutex<()> = Mutex::new(());
/// 从历史里「复制回剪贴板」时填进来，避免监控线程把它当成一次新的复制又记一遍
static SKIP: Mutex<Option<String>> = Mutex::new(None);

fn store_path() -> CmdResult<PathBuf> {
    nvmd_dirs::clipboard_path().stringify_err()
}

fn read_store() -> CmdResult<Store> {
    let path = store_path()?;
    if !path.exists() {
        return Ok(Store::default());
    }
    let raw = fs::read_to_string(&path).stringify_err()?;
    match serde_json::from_str(&raw) {
        Ok(store) => Ok(store),
        Err(_) => {
            // 文件坏了先留个副本再重来，别让下一次写入把历史彻底抹掉
            let _ = fs::rename(&path, path.with_extension("json.bad"));
            Ok(Store::default())
        }
    }
}

fn write_store(store: &Store) -> CmdResult<()> {
    let path = store_path()?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).stringify_err()?;
    }
    let raw = serde_json::to_string_pretty(store).stringify_err()?;
    fs::write(&path, raw).stringify_err()
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// 本地自然日（额度按这个算，不能用 UTC，否则跨时区对不上用户看到的日期）
fn day_key(at_ms: u64) -> String {
    let secs = (at_ms / 1000) as i64;
    chrono::Local
        .timestamp_opt(secs, 0)
        .single()
        .map(|d| d.format("%Y-%m-%d").to_string())
        .unwrap_or_default()
}

fn next_id(at_ms: u64) -> String {
    format!("{at_ms:x}")
}

/// 记一条。返回是否真的改了历史（用来决定要不要通知前端）
fn record(text: &str) -> bool {
    let Ok(_guard) = LOCK.lock() else {
        return false;
    };
    let Ok(mut store) = read_store() else {
        return false;
    };

    // 已经有同样内容：去掉旧的，按新时间插到最前面（等于「再复制一次就会置顶」）。
    // 旧条目要是星标，星标跟着一起搬过来——用户标过的东西不能因为再复制一次就丢。
    let mut starred = false;
    store.items.retain(|item| {
        if item.text == text {
            starred |= item.starred;
            false
        } else {
            true
        }
    });

    let at = now_ms();
    let day = day_key(at);
    let same_day = store
        .items
        .iter()
        .filter(|item| day_key(item.at) == day)
        .count();

    if same_day >= DAY_LIMIT {
        // 从最旧的开始找非星标；星标再老也留着。
        // 当天 200 条全是星标时挤不出位置：宁可临时超额度，也不动星标。
        if let Some(pos) = store
            .items
            .iter()
            .rposition(|item| day_key(item.at) == day && !item.starred)
        {
            store.items.remove(pos);
        }
    }

    store.items.insert(
        0,
        ClipItem {
            id: next_id(at),
            text: text.to_string(),
            at,
            starred,
        },
    );
    write_store(&store).is_ok()
}

/// 后台监控线程。启动时先把当前剪贴板内容当基线，别把「上次留下的」记成一次复制。
pub fn start_monitor(app: AppHandle) {
    std::thread::spawn(move || {
        let mut clipboard = match arboard::Clipboard::new() {
            Ok(clipboard) => clipboard,
            Err(_) => return,
        };
        let mut last = clipboard.get_text().unwrap_or_default();

        loop {
            std::thread::sleep(POLL);
            let Ok(text) = clipboard.get_text() else {
                continue;
            };
            if text == last {
                continue;
            }
            last = text.clone();

            // 划词翻译临时用了剪贴板：同步基线但不入历史
            if now_ms() < SUPPRESS_UNTIL_MS.load(Ordering::Relaxed) {
                continue;
            }

            // 从历史复制回剪贴板，不是用户的新复制。
            // 只要检测到一次剪贴板变化就消费掉标记：写入的内容若和当时剪贴板相同，
            // 监控线程看不到变化，残留的标记会把之后真正复制同一内容的操作也吞掉
            let skipped = SKIP.lock().ok().and_then(|mut skip| skip.take());
            if skipped.as_deref() == Some(text.as_str()) {
                continue;
            }

            if text.trim().is_empty() || text.len() > MAX_TEXT {
                continue;
            }
            if record(&text) {
                let _ = app.emit(CLIPBOARD_CHANGED_EVENT, ());
            }
        }
    });
}

#[tauri::command]
pub fn clipboard_list() -> CmdResult<Vec<ClipItem>> {
    let _guard = LOCK.lock().map_err(|e| e.to_string())?;
    Ok(read_store()?.items)
}

#[tauri::command]
pub fn clipboard_star(id: String, starred: bool) -> CmdResult<()> {
    let _guard = LOCK.lock().map_err(|e| e.to_string())?;
    let mut store = read_store()?;
    if let Some(item) = store.items.iter_mut().find(|item| item.id == id) {
        item.starred = starred;
    }
    write_store(&store)
}

#[tauri::command]
pub fn clipboard_delete(id: String) -> CmdResult<()> {
    let _guard = LOCK.lock().map_err(|e| e.to_string())?;
    let mut store = read_store()?;
    store.items.retain(|item| item.id != id);
    write_store(&store)
}

/// 清空某一天（星标保留，它们占着额度但用户明确要留）
#[tauri::command]
pub fn clipboard_clear_day(day: String) -> CmdResult<()> {
    let _guard = LOCK.lock().map_err(|e| e.to_string())?;
    let mut store = read_store()?;
    store
        .items
        .retain(|item| item.starred || day_key(item.at) != day);
    write_store(&store)
}

/// 写入剪贴板并让监控线程跳过这一次变化（不算用户的新复制）
fn write_clipboard(text: String) -> CmdResult<()> {
    let mut clipboard = arboard::Clipboard::new().map_err(|e| e.to_string())?;
    if let Ok(mut skip) = SKIP.lock() {
        *skip = Some(text.clone());
    }
    if let Err(err) = clipboard.set_text(text) {
        // 写入失败时清掉标记，别让下一次正常复制被误跳过
        if let Ok(mut skip) = SKIP.lock() {
            *skip = None;
        }
        return Err(err.to_string());
    }
    Ok(())
}

/// 从历史复制回系统剪贴板
#[tauri::command]
pub fn clipboard_copy(id: String) -> CmdResult<()> {
    let text = {
        let _guard = LOCK.lock().map_err(|e| e.to_string())?;
        read_store()?
            .items
            .into_iter()
            .find(|item| item.id == id)
            .map(|item| item.text)
    };
    let Some(text) = text else {
        return Err("条目不存在".to_string());
    };
    write_clipboard(text)
}

/// 写入派生文本（如格式化后的 JSON），同样不记入历史
#[tauri::command]
pub fn clipboard_copy_text(text: String) -> CmdResult<()> {
    if text.is_empty() {
        return Err("文本为空".to_string());
    }
    write_clipboard(text)
}
