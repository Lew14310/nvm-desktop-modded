use super::{CmdResult, StringifyErr};
use crate::logging;
// 注意别名：`dirs` 这个 crate 自己也在用（desktop_dir / document_dir）
use crate::utils::dirs as nvmd_dirs;
use crate::utils::logging::Type;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

/// 一条启动器搜索结果。程序（exe/lnk）永远排在文档前面，前端按 kind 分组渲染。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LauncherHit {
    /// 显示名（去掉扩展名，lnk 显示快捷方式名）
    pub name: String,
    /// 完整路径，交给 open::that 启动
    pub path: String,
    /// "app" 或 "doc"
    pub kind: String,
    /// 扩展名小写（lnk / exe / wps / docx ...）
    pub ext: String,
    /// 打开过几次，决定排序
    pub count: u32,
    /// 是否被置顶
    pub pinned: bool,
    /// 面板打开时按这个组合键直接启动，空串表示没设
    pub shortcut: String,
    /// PNG data URL；取不到图标的程序前端退回通用图标
    pub icon: Option<String>,
}

/// 单个程序的使用记录。键是路径的小写形式，`path` 保留原始大小写用于启动。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct AppUsage {
    #[serde(default)]
    pub path: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub ext: String,
    #[serde(default = "default_kind")]
    pub kind: String,
    #[serde(default)]
    pub count: u32,
}

fn default_kind() -> String {
    "app".to_string()
}

/// `~/.nvmd/launcher.json`：打开次数、置顶、每条的自定义快捷键。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LauncherStore {
    #[serde(default)]
    pub usage: HashMap<String, AppUsage>,
    #[serde(default)]
    pub pinned: Vec<String>,
    #[serde(default)]
    pub shortcuts: HashMap<String, String>,
    /// 面板内的自定义快捷键总开关
    #[serde(default = "default_true")]
    pub hotkeys: bool,
    /// 面板收起后是否也算数（注册成系统级全局键）。
    /// 默认关：全局键会和别的程序抢，得让用户自己点头。
    #[serde(default)]
    pub global_hotkeys: bool,
}

fn default_true() -> bool {
    true
}

impl Default for LauncherStore {
    fn default() -> Self {
        Self {
            usage: HashMap::new(),
            pinned: Vec::new(),
            shortcuts: HashMap::new(),
            hotkeys: true,
            global_hotkeys: false,
        }
    }
}

/// 「常用软件」列表 + 快捷键开关，头部快捷条和设置页共用。
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LauncherOverview {
    pub hotkeys: bool,
    /// 面板收起后快捷键是否仍然生效
    pub global_hotkeys: bool,
    pub apps: Vec<LauncherHit>,
}

fn store_path() -> CmdResult<PathBuf> {
    nvmd_dirs::launcher_path().stringify_err()
}

fn read_store() -> CmdResult<LauncherStore> {
    let path = store_path()?;
    if !path.exists() {
        return Ok(LauncherStore::default());
    }
    let raw = fs::read_to_string(&path).stringify_err()?;
    // 手改坏了不该让启动器整个打不开，退回空记录即可
    Ok(serde_json::from_str(&raw).unwrap_or_default())
}

fn write_store(store: &LauncherStore) -> CmdResult {
    let path = store_path()?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).stringify_err()?;
    }
    let raw = serde_json::to_string_pretty(store).stringify_err()?;
    fs::write(&path, raw).stringify_err()
}

fn key_of(path: &str) -> String {
    path.to_lowercase()
}

/// 首次搜索时建一次索引，之后复用。程序列表不常变，没必要每次按键都扫盘。
static INDEX: Mutex<Option<Vec<LauncherHit>>> = Mutex::new(None);

/// 文档扩展名：WPS/Office 全家桶 + PDF + 纯文本。
const DOC_EXTS: &[&str] = &[
    "wps", "docx", "doc", "xlsx", "xls", "pptx", "ppt", "pdf", "txt", "md", "csv",
];
/// 单类结果上限，防止开始菜单装了几百个程序时下拉列表过长。
const MAX_APPS: usize = 12;
const MAX_DOCS: usize = 8;

/// 轻量模糊打分：子序列匹配 + 开头/连续/词边界奖励，纯标准库，中文按 char 处理。
/// 返回 None 表示不匹配。
fn fuzzy_score(name: &str, query: &str) -> Option<i32> {
    let q: Vec<char> = query.trim().to_lowercase().chars().collect();
    if q.is_empty() {
        return Some(0);
    }
    let n: Vec<char> = name.to_lowercase().chars().collect();
    let mut qi = 0usize;
    let mut prev = false;
    let mut score = 0i32;
    for (i, c) in n.iter().enumerate() {
        if *c == q[qi] {
            score += 10;
            if i == 0 {
                score += 16; // 开头命中
            }
            if prev {
                score += 9; // 连续命中
            } else if i > 0 && matches!(n[i - 1], ' ' | '_' | '-' | '.' | '（' | '(') {
                score += 6; // 词边界命中
            }
            qi += 1;
            prev = true;
            if qi == q.len() {
                break;
            }
        } else {
            prev = false;
        }
    }
    if qi == q.len() {
        // 完全相等优先级最高
        if n == q {
            score += 40;
        }
        Some(score)
    } else {
        None
    }
}

fn ext_of(path: &Path) -> String {
    path.extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
}

fn push_app(
    dir: &Path,
    name: String,
    path: &Path,
    apps: &mut Vec<LauncherHit>,
    seen: &mut HashSet<String>,
) {
    let key = path.to_string_lossy().to_string();
    if !seen.insert(key.clone()) {
        return;
    }
    let _ = dir;
    apps.push(LauncherHit {
        name,
        path: key,
        kind: "app".to_string(),
        ext: ext_of(path),
        count: 0,
        pinned: false,
        shortcut: String::new(),
        icon: None,
    });
}

/// 递归扫开始菜单/桌面里的 .lnk 和 .exe，限深度避免钻进乱七八糟的子目录。
fn scan_apps(root: &Path, apps: &mut Vec<LauncherHit>, seen: &mut HashSet<String>, depth: u8) {
    if depth > 4 || apps.len() > 400 {
        return;
    }
    let entries = match fs::read_dir(root) {
        Ok(e) => e,
        Err(_) => return,
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            scan_apps(&path, apps, seen, depth + 1);
            continue;
        }
        let ext = ext_of(&path);
        if ext != "lnk" && ext != "exe" {
            continue;
        }
        let name = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if name.is_empty() {
            continue;
        }
        push_app(root, name, &path, apps, seen);
    }
}

/// 递归扫文档目录，限深度 2、限数量 300，只读不建索引。
fn scan_docs(root: &Path, docs: &mut Vec<LauncherHit>, seen: &mut HashSet<String>, depth: u8) {
    if depth > 2 || docs.len() > 300 {
        return;
    }
    let entries = match fs::read_dir(root) {
        Ok(e) => e,
        Err(_) => return,
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            scan_docs(&path, docs, seen, depth + 1);
            continue;
        }
        let ext = ext_of(&path);
        if !DOC_EXTS.contains(&ext.as_str()) {
            continue;
        }
        let name = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if name.is_empty() {
            continue;
        }
        let key = path.to_string_lossy().to_string();
        if !seen.insert(key.clone()) {
            continue;
        }
        docs.push(LauncherHit {
            name,
            path: key,
            kind: "doc".to_string(),
            ext,
            count: 0,
            pinned: false,
            shortcut: String::new(),
            icon: None,
        });
    }
}

#[cfg(windows)]
fn collect_roots() -> (Vec<PathBuf>, Vec<PathBuf>) {
    let mut app_roots = Vec::new();
    let mut doc_roots = Vec::new();

    // 开始菜单：用户级 + 系统级
    if let Ok(appdata) = std::env::var("APPDATA") {
        app_roots.push(PathBuf::from(appdata).join("Microsoft/Windows/Start Menu/Programs"));
    }
    if let Ok(programdata) = std::env::var("ProgramData") {
        app_roots.push(PathBuf::from(programdata).join("Microsoft/Windows/Start Menu/Programs"));
    }
    if let Some(d) = dirs::desktop_dir() {
        app_roots.push(d.clone());
        doc_roots.push(d);
    }
    // 文档 / 下载：wps、docx 这些最常待的地方
    if let Some(d) = dirs::document_dir() {
        doc_roots.push(d);
    }
    if let Some(d) = dirs::download_dir() {
        doc_roots.push(d);
    }

    (app_roots, doc_roots)
}

#[cfg(not(windows))]
fn collect_roots() -> (Vec<PathBuf>, Vec<PathBuf>) {
    // 非 Windows 暂不索引系统程序；保留目录扫描能力给文档。
    let mut doc_roots = Vec::new();
    if let Some(d) = dirs::document_dir() {
        doc_roots.push(d);
    }
    if let Some(d) = dirs::download_dir() {
        doc_roots.push(d);
    }
    (Vec::new(), doc_roots)
}

fn build_index() -> Vec<LauncherHit> {
    let (app_roots, doc_roots) = collect_roots();
    let mut seen = HashSet::new();
    let mut apps = Vec::new();
    for root in &app_roots {
        scan_apps(root, &mut apps, &mut seen, 0);
    }
    let mut docs = Vec::new();
    for root in &doc_roots {
        scan_docs(root, &mut docs, &mut seen, 0);
    }
    apps.extend(docs);
    apps
}

/// 把使用记录、置顶、快捷键、图标贴到一条结果上。
fn enrich(mut hit: LauncherHit, store: &LauncherStore) -> LauncherHit {
    let key = key_of(&hit.path);
    if let Some(usage) = store.usage.get(&key) {
        hit.count = usage.count;
    }
    hit.pinned = store.pinned.iter().any(|p| p == &key);
    hit.shortcut = store.shortcuts.get(&key).cloned().unwrap_or_default();
    hit.icon = super::launcher_icon::icon_data_url(&hit.path);
    hit
}

/// 排序：置顶永远在最前，然后按打开次数，再按模糊匹配得分，最后按名字。
/// 「用得多的排前面」是用户明确要的默认规则。
fn order_by_usage(
    a: &LauncherHit,
    b: &LauncherHit,
    score_a: i32,
    score_b: i32,
) -> std::cmp::Ordering {
    b.pinned
        .cmp(&a.pinned)
        .then_with(|| b.count.cmp(&a.count))
        .then_with(|| score_b.cmp(&score_a))
        .then_with(|| a.name.cmp(&b.name))
}

#[tauri::command]
pub fn launcher_search(query: String) -> CmdResult<Vec<LauncherHit>> {
    let mut guard = INDEX.lock().map_err(|e| e.to_string())?;
    if guard.is_none() {
        *guard = Some(build_index());
    }
    let index = guard.as_ref().unwrap();
    let store = read_store()?;

    let mut apps: Vec<(i32, LauncherHit)> = Vec::new();
    let mut docs: Vec<(i32, LauncherHit)> = Vec::new();
    for hit in index {
        if let Some(score) = fuzzy_score(&hit.name, &query) {
            if hit.kind == "app" {
                apps.push((score, hit.clone()));
            } else {
                docs.push((score, hit.clone()));
            }
        }
    }
    apps.sort_by(|a, b| order_by_usage(&a.1, &b.1, a.0, b.0));
    docs.sort_by(|a, b| order_by_usage(&a.1, &b.1, a.0, b.0));

    let mut out: Vec<LauncherHit> = apps
        .into_iter()
        .take(MAX_APPS)
        .map(|(_, h)| enrich(h, &store))
        .collect();
    out.extend(
        docs.into_iter()
            .take(MAX_DOCS)
            .map(|(_, h)| enrich(h, &store)),
    );
    Ok(out)
}

/// 常用软件：按置顶 + 打开次数排序，只保留还在磁盘上的条目。
/// `limit` 为 0 表示不限（设置页要看到完整列表）。
#[tauri::command]
pub fn launcher_overview(limit: usize) -> CmdResult<LauncherOverview> {
    let store = read_store()?;
    let mut apps: Vec<LauncherHit> = store
        .usage
        .values()
        .filter(|usage| !usage.path.is_empty() && Path::new(&usage.path).exists())
        .map(|usage| LauncherHit {
            name: usage.name.clone(),
            path: usage.path.clone(),
            kind: usage.kind.clone(),
            ext: usage.ext.clone(),
            count: usage.count,
            pinned: store.pinned.iter().any(|p| p == &key_of(&usage.path)),
            shortcut: store
                .shortcuts
                .get(&key_of(&usage.path))
                .cloned()
                .unwrap_or_default(),
            icon: None,
        })
        .collect();

    apps.sort_by(|a, b| {
        b.pinned
            .cmp(&a.pinned)
            .then_with(|| b.count.cmp(&a.count))
            .then_with(|| a.name.cmp(&b.name))
    });
    if limit > 0 {
        apps.truncate(limit);
    }
    for app in &mut apps {
        app.icon = super::launcher_icon::icon_data_url(&app.path);
    }

    Ok(LauncherOverview {
        hotkeys: store.hotkeys,
        global_hotkeys: store.global_hotkeys,
        apps,
    })
}

/// 置顶 / 取消置顶
#[tauri::command]
pub fn launcher_pin(path: String, pinned: bool) -> CmdResult {
    let mut store = read_store()?;
    let key = key_of(&path);
    store.pinned.retain(|p| p != &key);
    if pinned {
        store.pinned.push(key);
    }
    write_store(&store)
}

/// 给某条程序设置面板内快捷键；传空串表示清除。
/// 同一个组合键只留一处，避免两个软件抢同一个键。
#[tauri::command]
pub fn launcher_set_shortcut(path: String, keys: String) -> CmdResult {
    let mut store = read_store()?;
    let key = key_of(&path);
    let combo = keys.trim().to_lowercase();
    store
        .shortcuts
        .retain(|_, v| v != &combo || combo.is_empty());
    if combo.is_empty() {
        store.shortcuts.remove(&key);
    } else {
        store.shortcuts.insert(key, combo);
    }
    write_store(&store)?;
    // 面板外开关开着的话，改键要立刻换成新组合，不能等下次启动
    sync_global_shortcuts_if_gui();
    Ok(())
}

/// 面板内快捷键总开关
#[tauri::command]
pub fn launcher_set_hotkeys(enabled: bool) -> CmdResult {
    let mut store = read_store()?;
    store.hotkeys = enabled;
    write_store(&store)?;
    // 总开关关掉时全局那份也要一起摘掉
    sync_global_shortcuts_if_gui();
    Ok(())
}

/// 面板外（全局）快捷键开关。返回没能注册上的组合键，交给设置页提示。
#[tauri::command]
pub fn launcher_set_global_hotkeys(enabled: bool) -> CmdResult<Vec<String>> {
    let mut store = read_store()?;
    store.global_hotkeys = enabled;
    write_store(&store)?;
    match crate::core::handle::Handle::try_app_handle() {
        Some(app) => Ok(sync_global_shortcuts(app)),
        // headless（--mcp）没有 Tauri 运行时，值已经落盘，下次开 GUI 时生效
        None => Ok(Vec::new()),
    }
}

// ===== 面板外的全局快捷键 =====

/// 已经注册到系统的收藏快捷键：组合键 → 要打开的路径。
/// 全局 handler 收到按键后按这张表反查，查不到再交给面板唤起逻辑。
static GLOBAL_HOTKEYS: Mutex<Vec<(Shortcut, String)>> = Mutex::new(Vec::new());

/// 前端存的 `"ctrl+alt+1"` 转成系统加速键 `"Ctrl+Alt+1"`。
///
/// 只有带修饰键的组合才会转：单键注册成全局会把正常输入吞掉。
/// 转不出来（比如组合里就带 `+`）返回 None，宁可这条不生效也不要注册个错的。
fn combo_to_accelerator(combo: &str) -> Option<String> {
    let parts: Vec<&str> = combo.split('+').collect();
    let (raw_key, modifiers) = parts.split_last()?;
    // 前端把空格键存成 `"ctrl+ "`，直接 trim 会把它抹成空串，这里先认回来
    let key = if !raw_key.is_empty() && raw_key.trim().is_empty() {
        "space"
    } else {
        raw_key.trim()
    };
    if key.is_empty() || modifiers.is_empty() {
        return None;
    }

    let mut out: Vec<String> = Vec::with_capacity(modifiers.len() + 1);
    for modifier in modifiers {
        let token = match modifier.trim().to_ascii_lowercase().as_str() {
            "ctrl" | "control" => "Ctrl",
            "alt" | "option" => "Alt",
            "shift" => "Shift",
            "meta" | "cmd" | "super" => "Super",
            _ => return None,
        };
        out.push(token.to_string());
    }
    out.push(accelerator_key(key)?);
    Some(out.join("+"))
}

/// 键名映射。解析器本身大小写不敏感，这里只负责把浏览器的 `event.key`
/// （空格是 `" "`、方向键是 `"arrowup"`）换成它能认的词。
fn accelerator_key(key: &str) -> Option<String> {
    let lower = key.to_ascii_lowercase();
    let token = match lower.as_str() {
        " " | "space" => "Space".to_string(),
        "escape" | "esc" => "Esc".to_string(),
        "enter" | "return" => "Enter".to_string(),
        "tab" => "Tab".to_string(),
        "backspace" | "delete" | "insert" | "home" | "end" | "pageup" | "pagedown"
        | "printscreen" | "up" | "down" | "left" | "right" | "arrowup" | "arrowdown"
        | "arrowleft" | "arrowright" => {
            let mut chars = lower.chars();
            let first = chars.next()?.to_ascii_uppercase();
            format!("{first}{}", chars.as_str())
        }
        _ if lower.chars().count() == 1 => lower.to_ascii_uppercase(),
        _ if lower.starts_with('f') && lower[1..].parse::<u8>().is_ok() => {
            lower.to_ascii_uppercase()
        }
        _ => return None,
    };
    Some(token)
}

/// 把 store 里的收藏快捷键同步到系统：先摘旧的，再按当前配置注册。
/// 返回注册失败的组合键（被别的程序占用最常见）。
pub fn sync_global_shortcuts(app: &tauri::AppHandle) -> Vec<String> {
    let manager = app.global_shortcut();

    // 逐个注销，不能用 unregister_all——面板唤起键也在同一个 manager 里
    if let Ok(mut slot) = GLOBAL_HOTKEYS.lock() {
        for (shortcut, _) in slot.iter() {
            let _ = manager.unregister(*shortcut);
        }
        slot.clear();
    }

    let Ok(store) = read_store() else {
        return Vec::new();
    };
    if !store.hotkeys || !store.global_hotkeys {
        return Vec::new();
    }

    let mut failed = Vec::new();
    let mut registered = 0usize;
    for (key, combo) in &store.shortcuts {
        if combo.is_empty() {
            continue;
        }
        let Some(accelerator) = combo_to_accelerator(combo) else {
            failed.push(combo.clone());
            continue;
        };
        let Ok(shortcut) = accelerator.parse::<Shortcut>() else {
            failed.push(combo.clone());
            continue;
        };
        match manager.register(shortcut) {
            Ok(()) => {
                // 存原始大小写路径：小写 key 打开也能用，但日志和计数里更可读
                let target = store
                    .usage
                    .get(key)
                    .map(|usage| usage.path.clone())
                    .unwrap_or_else(|| key.clone());
                if let Ok(mut slot) = GLOBAL_HOTKEYS.lock() {
                    slot.push((shortcut, target));
                }
                registered += 1;
            }
            Err(_) => failed.push(combo.clone()),
        }
    }

    // 只在真有事可说时记一条：排查「按了没反应」首先看这里
    if registered > 0 || !failed.is_empty() {
        logging!(
            info,
            Type::Setup,
            true,
            "Launcher global shortcuts: {registered} registered, {} failed",
            failed.len()
        );
    }
    failed
}

/// 有 GUI 就同步一次；headless 模式下静默跳过。
fn sync_global_shortcuts_if_gui() {
    if let Some(app) = crate::core::handle::Handle::try_app_handle() {
        let _ = sync_global_shortcuts(app);
    }
}

/// 全局 handler 的入口：命中收藏快捷键就打开对应程序并返回 true。
pub fn handle_global_shortcut(shortcut: &Shortcut) -> bool {
    let target = GLOBAL_HOTKEYS.lock().ok().and_then(|slot| {
        slot.iter()
            .find(|(registered, _)| registered == shortcut)
            .map(|(_, path)| path.clone())
    });
    let Some(path) = target else {
        return false;
    };
    // 打开失败（程序被卸载等）吞掉即可，用户无感知总比弹错误好
    if launcher_open(path).is_ok() {
        // 面板正开着的话立刻收起：它是置顶窗口，会把新程序的窗口压在下面，
        // 用户看不到任何反馈，只会觉得「这快捷键怎么这么慢」。
        crate::utils::resolve::hide_panel();
    }
    true
}

/// 记一次启动：次数 +1，并补上显示名（索引重建后也能显示）。
fn bump_usage(hit: &LauncherHit) {
    let Ok(mut store) = read_store() else {
        return;
    };
    let entry = store
        .usage
        .entry(key_of(&hit.path))
        .or_insert_with(|| AppUsage {
            path: hit.path.clone(),
            ..Default::default()
        });
    entry.count = entry.count.saturating_add(1);
    entry.name = hit.name.clone();
    entry.ext = hit.ext.clone();
    entry.kind = hit.kind.clone();
    entry.path = hit.path.clone();
    let _ = write_store(&store);
}

/// 给内部模块复用：按名字取最佳匹配的程序（只取 app，不取文档）。
/// 索引首次调用时建立，之后复用；找不到返回 None。
pub(crate) fn find_best_app(query: &str) -> Option<LauncherHit> {
    let mut guard = INDEX.lock().ok()?;
    if guard.is_none() {
        *guard = Some(build_index());
    }
    let index = guard.as_ref()?;

    let mut best: Option<(i32, LauncherHit)> = None;
    for hit in index {
        if hit.kind != "app" {
            continue;
        }
        if let Some(score) = fuzzy_score(&hit.name, query) {
            if best.as_ref().is_none_or(|(top, _)| score > *top) {
                best = Some((score, hit.clone()));
            }
        }
    }
    best.map(|(_, hit)| hit)
}

/// 带参数启动程序。Windows 上 .lnk 由 ShellExecute 自动解析，参数会转发给
/// 快捷方式指向的 exe，所以开始菜单里的 WebStorm.lnk 也能直接打开项目。
#[cfg(target_os = "windows")]
pub(crate) fn launch_with_arg(target: &str, arg: &str) -> CmdResult<()> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
    use windows::core::PCWSTR;

    let wide = |text: &str| -> Vec<u16> { OsStr::new(text).encode_wide().chain(Some(0)).collect() };
    let operation = wide("open");
    let file = wide(target);
    let params = wide(arg);

    let result = unsafe {
        ShellExecuteW(
            None,
            PCWSTR(operation.as_ptr()),
            PCWSTR(file.as_ptr()),
            PCWSTR(params.as_ptr()),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
    };
    let code = result.0 as isize;
    if code > 32 {
        Ok(())
    } else {
        Err(format!("ShellExecute 启动失败：{code}"))
    }
}

#[cfg(not(target_os = "windows"))]
pub(crate) fn launch_with_arg(target: &str, arg: &str) -> CmdResult<()> {
    std::process::Command::new(target)
        .arg(arg)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// 程序已经开着就把它拉到前台，成功返回 true。
///
/// 为什么需要这一步：微信、QQ、WebStorm 这类单实例程序，再走一次快捷方式等于
/// 起一个新进程，新进程发现自己不是第一个，再靠单实例 IPC 通知老进程唤出窗口。
/// 这段握手的代价常常是 3~5 秒，界面上就是「按了快捷键半天没反应」。
/// 直接 ShowWindow + SwitchToThisWindow 老进程的主窗口就没有这段。
#[cfg(target_os = "windows")]
fn activate_running(path: &str) -> bool {
    use std::collections::HashSet;
    use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM};
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW,
        TH32CS_SNAPPROCESS,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        BringWindowToTop, EnumWindows, GW_OWNER, GWL_EXSTYLE, GetForegroundWindow, GetWindow,
        GetWindowLongW, GetWindowTextLengthW, GetWindowThreadProcessId, IsWindowVisible,
        SW_RESTORE, SetForegroundWindow, ShowWindow, SwitchToThisWindow, WS_EX_TOOLWINDOW,
    };
    use windows::core::BOOL;

    // .lnk 先解析出真正的 exe 名；没有这一步就只能拿「微信.lnk」去比进程，永远比不中
    let Some(exe_path) = super::launcher_icon::shortcut_target(path) else {
        return false;
    };
    let Some(exe_name) = std::path::Path::new(&exe_path)
        .file_name()
        .and_then(|name| name.to_str())
    else {
        return false;
    };
    let want = exe_name.to_lowercase();

    // 1. 按 exe 名找进程（ToolHelp 只给文件名，正好够用）
    let mut pids: HashSet<u32> = HashSet::new();
    unsafe {
        let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return false;
        };
        let mut entry: PROCESSENTRY32W = std::mem::zeroed();
        entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        if Process32FirstW(snapshot, &mut entry).is_ok() {
            loop {
                let name = String::from_utf16_lossy(&entry.szExeFile);
                if name.trim_end_matches('\0').to_lowercase() == want {
                    pids.insert(entry.th32ProcessID);
                }
                if Process32NextW(snapshot, &mut entry).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(snapshot);
    }
    if pids.is_empty() {
        return false;
    }

    // 2. 在这些进程里挑一个「像主窗口」的：可见、有标题、无 owner、不是工具窗口
    struct Ctx<'a> {
        pids: &'a HashSet<u32>,
        found: Option<HWND>,
    }

    unsafe extern "system" fn pick(hwnd: HWND, lparam: LPARAM) -> BOOL {
        // 2024 edition 里 unsafe fn 的函数体默认按安全代码检查，所以逐个包起来
        unsafe {
            let ctx = &mut *(lparam.0 as *mut Ctx);
            // GetWindow 在「没有 owner」时返回 Err（windows-rs 把空句柄当错误），
            // 所以 is_ok 才说明这是个子窗口
            if !IsWindowVisible(hwnd).as_bool()
                || GetWindowTextLengthW(hwnd) == 0
                || GetWindow(hwnd, GW_OWNER).is_ok()
                || (GetWindowLongW(hwnd, GWL_EXSTYLE) as u32 & WS_EX_TOOLWINDOW.0) != 0
            {
                return BOOL(1);
            }
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut pid as *mut u32));
            if ctx.pids.contains(&pid) {
                ctx.found = Some(hwnd);
                return BOOL(0); // 找到就停
            }
            BOOL(1)
        }
    }

    let mut ctx = Ctx {
        pids: &pids,
        found: None,
    };
    unsafe {
        let _ = EnumWindows(Some(pick), LPARAM(&mut ctx as *mut Ctx as isize));
    }
    let Some(hwnd) = ctx.found else {
        // 缩在托盘里没有可见窗口：交给 ShellExecute，它会走程序自己的唤出逻辑
        return false;
    };

    // 3. 抢前台。SetForegroundWindow 在后台进程里经常被前台锁拦下，
    //    失败就换 SwitchToThisWindow——托盘类程序一直靠它绕过前台锁。
    unsafe {
        let _ = ShowWindow(hwnd, SW_RESTORE);
        let _ = BringWindowToTop(hwnd);
        if !SetForegroundWindow(hwnd).as_bool() {
            SwitchToThisWindow(hwnd, true);
        }
        // 80ms 内没抢到就当失败（比如窗口在另一个虚拟桌面），退回正常启动
        for _ in 0..8 {
            if GetForegroundWindow() == hwnd {
                return true;
            }
            std::thread::sleep(std::time::Duration::from_millis(10));
        }
        GetForegroundWindow() == hwnd
    }
}

/// 用系统默认方式打开：exe/lnk 走 ShellExecute（自动解析快捷方式），
/// wps/docx/pdf 等交给注册的默认程序（WPS / Office）。
#[tauri::command]
pub fn launcher_open(path: String) -> CmdResult<()> {
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err(format!("文件不存在: {path}"));
    }

    let ext = ext_of(&target);
    let name = target
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let hit = LauncherHit {
        name: name.clone(),
        path: path.clone(),
        kind: if ext == "lnk" || ext == "exe" {
            "app".to_string()
        } else {
            "doc".to_string()
        },
        ext: ext.clone(),
        count: 0,
        pinned: false,
        shortcut: String::new(),
        icon: None,
    };

    // 已经开着的程序直接切前台：省掉单实例握手的那几秒
    #[cfg(target_os = "windows")]
    if (ext == "lnk" || ext == "exe") && activate_running(&path) {
        logging!(
            info,
            Type::Cmd,
            true,
            "Launcher activate {name} (already running)"
        );
        bump_usage(&hit);
        return Ok(());
    }

    // 这段时间只覆盖「交给系统 ShellExecute」，被打开程序自己的启动时间不在这里。
    // 排查「快捷键打开很慢」时先看这条：若只有几毫秒，慢的就是目标程序冷启动。
    let started = std::time::Instant::now();
    open::that(&target).map_err(|e| e.to_string())?;
    let shell_ms = started.elapsed().as_millis();

    // 启动成功才计数：失败时不该把这条顶到常用列表前面
    bump_usage(&hit);
    logging!(
        info,
        Type::Cmd,
        true,
        "Launcher open {name}: shell {shell_ms}ms, total {}ms",
        started.elapsed().as_millis()
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hit(name: &str, count: u32, pinned: bool) -> LauncherHit {
        LauncherHit {
            name: name.to_string(),
            path: format!("C://{name}.exe"),
            kind: "app".to_string(),
            ext: "exe".to_string(),
            count,
            pinned,
            shortcut: String::new(),
            icon: None,
        }
    }

    /// 置顶永远在最前；其余按打开次数，次数一样才看匹配得分。
    #[test]
    fn pinned_first_then_open_count() {
        let mut list = vec![hit("a", 1, false), hit("b", 9, false), hit("c", 0, true)];
        list.sort_by(|a, b| order_by_usage(a, b, 0, 0));
        let names: Vec<&str> = list.iter().map(|h| h.name.as_str()).collect();
        assert_eq!(names, ["c", "b", "a"]);
    }

    /// 次数相同的时候，精确/靠前的匹配应该压过后面的结果。
    #[test]
    fn score_breaks_count_tie() {
        let mut list = vec![hit("z", 3, false), hit("y", 3, false)];
        // 分数要跟着元素走，否则比较函数自相矛盾，排序结果不确定
        let score = |h: &LauncherHit| if h.name == "y" { 8 } else { 1 };
        list.sort_by(|a, b| order_by_usage(a, b, score(a), score(b)));
        assert_eq!(list[0].name, "y");
    }

    // 全局快捷键的串转换：前端存的是 `"ctrl+alt+1"`，系统要 `"Ctrl+Alt+1"`。
    // 这几个用例都是真实踩过或容易踩的点——空格被 trim 抹掉、方向键名、meta 要映射 Super。
    #[test]
    fn combo_to_accelerator_basic() {
        assert_eq!(
            combo_to_accelerator("ctrl+alt+1").as_deref(),
            Some("Ctrl+Alt+1")
        );
        assert_eq!(
            combo_to_accelerator("shift+meta+k").as_deref(),
            Some("Shift+Super+K")
        );
        assert_eq!(
            combo_to_accelerator("ctrl+escape").as_deref(),
            Some("Ctrl+Esc")
        );
        assert_eq!(
            combo_to_accelerator("ctrl+arrowup").as_deref(),
            Some("Ctrl+Arrowup")
        );
        assert_eq!(combo_to_accelerator("alt+f5").as_deref(), Some("Alt+F5"));
    }

    #[test]
    fn combo_to_accelerator_space_key() {
        // 前端把空格存成 `"ctrl+ "`（event.key 就是一个空格）
        assert_eq!(
            combo_to_accelerator("ctrl+ ").as_deref(),
            Some("Ctrl+Space")
        );
        assert_eq!(
            combo_to_accelerator("ctrl+space").as_deref(),
            Some("Ctrl+Space")
        );
    }

    #[test]
    fn combo_to_accelerator_rejects_unusable() {
        // 没有修饰键：注册成全局会把正常输入吞掉
        assert_eq!(combo_to_accelerator("a"), None);
        // 键本身是 `+`，split 之后拼不出合法组合
        assert_eq!(combo_to_accelerator("ctrl++"), None);
        // 认不出的修饰键
        assert_eq!(combo_to_accelerator("hyper+k"), None);
    }

    /// 转出来的串必须能被系统解析器吃下去，否则注册那一步会静默失败。
    #[test]
    fn accelerators_are_parseable() {
        for combo in [
            "ctrl+alt+1",
            "ctrl+shift+space",
            "alt+f5",
            "shift+meta+k",
            "ctrl+escape",
            "ctrl+arrowup",
            "ctrl+pagedown",
            "ctrl+delete",
        ] {
            let accelerator =
                combo_to_accelerator(combo).unwrap_or_else(|| panic!("{combo} should convert"));
            assert!(
                accelerator.parse::<Shortcut>().is_ok(),
                "{combo} -> {accelerator} is not parseable"
            );
        }
    }
}
