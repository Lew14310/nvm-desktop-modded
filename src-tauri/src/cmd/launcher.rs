use super::CmdResult;
use serde::Serialize;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// 一条启动器搜索结果。程序（exe/lnk）永远排在文档前面，前端按 kind 分组渲染。
#[derive(Debug, Clone, Serialize)]
pub struct LauncherHit {
    /// 显示名（去掉扩展名，lnk 显示快捷方式名）
    pub name: String,
    /// 完整路径，交给 open::that 启动
    pub path: String,
    /// "app" 或 "doc"
    pub kind: &'static str,
    /// 扩展名小写（lnk / exe / wps / docx ...）
    pub ext: String,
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
        kind: "app",
        ext: ext_of(path),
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
            kind: "doc",
            ext,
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

#[tauri::command]
pub fn launcher_search(query: String) -> CmdResult<Vec<LauncherHit>> {
    let mut guard = INDEX.lock().map_err(|e| e.to_string())?;
    if guard.is_none() {
        *guard = Some(build_index());
    }
    let index = guard.as_ref().unwrap();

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
    apps.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.name.cmp(&b.1.name)));
    docs.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.name.cmp(&b.1.name)));

    let mut out: Vec<LauncherHit> = apps.into_iter().take(MAX_APPS).map(|(_, h)| h).collect();
    out.extend(docs.into_iter().take(MAX_DOCS).map(|(_, h)| h));
    Ok(out)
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

/// 用系统默认方式打开：exe/lnk 走 ShellExecute（自动解析快捷方式），
/// wps/docx/pdf 等交给注册的默认程序（WPS / Office）。
#[tauri::command]
pub fn launcher_open(path: String) -> CmdResult<()> {
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err(format!("文件不存在: {path}"));
    }
    open::that(&target).map_err(|e| e.to_string())
}
