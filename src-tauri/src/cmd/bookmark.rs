//! 收藏夹：本地保存的书签，外加从 Chrome / Edge 的 Bookmarks 文件导入。
//!
//! 存储就是一个 `~/.nvmd/bookmarks.json` 数组，条数通常在几百级别，
//! 整文件读写足够快，不需要引入数据库。

use std::{
    env, fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};

use super::{CmdResult, StringifyErr};
use crate::utils::dirs;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Bookmark {
    pub id: String,
    pub title: String,
    pub url: String,
    /// 图标：在线地址或本地上传后的 data URL；留空时前端按域名取 favicon
    #[serde(default)]
    pub icon: String,
    /// 图标形态：auto / online / color / upload，决定前端怎么画这个方块
    #[serde(default)]
    pub icon_type: String,
    /// 纯色图标的底色（#rrggbb）
    #[serde(default)]
    pub color: String,
    /// 纯色图标里显示的 1-2 个字符
    #[serde(default)]
    pub icon_text: String,
    /// 导入时保留的原文件夹名，仅用于分组展示
    #[serde(default)]
    pub folder: String,
    /// 是否固定在底部导航
    #[serde(default)]
    pub pinned: bool,
    /// 手动排序位置，越小越靠前；0 视为未排序，退回按创建时间
    #[serde(default)]
    pub sort: u64,
    /// unix 毫秒时间戳
    #[serde(default)]
    pub created: u64,
}

/// 一个浏览器 profile 里的书签文件
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChromeProfile {
    pub browser: String,
    pub profile: String,
    pub path: String,
    pub count: usize,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    pub added: usize,
    pub skipped: usize,
    pub items: Vec<Bookmark>,
}

fn bookmarks_path() -> CmdResult<PathBuf> {
    dirs::bookmarks_path().stringify_err()
}

fn read_all() -> CmdResult<Vec<Bookmark>> {
    let path = bookmarks_path()?;
    if !path.exists() {
        return Ok(Vec::new());
    }
    let raw = fs::read_to_string(&path).stringify_err()?;
    // 空文件或手改坏了不该让整个页面打不开
    let mut items = serde_json::from_str::<Vec<Bookmark>>(&raw).unwrap_or_default();
    // 旧数据没有 sort，用创建时间兜底，保证顺序稳定
    for item in &mut items {
        if item.sort == 0 {
            item.sort = item.created;
        }
    }
    Ok(items)
}

fn write_all(items: &[Bookmark]) -> CmdResult {
    let path = bookmarks_path()?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).stringify_err()?;
    }
    let raw = serde_json::to_string_pretty(items).stringify_err()?;
    fs::write(&path, raw).stringify_err()
}

fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// 去掉首尾空白并补全协议，只接受 http/https
fn normalize_url(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let with_scheme = if trimmed.contains("://") {
        trimmed.to_string()
    } else if trimmed.starts_with("//") {
        format!("https:{trimmed}")
    } else {
        format!("https://{trimmed}")
    };
    let lower = with_scheme.to_lowercase();
    if lower.starts_with("http://") || lower.starts_with("https://") {
        Some(with_scheme)
    } else {
        None
    }
}

fn sort_items(items: &mut [Bookmark]) {
    items.sort_by(|a, b| a.sort.cmp(&b.sort).then(b.created.cmp(&a.created)));
}

#[tauri::command]
pub fn bookmark_list() -> CmdResult<Vec<Bookmark>> {
    spawn_icon_cache();
    let mut items = read_all()?;
    sort_items(&mut items);
    Ok(items)
}

/// 新增或更新一条；`id` 为空视为新增。返回刷新后的整张列表。
#[tauri::command]
pub fn bookmark_upsert(mut item: Bookmark) -> CmdResult<Vec<Bookmark>> {
    let url = normalize_url(&item.url).ok_or_else(|| "请填写 http/https 网址".to_string())?;
    item.title = item.title.trim().to_string();
    if item.title.is_empty() {
        item.title = url
            .split("://")
            .nth(1)
            .unwrap_or(&url)
            .split('/')
            .next()
            .unwrap_or(&url)
            .to_string();
    }
    item.url = url;
    item.icon = item.icon.trim().to_string();
    item.icon_type = item.icon_type.trim().to_string();
    if item.icon_type.is_empty() {
        item.icon_type = "auto".to_string();
    }
    item.color = item.color.trim().to_string();
    item.icon_text = item.icon_text.trim().chars().take(2).collect();

    let mut items = read_all()?;
    if item.id.is_empty() {
        let stamp = now_millis();
        item.id = format!("b{stamp}");
        item.created = stamp;
        // 新条目排在最后，拖拽排序后再按 sort 走
        item.sort = stamp;
        items.push(item);
    } else if let Some(slot) = items.iter_mut().find(|b| b.id == item.id) {
        // 编辑时保留原始创建时间与排序，列表不会因为改个名字就跳动
        item.created = slot.created;
        item.sort = slot.sort;
        *slot = item;
    } else {
        let stamp = now_millis();
        item.created = stamp;
        item.sort = stamp;
        items.push(item);
    }
    sort_items(&mut items);
    write_all(&items)?;
    Ok(items)
}

#[tauri::command]
pub fn bookmark_delete(id: String) -> CmdResult<Vec<Bookmark>> {
    let mut items = read_all()?;
    items.retain(|b| b.id != id);
    write_all(&items)?;
    Ok(items)
}

/// 批量删除只写一次文件；逐条删会让 219 条书签反复落盘
#[tauri::command]
pub fn bookmark_delete_many(ids: Vec<String>) -> CmdResult<Vec<Bookmark>> {
    let mut items = read_all()?;
    let gone: std::collections::HashSet<&str> = ids.iter().map(String::as_str).collect();
    items.retain(|b| !gone.contains(b.id.as_str()));
    write_all(&items)?;
    Ok(items)
}

/// 按传入的 id 顺序重排（网格拖拽、底部导航拖拽共用），未出现的条目排在后面。
#[tauri::command]
pub fn bookmark_reorder(ids: Vec<String>) -> CmdResult<Vec<Bookmark>> {
    let mut items = read_all()?;
    for (index, id) in ids.iter().enumerate() {
        if let Some(slot) = items.iter_mut().find(|b| &b.id == id) {
            slot.sort = index as u64 + 1;
        }
    }
    let moved: std::collections::HashSet<&String> = ids.iter().collect();
    let mut tail = ids.len() as u64 + 1;
    for item in items.iter_mut().filter(|b| !moved.contains(&b.id)) {
        item.sort = tail;
        tail += 1;
    }
    sort_items(&mut items);
    write_all(&items)?;
    Ok(items)
}

/// 读取本地图片转成 data URL，供“本地上传图标”使用（前端会先缩到 64px）。
#[tauri::command]
pub fn bookmark_icon_data_url(path: String) -> CmdResult<String> {
    use base64::{Engine as _, engine::general_purpose::STANDARD};

    let bytes = fs::read(&path).stringify_err()?;
    let ext = Path::new(&path)
        .extension()
        .map(|s| s.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    let mime = match ext.as_str() {
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "svg" => "image/svg+xml",
        "bmp" => "image/bmp",
        _ => "image/png",
    };
    Ok(format!("data:{mime};base64,{}", STANDARD.encode(bytes)))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IconCacheEntry {
    pub id: String,
    pub icon: String,
}

thread_local! {
    // 每个抓图线程复用一个连接池，别为每条书签新建 Client
    static ICON_CLIENT: reqwest::blocking::Client =
        reqwest::blocking::Client::builder()
            .timeout(std::time::Duration::from_secs(5))
            .user_agent("nvm-desktop-bookmark-icon")
            .build()
            .unwrap_or_else(|_| reqwest::blocking::Client::new());
}

/// 抓 favicon 转 data URL；失败返回 None，不抛到前端
fn fetch_icon_data(url: &str) -> Option<String> {
    use base64::{Engine as _, engine::general_purpose::STANDARD};

    let normalized = normalize_url(url)?;
    let host = normalized
        .split_once("://")
        .map(|(_, rest)| rest)
        .unwrap_or(&normalized)
        .split(['/', '?', '#'])
        .next()
        .unwrap_or("");
    if host.is_empty() {
        return None;
    }

    let candidates = [
        format!("https://{host}/favicon.ico"),
        format!("https://www.google.com/s2/favicons?domain={host}&sz=64"),
    ];
    for candidate in candidates {
        let Ok(response) = ICON_CLIENT.with(|client| client.get(&candidate).send()) else {
            continue;
        };
        if !response.status().is_success() {
            continue;
        }
        let mime = response
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            .unwrap_or("")
            .split(';')
            .next()
            .unwrap_or("")
            .trim()
            .to_lowercase();
        // 有些站点把 404 页面当 favicon.ico 返回，别把 HTML 存成图标
        if !mime.starts_with("image/") {
            continue;
        }
        let bytes = response.bytes().ok()?;
        if bytes.is_empty() || bytes.len() > 512 * 1024 {
            continue;
        }
        return Some(format!("data:{mime};base64,{}", STANDARD.encode(&bytes)));
    }
    None
}

#[tauri::command]
pub fn bookmark_fetch_icon(url: String) -> CmdResult<String> {
    Ok(fetch_icon_data(&url).unwrap_or_default())
}

fn cache_icon_entries(entries: Vec<IconCacheEntry>) -> CmdResult<Vec<Bookmark>> {
    let mut items = read_all()?;
    for entry in entries {
        if let Some(slot) = items.iter_mut().find(|b| b.id == entry.id) {
            // 只补自动图标，别覆盖用户手动设的在线图或纯色块
            if slot.icon_type == "auto" && (slot.icon.is_empty() || slot.icon.starts_with("http")) {
                slot.icon = entry.icon;
                slot.icon_type = "upload".to_string();
            }
        }
    }
    write_all(&items)?;
    Ok(items)
}

#[tauri::command]
pub fn bookmark_cache_icons(entries: Vec<IconCacheEntry>) -> CmdResult<Vec<Bookmark>> {
    cache_icon_entries(entries)
}

/// 进收藏页时触发一次后台补图标：4 线程抓完合并写一次，页面完全不等待。
static ICON_CACHE_STARTED: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);

fn spawn_icon_cache() {
    use std::sync::atomic::Ordering;
    if ICON_CACHE_STARTED.swap(true, Ordering::Relaxed) {
        return;
    }
    let _ = tauri::async_runtime::spawn_blocking(|| {
        let Ok(items) = read_all() else {
            return;
        };
        let targets: Vec<(String, String)> = items
            .into_iter()
            .filter(|b| b.icon_type == "auto" && (b.icon.is_empty() || b.icon.starts_with("http")))
            .take(300)
            .map(|b| {
                let url = if b.icon.is_empty() { b.url } else { b.icon };
                (b.id, url)
            })
            .collect();
        if targets.is_empty() {
            return;
        }

        let found: std::sync::Mutex<Vec<IconCacheEntry>> = std::sync::Mutex::new(Vec::new());
        let workers = 4.min(targets.len());
        let per = targets.len().div_ceil(workers);
        std::thread::scope(|scope| {
            for chunk in targets.chunks(per) {
                let found = &found;
                scope.spawn(move || {
                    for (id, url) in chunk {
                        if let Some(icon) = fetch_icon_data(url) {
                            if let Ok(mut list) = found.lock() {
                                list.push(IconCacheEntry {
                                    id: id.clone(),
                                    icon,
                                });
                            }
                        }
                    }
                });
            }
        });
        if let Ok(entries) = found.into_inner() {
            if !entries.is_empty() {
                let _ = cache_icon_entries(entries);
            }
        }
    });
}

/// 递归收集 Chrome 书签树里的 URL 节点
fn walk_children(node: &serde_json::Value, folder: &str, out: &mut Vec<(String, String, String)>) {
    match node.get("type").and_then(|v| v.as_str()) {
        Some("url") => {
            let name = node.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let url = node.get("url").and_then(|v| v.as_str()).unwrap_or("");
            if let Some(url) = normalize_url(url) {
                out.push((name.trim().to_string(), url, folder.to_string()));
            }
        }
        Some("folder") => {
            let name = node
                .get("name")
                .and_then(|v| v.as_str())
                .map(str::trim)
                .filter(|s| !s.is_empty());
            // 拼完整路径：「书签栏/技术/前端」，只留末级目录会丢掉层级
            let next = match (folder.is_empty(), name) {
                (true, Some(name)) => name.to_string(),
                (false, Some(name)) => format!("{folder}/{name}"),
                (_, None) => folder.to_string(),
            };
            if let Some(children) = node.get("children").and_then(|v| v.as_array()) {
                for child in children {
                    walk_children(child, &next, out);
                }
            }
        }
        _ => {
            // 根节点没有 type，但有 children
            if let Some(children) = node.get("children").and_then(|v| v.as_array()) {
                for child in children {
                    walk_children(child, folder, out);
                }
            }
        }
    }
}

fn parse_bookmarks_file(path: &Path) -> Vec<(String, String, String)> {
    let Ok(raw) = fs::read_to_string(path) else {
        return Vec::new();
    };
    let Ok(json) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    if let Some(roots) = json.get("roots").and_then(|v| v.as_object()) {
        for root in roots.values() {
            walk_children(root, "", &mut out);
        }
    }
    out
}

/// 各浏览器 User Data 目录（Windows / macOS / Linux）
fn browser_roots() -> Vec<(String, PathBuf)> {
    let mut roots = Vec::new();

    #[cfg(target_os = "windows")]
    if let Ok(local) = env::var("LOCALAPPDATA") {
        let local = PathBuf::from(local);
        for (name, sub) in [
            ("Chrome", "Google/Chrome"),
            ("Edge", "Microsoft/Edge"),
            ("Brave", "BraveSoftware/Brave-Browser"),
            ("Chromium", "Chromium"),
        ] {
            roots.push((name.to_string(), local.join(sub).join("User Data")));
        }
    }

    #[cfg(target_os = "macos")]
    if let Some(home) = ::dirs::home_dir() {
        let base = home.join("Library/Application Support");
        for (name, sub) in [
            ("Chrome", "Google/Chrome"),
            ("Edge", "Microsoft Edge"),
            ("Brave", "BraveSoftware/Brave-Browser"),
            ("Chromium", "Chromium"),
        ] {
            roots.push((name.to_string(), base.join(sub)));
        }
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    if let Some(home) = ::dirs::home_dir() {
        let base = home.join(".config");
        for (name, sub) in [
            ("Chrome", "google-chrome"),
            ("Edge", "microsoft-edge"),
            ("Brave", "BraveSoftware/Brave-Browser"),
            ("Chromium", "chromium"),
        ] {
            roots.push((name.to_string(), base.join(sub)));
        }
    }

    roots.into_iter().filter(|(_, p)| p.is_dir()).collect()
}

/// 扫描本机可导入的书签文件，只做统计，不落盘
#[tauri::command]
pub fn bookmark_chrome_profiles() -> CmdResult<Vec<ChromeProfile>> {
    let mut profiles = Vec::new();
    for (browser, root) in browser_roots() {
        let Ok(entries) = fs::read_dir(&root) else {
            continue;
        };
        for entry in entries.flatten() {
            let dir = entry.path();
            let file = dir.join("Bookmarks");
            if !dir.is_dir() || !file.is_file() {
                continue;
            }
            let count = parse_bookmarks_file(&file).len();
            if count == 0 {
                continue;
            }
            profiles.push(ChromeProfile {
                browser: browser.clone(),
                profile: dir
                    .file_name()
                    .map(|s| s.to_string_lossy().to_string())
                    .unwrap_or_default(),
                path: file.to_string_lossy().to_string(),
                count,
            });
        }
    }
    profiles.sort_by(|a, b| a.browser.cmp(&b.browser).then(a.profile.cmp(&b.profile)));
    Ok(profiles)
}

/// 按 url 去重后并入本地收藏夹；重复项顺带补全文件夹路径
#[tauri::command]
pub fn bookmark_import(paths: Vec<String>) -> CmdResult<ImportSummary> {
    let mut items = read_all()?;
    // url -> 下标，用来在遇到重复项时回填目录（旧版本只存了末级目录名）
    let mut index_by_url: std::collections::HashMap<String, usize> = items
        .iter()
        .enumerate()
        .map(|(index, item)| (item.url.to_lowercase(), index))
        .collect();
    let mut added = 0;
    let mut skipped = 0;
    let mut stamp = now_millis();

    for path in &paths {
        for (title, url, folder) in parse_bookmarks_file(Path::new(path)) {
            let key = url.to_lowercase();
            if let Some(&index) = index_by_url.get(&key) {
                if !folder.is_empty() && items[index].folder != folder {
                    items[index].folder = folder;
                }
                skipped += 1;
                continue;
            }
            stamp += 1; // 保证同一次导入内顺序稳定
            items.push(Bookmark {
                id: format!("b{stamp}"),
                title: if title.is_empty() { url.clone() } else { title },
                url,
                icon: String::new(),
                icon_type: "auto".to_string(),
                color: String::new(),
                icon_text: String::new(),
                folder,
                pinned: false,
                sort: stamp,
                created: stamp,
            });
            index_by_url.insert(key, items.len() - 1);
            added += 1;
        }
    }

    sort_items(&mut items);
    write_all(&items)?;
    Ok(ImportSummary {
        added,
        skipped,
        items,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 浏览器书签是嵌套的，导入后要能还原成「书签栏/技术/前端」这样的完整路径，
    /// 只留末级目录名的话分组就全乱了。
    #[test]
    fn import_keeps_full_folder_path() {
        let dir = env::temp_dir().join("nvmd-bookmark-folder-test");
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("Bookmarks");
        fs::write(
            &file,
            r#"{
              "roots": {
                "bookmark_bar": {
                  "type": "folder",
                  "name": "书签栏",
                  "children": [
                    { "type": "url", "name": "根目录", "url": "https://a.example" },
                    {
                      "type": "folder",
                      "name": "技术",
                      "children": [
                        {
                          "type": "folder",
                          "name": "前端",
                          "children": [
                            { "type": "url", "name": "MDN", "url": "mdn.example" }
                          ]
                        }
                      ]
                    }
                  ]
                }
              }
            }"#,
        )
        .unwrap();

        let found = parse_bookmarks_file(&file);
        let _ = fs::remove_dir_all(&dir);

        assert_eq!(found.len(), 2);
        assert_eq!(found[0].2, "书签栏");
        assert_eq!(found[1].2, "书签栏/技术/前端");
        // 没写协议的地址按 https 补全
        assert_eq!(found[1].1, "https://mdn.example");
    }
}
