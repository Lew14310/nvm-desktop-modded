//! 系统级划词翻译（Windows）。
//!
//! 在任意软件里拖选 / 双击选中文字后自动弹出翻译小窗，不需要快捷键：
//! - 低级鼠标钩子识别「拖选」或「双击」手势，鼠标松开后通知工作线程；
//! - 工作线程优先用 UI Automation 读取前台控件当前选中的文字（不动剪贴板）；
//!   读不到时再兜底模拟 Ctrl+C 读剪贴板，并恢复原剪贴板文本、短暂暂停剪贴板历史；
//! - 结果通过 `nvmd-selection-text` 事件交给隐藏的独立小窗 `/selection-popup`，
//!   前端查离线词典后回调 `selection_popup_present`，Rust 把窗口无焦点地摆到光标旁。
//!
//! 非 Windows 平台目前是空实现（页面与命令仍存在，只是不会自动触发）。

use super::CmdResult;

const POPUP_LABEL: &str = "selection-popup";
const SELECTION_EVENT: &str = "nvmd-selection-text";
/// 固定（钉住）状态下按 Esc 关闭小窗时通知前端中止 AI 回答
const POPUP_CLOSE_EVENT: &str = "nvmd-selection-popup-close";
/// 选中文本上限：多行段落 / 代码也要能整段交给 AI，翻译侧仍按 120 字走词典；
/// 超出上限（整文件 / 超长段落）时截取前 12000 字照常弹窗，不再整段丢弃
const MAX_SELECTION_CHARS: usize = 12000;

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct SelectionPayload {
    id: u64,
    text: String,
    x: f64,
    y: f64,
}

/// 启动全局划词监听（仅 Windows 真正安装钩子与创建小窗）
pub fn start(app: tauri::AppHandle) {
    #[cfg(target_os = "windows")]
    {
        win::start(app);
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = app;
    }
}

#[tauri::command]
pub fn selection_popup_present(
    app: tauri::AppHandle,
    id: u64,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    pinned: bool,
) -> CmdResult<()> {
    #[cfg(target_os = "windows")]
    {
        return win::present(&app, id, x, y, width, height, pinned);
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, id, x, y, width, height, pinned);
        Ok(())
    }
}

/// 「交给我吧」后固定小窗：前端在可拖动区域禁用 / 启用鼠标拖动（按住标题移动窗口）
#[tauri::command]
pub fn selection_popup_drag_arm(armed: bool) -> CmdResult<()> {
    #[cfg(target_os = "windows")]
    {
        win::set_drag_armed(armed);
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = armed;
        Ok(())
    }
}

/// 固定态输入框获得焦点时临时允许激活小窗，键盘输入才能进到输入框
#[tauri::command]
pub fn selection_popup_focus(app: tauri::AppHandle) -> CmdResult<()> {
    #[cfg(target_os = "windows")]
    {
        return win::focus_pinned(&app);
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = app;
        Ok(())
    }
}

#[tauri::command]
pub fn selection_popup_hide(app: tauri::AppHandle) -> CmdResult<()> {
    #[cfg(target_os = "windows")]
    {
        let _ = app;
        win::hide();
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = app;
        Ok(())
    }
}

/// 小窗没有键盘焦点（WS_EX_NOACTIVATE），navigator.clipboard 会被拒绝，改由 Rust 写剪贴板。
#[tauri::command]
pub fn selection_popup_copy(text: String) -> CmdResult<()> {
    let mut clipboard = arboard::Clipboard::new().map_err(|err| err.to_string())?;
    clipboard.set_text(text).map_err(|err| err.to_string())
}

/// 把选中的原内容替换成译文：把译文放进剪贴板后向原前台窗口模拟 Ctrl+V，
/// 完成后再把用户原来的剪贴板内容恢复。
#[tauri::command]
pub async fn selection_popup_replace(text: String) -> CmdResult<bool> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(move || win::replace_selection(&text))
            .await
            .map_err(|err| err.to_string())?
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = text;
        Ok(false)
    }
}

#[cfg(target_os = "windows")]
mod win {
    use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU64, Ordering};
    use std::sync::mpsc::{self, Receiver, Sender};
    use std::sync::{LazyLock, Mutex, OnceLock};
    use std::time::{Duration, Instant};

    use tauri::{AppHandle, Emitter, Manager};
    use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
    use windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MONITOR_DEFAULTTONEAREST, MONITORINFO, MonitorFromPoint,
    };
    use windows::Win32::System::Com::{
        CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx,
    };
    use windows::Win32::System::DataExchange::{CountClipboardFormats, GetClipboardSequenceNumber};
    use windows::Win32::System::Threading::{
        OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
        QueryFullProcessImageNameW,
    };
    use windows::Win32::UI::Accessibility::{
        CUIAutomation, IUIAutomation, IUIAutomationElement, IUIAutomationTextPattern,
        UIA_TextPatternId,
    };
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, KEYBD_EVENT_FLAGS, KEYEVENTF_KEYUP, VK_C, VK_CONTROL, VK_ESCAPE, VK_MENU,
        VK_SHIFT, VK_V, keybd_event,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        CallNextHookEx, DispatchMessageW, GWL_EXSTYLE, GetClassNameW, GetForegroundWindow,
        GetMessageW, GetWindowLongPtrW, GetWindowThreadProcessId, HWND_TOPMOST, IsWindow,
        KBDLLHOOKSTRUCT, LLKHF_INJECTED, MSG, MSLLHOOKSTRUCT, SW_HIDE, SWP_NOACTIVATE,
        SWP_SHOWWINDOW, SetForegroundWindow, SetWindowLongPtrW, SetWindowPos, SetWindowsHookExW,
        ShowWindowAsync, TranslateMessage, UnhookWindowsHookEx, WH_KEYBOARD_LL, WH_MOUSE_LL,
        WM_KEYDOWN, WM_LBUTTONDOWN, WM_LBUTTONUP, WM_MOUSEMOVE, WM_SYSKEYDOWN, WS_EX_NOACTIVATE,
        WS_EX_TOOLWINDOW,
    };
    use windows::core::PWSTR;

    use super::super::CmdResult;
    use super::{
        MAX_SELECTION_CHARS, POPUP_CLOSE_EVENT, POPUP_LABEL, SELECTION_EVENT, SelectionPayload,
    };

    /// 小窗句柄（隐藏窗口常驻，显示/隐藏只切原生可见性，不销毁 WebView）
    static POPUP_HWND: AtomicIsize = AtomicIsize::new(0);
    static POPUP_VISIBLE: AtomicBool = AtomicBool::new(false);
    /// 点「交给我吧」后钉在某处：忽略外部点击 / 按键，只按 Esc 关闭；可拖动
    static POPUP_PINNED: AtomicBool = AtomicBool::new(false);
    /// 鼠标当前停在可拖动区域（前端鼠标进入标题栏时置位），按下左键即可拖动窗口
    static DRAG_ARMED: AtomicBool = AtomicBool::new(false);
    static DRAG_ACTIVE: AtomicBool = AtomicBool::new(false);
    static DRAG_LAST: Mutex<(i32, i32)> = Mutex::new((0, 0));
    static APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();
    /// 小窗当前屏幕矩形（物理像素），钩子用来判断点击是否落在小窗里
    static POPUP_RECT: LazyLock<Mutex<Option<(i32, i32, i32, i32)>>> =
        LazyLock::new(|| Mutex::new(None));

    /// 每次鼠标按下 / 键盘按键 / 新选词都递增，用来丢弃过期的异步任务与迟到的 present
    static TASK_SEQ: AtomicU64 = AtomicU64::new(0);
    static TASK_TX: OnceLock<Sender<MouseTask>> = OnceLock::new();
    static MOUSE_STATE: LazyLock<Mutex<HookState>> =
        LazyLock::new(|| Mutex::new(HookState::default()));
    /// 最近一次划词所在的外部窗口句柄：点击小窗（未激活）后替换时据此确认目标窗口
    static TARGET_HWND: AtomicIsize = AtomicIsize::new(0);

    struct MouseTask {
        seq: u64,
        x: i32,
        y: i32,
        class: String,
    }

    #[derive(Default)]
    struct HookState {
        down_at: Option<Instant>,
        down_x: i32,
        down_y: i32,
        double_click: bool,
        last_up: Option<(Instant, i32, i32)>,
    }

    struct ForegroundInfo {
        hwnd: isize,
        class: String,
    }

    /// 剪贴板备份：文本 / 图片可无损恢复；若剪贴板是文件等无法恢复的格式则放弃操作
    enum ClipBackup {
        Empty,
        Text(String),
        Image(arboard::ImageData<'static>),
    }

    pub(super) fn start(app: AppHandle) {
        let _ = APP_HANDLE.set(app.clone());
        if let Err(err) = ensure_window(&app) {
            crate::logging!(
                error,
                crate::utils::logging::Type::Window,
                "Selection popup window failed: {err}"
            );
            return;
        }
        start_hooks(app);
    }

    fn ensure_window(app: &AppHandle) -> Result<(), String> {
        let window = tauri::WebviewWindowBuilder::new(
            app,
            POPUP_LABEL,
            tauri::WebviewUrl::App(POPUP_LABEL.into()),
        )
        .title("")
        .inner_size(340.0, 460.0)
        .resizable(false)
        .decorations(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .transparent(true)
        .shadow(false)
        .focused(false)
        .visible(false)
        .disable_drag_drop_handler()
        .build()
        .map_err(|err| err.to_string())?;

        let handle = window.hwnd().map_err(|err| err.to_string())?;
        let hwnd = HWND(handle.0);
        unsafe {
            let current = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let next = current | WS_EX_NOACTIVATE.0 as isize | WS_EX_TOOLWINDOW.0 as isize;
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, next);
        }
        POPUP_HWND.store(hwnd.0 as isize, Ordering::Relaxed);
        Ok(())
    }

    /// 无焦点显示小窗：不是当前窗口、不抢输入焦点，位置夹在当前屏幕工作区内。
    /// `width` / `height` 是前端按 devicePixelRatio 量出的物理像素。
    /// `pinned`（「交给我吧」固定态）时保持当前窗口位置，只按新尺寸调整并夹回工作区。
    pub(super) fn present(
        app: &AppHandle,
        id: u64,
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        pinned: bool,
    ) -> CmdResult<()> {
        if id != TASK_SEQ.load(Ordering::Relaxed) && !pinned {
            return Ok(());
        }
        let handle = app.clone();
        app.run_on_main_thread(move || {
            let Some(window) = handle.get_webview_window(POPUP_LABEL) else {
                return;
            };
            let Ok(hwnd) = window.hwnd() else {
                return;
            };
            let hwnd = HWND(hwnd.0);
            let point = POINT {
                x: x.round() as i32,
                y: y.round() as i32,
            };
            // 尺寸上限跟所在屏幕工作区走，不写死 640：175% / 200% 缩放的屏幕上
            // 卡片物理像素会超过 640，写死会把窗口右下截掉一截
            let work = work_area_for(point);
            let max_width = (work.right - work.left).max(160);
            let max_height = (work.bottom - work.top).max(80);
            let width = width.round().clamp(160.0, max_width as f64) as i32;
            let height = height.round().clamp(80.0, max_height as f64) as i32;
            let previous = if pinned && POPUP_VISIBLE.load(Ordering::Relaxed) {
                POPUP_RECT.lock().ok().and_then(|rect| *rect)
            } else {
                None
            };
            let (left, top) = match previous {
                Some((left, top, _, _)) => clamp_to_work_area(left, top, width, height),
                None => origin_for(point, width, height),
            };
            unsafe {
                let _ = SetWindowPos(
                    hwnd,
                    Some(HWND_TOPMOST),
                    left,
                    top,
                    width,
                    height,
                    SWP_NOACTIVATE | SWP_SHOWWINDOW,
                );
            }
            if let Ok(mut rect) = POPUP_RECT.lock() {
                *rect = Some((left, top, width, height));
            }
            POPUP_PINNED.store(pinned, Ordering::Relaxed);
            if !pinned {
                DRAG_ACTIVE.store(false, Ordering::Relaxed);
            }
            POPUP_VISIBLE.store(true, Ordering::Relaxed);
        })
        .map_err(|err| err.to_string())
    }

    /// 前端进入 / 离开可拖动区域（标题栏）时切换，按下后由低级鼠标钩子直接移动窗口
    pub(super) fn set_drag_armed(armed: bool) {
        DRAG_ARMED.store(armed, Ordering::Relaxed);
    }

    /// 暂时去掉 WS_EX_NOACTIVATE 并激活小窗，让固定态的追问输入框能接收键盘（关闭时恢复）
    pub(super) fn focus_pinned(app: &AppHandle) -> CmdResult<()> {
        if !POPUP_VISIBLE.load(Ordering::Relaxed) || !POPUP_PINNED.load(Ordering::Relaxed) {
            return Ok(());
        }
        let handle = app.clone();
        app.run_on_main_thread(move || {
            let Some(window) = handle.get_webview_window(POPUP_LABEL) else {
                return;
            };
            let Ok(hwnd) = window.hwnd() else {
                return;
            };
            let hwnd = HWND(hwnd.0);
            unsafe {
                let style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
                SetWindowLongPtrW(hwnd, GWL_EXSTYLE, style & !(WS_EX_NOACTIVATE.0 as isize));
            }
            let _ = window.set_focus();
        })
        .map_err(|err| err.to_string())
    }

    pub(super) fn hide() {
        let raw = POPUP_HWND.load(Ordering::Relaxed);
        POPUP_VISIBLE.store(false, Ordering::Relaxed);
        POPUP_PINNED.store(false, Ordering::Relaxed);
        DRAG_ACTIVE.store(false, Ordering::Relaxed);
        DRAG_ARMED.store(false, Ordering::Relaxed);
        if raw != 0 {
            unsafe {
                let hwnd = HWND(raw as *mut core::ffi::c_void);
                // 恢复不抢焦点样式，下次划词仍无焦点弹出
                let style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
                SetWindowLongPtrW(hwnd, GWL_EXSTYLE, style | WS_EX_NOACTIVATE.0 as isize);
                let _ = ShowWindowAsync(hwnd, SW_HIDE);
            }
        }
    }

    /// 按物理像素增量移动小窗并同步矩形（拖动路径：鼠标钩子线程直接调用）
    fn move_by(dx: i32, dy: i32) {
        if dx == 0 && dy == 0 {
            return;
        }
        let Ok(mut rect) = POPUP_RECT.lock() else {
            return;
        };
        let Some((left, top, width, height)) = *rect else {
            return;
        };
        let left = left + dx;
        let top = top + dy;
        let raw = POPUP_HWND.load(Ordering::Relaxed);
        if raw != 0 {
            unsafe {
                let _ = SetWindowPos(
                    HWND(raw as *mut core::ffi::c_void),
                    Some(HWND_TOPMOST),
                    left,
                    top,
                    width,
                    height,
                    SWP_NOACTIVATE | SWP_SHOWWINDOW,
                );
            }
        }
        *rect = Some((left, top, width, height));
    }

    fn work_area_for(point: POINT) -> RECT {
        unsafe {
            let monitor = MonitorFromPoint(point, MONITOR_DEFAULTTONEAREST);
            let mut info = MONITORINFO {
                cbSize: std::mem::size_of::<MONITORINFO>() as u32,
                ..Default::default()
            };
            if GetMonitorInfoW(monitor, &mut info).as_bool() {
                info.rcWork
            } else {
                RECT {
                    left: 0,
                    top: 0,
                    right: 1920,
                    bottom: 1080,
                }
            }
        }
    }

    /// 固定态改尺寸（翻译卡 → AI 面板）时保持原位置，只把窗口夹回所在屏幕工作区
    fn clamp_to_work_area(left: i32, top: i32, width: i32, height: i32) -> (i32, i32) {
        let work = work_area_for(POINT {
            x: left + width / 2,
            y: top + height / 2,
        });
        let max_left = (work.right - width - 6).max(work.left + 6);
        let max_top = (work.bottom - height - 6).max(work.top + 6);
        (
            left.clamp(work.left + 6, max_left),
            top.clamp(work.top + 6, max_top),
        )
    }

    fn origin_for(point: POINT, width: i32, height: i32) -> (i32, i32) {
        let work = work_area_for(point);
        let gap = 14;
        let mut left = point.x + gap;
        let mut top = point.y + gap + 6;
        if left + width > work.right - 6 {
            left = point.x - width - gap;
        }
        if left < work.left + 6 {
            left = work.left + 6;
        }
        if top + height > work.bottom - 6 {
            top = point.y - height - gap;
        }
        if top < work.top + 6 {
            top = work.top + 6;
        }
        (left, top)
    }

    fn is_inside_popup(point: POINT) -> bool {
        if !POPUP_VISIBLE.load(Ordering::Relaxed) {
            return false;
        }
        let Ok(rect) = POPUP_RECT.lock() else {
            return false;
        };
        match *rect {
            Some((left, top, width, height)) => {
                point.x >= left
                    && point.x <= left + width
                    && point.y >= top
                    && point.y <= top + height
            }
            None => false,
        }
    }

    fn start_hooks(app: AppHandle) {
        let (tx, rx) = mpsc::channel::<MouseTask>();
        let _ = TASK_TX.set(tx);
        std::thread::spawn(move || worker_loop(app, rx));
        std::thread::spawn(|| unsafe {
            let Ok(mouse) = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_hook), None, 0) else {
                return;
            };
            let Ok(keyboard) = SetWindowsHookExW(WH_KEYBOARD_LL, Some(keyboard_hook), None, 0)
            else {
                let _ = UnhookWindowsHookEx(mouse);
                return;
            };
            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
            let _ = UnhookWindowsHookEx(mouse);
            let _ = UnhookWindowsHookEx(keyboard);
        });
    }

    unsafe extern "system" fn mouse_hook(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        if code >= 0 {
            let message = wparam.0 as u32;
            if message == WM_LBUTTONDOWN || message == WM_LBUTTONUP || message == WM_MOUSEMOVE {
                let info = unsafe { &*(lparam.0 as *const MSLLHOOKSTRUCT) };
                if message == WM_LBUTTONDOWN {
                    on_mouse_down(info.pt);
                } else if message == WM_LBUTTONUP {
                    on_mouse_up(info.pt);
                } else {
                    on_mouse_move(info.pt);
                }
            }
        }
        unsafe { CallNextHookEx(None, code, wparam, lparam) }
    }

    unsafe extern "system" fn keyboard_hook(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        if code >= 0 {
            let message = wparam.0 as u32;
            if message == WM_KEYDOWN || message == WM_SYSKEYDOWN {
                let info = unsafe { &*(lparam.0 as *const KBDLLHOOKSTRUCT) };
                // 自己用 keybd_event 模拟的 Ctrl+C 不算用户输入，否则会把刚读到的结果作废
                if !info.flags.contains(LLKHF_INJECTED) {
                    if POPUP_PINNED.load(Ordering::Relaxed) {
                        // 固定态：用户继续在别处打字不收起，只有 Esc 关闭
                        if POPUP_VISIBLE.load(Ordering::Relaxed)
                            && info.vkCode == VK_ESCAPE.0 as u32
                        {
                            hide();
                            if let Some(app) = APP_HANDLE.get() {
                                if let Some(window) = app.get_webview_window(POPUP_LABEL) {
                                    let _ = window.emit(POPUP_CLOSE_EVENT, ());
                                }
                            }
                        }
                    } else {
                        // 用户开始敲键盘（含 Esc / 继续输入）：收起小窗并作废尚未弹出的结果
                        TASK_SEQ.fetch_add(1, Ordering::Relaxed);
                        if POPUP_VISIBLE.load(Ordering::Relaxed) {
                            hide();
                        }
                    }
                }
            }
        }
        unsafe { CallNextHookEx(None, code, wparam, lparam) }
    }

    fn on_mouse_down(point: POINT) {
        // 点在小窗内部（例如点复制按钮）：保持小窗、不当作新的划选手势；
        // 固定态下点在标题栏（前端 arm 的可拖动区域）则开始拖动窗口
        if is_inside_popup(point) {
            if POPUP_PINNED.load(Ordering::Relaxed) && DRAG_ARMED.load(Ordering::Relaxed) {
                if let Ok(mut last) = DRAG_LAST.lock() {
                    *last = (point.x, point.y);
                }
                DRAG_ACTIVE.store(true, Ordering::Relaxed);
            }
            return;
        }
        // 固定态（「交给我吧」AI 面板）：点外面不收起、也不开启新的划词任务
        if POPUP_PINNED.load(Ordering::Relaxed) {
            return;
        }
        if POPUP_VISIBLE.load(Ordering::Relaxed) {
            hide();
        }
        TASK_SEQ.fetch_add(1, Ordering::Relaxed);
        let Ok(mut state) = MOUSE_STATE.lock() else {
            return;
        };
        let now = Instant::now();
        let double = state
            .last_up
            .map(|(at, x, y)| {
                now.duration_since(at) <= Duration::from_millis(450)
                    && (point.x - x).abs() <= 6
                    && (point.y - y).abs() <= 6
            })
            .unwrap_or(false);
        state.down_at = Some(now);
        state.down_x = point.x;
        state.down_y = point.y;
        state.double_click = double;
    }

    fn on_mouse_move(point: POINT) {
        if !DRAG_ACTIVE.load(Ordering::Relaxed) {
            return;
        }
        let Ok(mut last) = DRAG_LAST.lock() else {
            return;
        };
        let dx = point.x - last.0;
        let dy = point.y - last.1;
        if dx == 0 && dy == 0 {
            return;
        }
        *last = (point.x, point.y);
        drop(last);
        move_by(dx, dy);
    }

    fn on_mouse_up(point: POINT) {
        if DRAG_ACTIVE.swap(false, Ordering::Relaxed) {
            return;
        }
        // 固定态：重新划选别的内容也不替换、不收起当前 AI 面板（只有 Esc / × 关闭）
        if POPUP_PINNED.load(Ordering::Relaxed) {
            return;
        }
        let Ok(mut state) = MOUSE_STATE.lock() else {
            return;
        };
        let now = Instant::now();
        let Some(down_at) = state.down_at.take() else {
            return;
        };
        let dx = point.x - state.down_x;
        let dy = point.y - state.down_y;
        let dragged =
            dx * dx + dy * dy >= 36 && now.duration_since(down_at) >= Duration::from_millis(30);
        let is_double = state.double_click;
        state.double_click = false;
        state.last_up = Some((now, point.x, point.y));
        drop(state);
        // Shift+点击扩选（常见于跨行选中）也算一次选区，不只看拖拽 / 双击
        let shift = (unsafe { GetAsyncKeyState(VK_SHIFT.0 as i32) } as u16 & 0x8000) != 0;

        if is_inside_popup(point) || !(dragged || is_double || shift) {
            return;
        }
        // 本应用窗口内的选区由前端弹窗处理，不走全局通道，避免重复弹两个。
        // 这里立即记下前台窗口（而不是等异步线程睡醒后再查），避免焦点刚变化就整次丢失。
        let Some(fg) = foreground_info() else {
            return;
        };
        TARGET_HWND.store(fg.hwnd, Ordering::Relaxed);
        let seq = TASK_SEQ.fetch_add(1, Ordering::Relaxed) + 1;
        if let Some(tx) = TASK_TX.get() {
            let _ = tx.send(MouseTask {
                seq,
                x: point.x,
                y: point.y,
                class: fg.class,
            });
        }
    }

    /// 当前前台窗口信息；如果前台是本进程（自己的页面 / IDE / 小窗）或取不到返回 None
    fn foreground_info() -> Option<ForegroundInfo> {
        unsafe {
            let hwnd = GetForegroundWindow();
            if hwnd.0.is_null() {
                return None;
            }
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut pid as *mut u32));
            if pid == std::process::id() {
                return None;
            }
            // 聊天客户端（含内置截屏遮罩）完全不接管：截图时在遮罩上拖选区域会被
            // 当成划词去模拟 Ctrl+C，打断截屏，还会把刚复制好的截图覆盖成旧剪贴板
            if is_chat_client(&process_exe_name(pid)) {
                return None;
            }
            let mut buf = [0u16; 128];
            let len = GetClassNameW(hwnd, &mut buf);
            let class = String::from_utf16_lossy(&buf[..len.max(0) as usize]);
            Some(ForegroundInfo {
                hwnd: hwnd.0 as isize,
                class,
            })
        }
    }

    /// 进程可执行文件名（小写，只留文件名）；取不到返回空串
    fn process_exe_name(pid: u32) -> String {
        unsafe {
            let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
                return String::new();
            };
            let mut buf = [0u16; 260];
            let mut len = buf.len() as u32;
            let ok = QueryFullProcessImageNameW(
                handle,
                PROCESS_NAME_WIN32,
                PWSTR(buf.as_mut_ptr()),
                &mut len,
            )
            .is_ok();
            let _ = CloseHandle(handle);
            if !ok {
                return String::new();
            }
            let path = String::from_utf16_lossy(&buf[..len as usize]);
            path.rsplit('\\')
                .next()
                .unwrap_or_default()
                .to_ascii_lowercase()
        }
    }

    /// 聊天 / 截屏类客户端不参与全局划词：它们的拖选既是选区也是截屏框选，误判后
    /// 模拟按键与恢复剪贴板会干扰截屏和复制
    fn is_chat_client(exe: &str) -> bool {
        matches!(
            exe,
            "weixin.exe"
                | "wechat.exe"
                | "wechatapp.exe"
                | "wechatappex.exe"
                | "qq.exe"
                | "tim.exe"
        )
    }

    fn worker_loop(app: AppHandle, rx: Receiver<MouseTask>) {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }
        let automation: Option<IUIAutomation> =
            unsafe { CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER).ok() };

        while let Ok(task) = rx.recv() {
            // 等选区在源程序里落定（双击 / 拖选松手后有些软件要几十毫秒才更新选区）
            std::thread::sleep(Duration::from_millis(85));
            if task.seq != TASK_SEQ.load(Ordering::Relaxed) {
                continue;
            }
            let Some(text) = read_selection(&automation, task.x, task.y, &task.class) else {
                continue;
            };
            if task.seq != TASK_SEQ.load(Ordering::Relaxed) {
                continue;
            }
            // 软换行 / 分页符（Word、表格等复制出来的多行）统一成换行
            let normalized = text.trim().replace(['\u{0b}', '\u{0c}'], "\n");
            // 超长选区截取前 MAX_SELECTION_CHARS 字仍弹窗（避免整文件撑爆 IPC 与模型上下文）
            let clipped: String = normalized.chars().take(MAX_SELECTION_CHARS).collect();
            let text = clipped.trim();
            // 换行 / 制表符是正常选区（多行可交给 AI 解释），只挡其余控制字符
            if text.is_empty()
                || text
                    .chars()
                    .any(|c| c.is_control() && !matches!(c, '\n' | '\r' | '\t'))
            {
                continue;
            }
            // 固定态（AI 面板展开）期间不接受新选区，避免把正在回答的面板替换掉
            if POPUP_PINNED.load(Ordering::Relaxed) {
                continue;
            }
            let payload = SelectionPayload {
                id: task.seq,
                text: text.to_string(),
                x: task.x as f64,
                y: task.y as f64,
            };
            if let Some(window) = app.get_webview_window(POPUP_LABEL) {
                let _ = window.emit(SELECTION_EVENT, payload);
            }
        }
    }

    fn read_selection(
        automation: &Option<IUIAutomation>,
        x: i32,
        y: i32,
        class: &str,
    ) -> Option<String> {
        if let Some(auto) = automation {
            // 部分浏览器 / Electron 应用选区更新晚于鼠标松开，给一次短暂重试
            for attempt in 0..2 {
                if attempt > 0 {
                    std::thread::sleep(Duration::from_millis(55));
                }
                if let Some(text) = uia_selection(auto, x, y) {
                    if !text.trim().is_empty() {
                        return Some(text);
                    }
                }
            }
        }
        clipboard_fallback(class)
    }

    /// 用 UI Automation 读当前聚焦控件（及鼠标位置控件）的文本选区，不碰剪贴板
    fn uia_selection(automation: &IUIAutomation, x: i32, y: i32) -> Option<String> {
        unsafe {
            if let Ok(focused) = automation.GetFocusedElement() {
                if let Some(text) = selected_from(&focused) {
                    return Some(text);
                }
                if let Some(text) = selected_from_ancestors(automation, &focused) {
                    return Some(text);
                }
            }
            if let Ok(element) = automation.ElementFromPoint(POINT { x, y }) {
                if let Some(text) = selected_from(&element) {
                    return Some(text);
                }
                if let Some(text) = selected_from_ancestors(automation, &element) {
                    return Some(text);
                }
            }
        }
        None
    }

    unsafe fn selected_from(element: &IUIAutomationElement) -> Option<String> {
        unsafe {
            let pattern = element
                .GetCurrentPatternAs::<IUIAutomationTextPattern>(UIA_TextPatternId)
                .ok()?;
            let ranges = pattern.GetSelection().ok()?;
            let count = ranges.Length().ok()?;
            let mut out = String::new();
            for index in 0..count.min(4) {
                let Ok(range) = ranges.GetElement(index) else {
                    continue;
                };
                let Ok(piece) = range.GetText(-1) else {
                    continue;
                };
                let text = String::from_utf16_lossy(&piece);
                if text.trim().is_empty() {
                    continue;
                }
                if !out.is_empty() {
                    out.push('\n');
                }
                out.push_str(&text);
            }
            let trimmed = out.trim();
            if trimmed.is_empty() {
                None
            } else {
                Some(trimmed.to_string())
            }
        }
    }

    unsafe fn selected_from_ancestors(
        automation: &IUIAutomation,
        element: &IUIAutomationElement,
    ) -> Option<String> {
        unsafe {
            let walker = automation.ControlViewWalker().ok()?;
            let mut current = element.clone();
            for _ in 0..4 {
                let Ok(parent) = walker.GetParentElement(&current) else {
                    break;
                };
                if let Some(text) = selected_from(&parent) {
                    return Some(text);
                }
                current = parent;
            }
        }
        None
    }

    /// 备份用户剪贴板：文本 / 图片可无损恢复；若剪贴板是文件等无法恢复的格式返回 None
    fn backup_clipboard(clipboard: &mut arboard::Clipboard) -> Option<ClipBackup> {
        if let Ok(text) = clipboard.get_text() {
            return Some(ClipBackup::Text(text));
        }
        if let Ok(image) = clipboard.get_image() {
            return Some(ClipBackup::Image(image));
        }
        if unsafe { CountClipboardFormats() } == 0 {
            return Some(ClipBackup::Empty);
        }
        None
    }

    fn restore_clipboard(clipboard: &mut arboard::Clipboard, backup: ClipBackup) {
        match backup {
            ClipBackup::Empty => {
                let _ = clipboard.clear();
            }
            ClipBackup::Text(text) => {
                let _ = clipboard.set_text(text);
            }
            ClipBackup::Image(image) => {
                let _ = clipboard.set_image(image);
            }
        }
    }

    fn send_ctrl_key(vk: u16) {
        unsafe {
            keybd_event(VK_CONTROL.0 as u8, 0, KEYBD_EVENT_FLAGS(0), 0);
            keybd_event(vk as u8, 0, KEYBD_EVENT_FLAGS(0), 0);
            keybd_event(vk as u8, 0, KEYEVENTF_KEYUP, 0);
            keybd_event(VK_CONTROL.0 as u8, 0, KEYEVENTF_KEYUP, 0);
        }
    }

    fn clipboard_fallback(class: &str) -> Option<String> {
        // 终端里 Ctrl+C 是中断进程，文件管理器里会复制文件：这些前台窗口绝不模拟按键
        if !copy_safe_class(class) || copy_blocked_modifiers() {
            return None;
        }
        let mut clipboard = arboard::Clipboard::new().ok()?;
        // 剪贴板里原本是文本 / 图片 / 空：能恢复；文件等格式恢复不了，宁可这次不翻
        let backup = backup_clipboard(&mut clipboard)?;
        let seq_before = unsafe { GetClipboardSequenceNumber() };

        crate::cmd::clipboard::suppress_capture_for(Duration::from_millis(800));
        send_ctrl_key(VK_C.0);
        // 用剪贴板序号判断是否复制成功：连续两次选同一个词时文本不变，靠比较文本会漏判；
        // 同时把等待放宽到 520ms，慢应用也能读到
        let deadline = Instant::now() + Duration::from_millis(520);
        let mut captured: Option<String> = None;
        let mut captured_seq = 0u32;
        loop {
            std::thread::sleep(Duration::from_millis(15));
            let seq = unsafe { GetClipboardSequenceNumber() };
            if seq != seq_before {
                if let Ok(text) = clipboard.get_text() {
                    if !text.is_empty() {
                        captured_seq = seq;
                        captured = Some(text);
                        break;
                    }
                }
            }
            if Instant::now() >= deadline {
                break;
            }
        }
        // 只有剪贴板仍是这次模拟复制的结果才恢复；期间变了（用户自己按了 Ctrl+C、
        // 或别处写进了截图等非文本内容）就保留新内容，绝不拿旧备份覆盖回去
        if captured.is_some() && unsafe { GetClipboardSequenceNumber() } == captured_seq {
            restore_clipboard(&mut clipboard, backup);
        }
        crate::cmd::clipboard::suppress_capture_for(Duration::from_millis(450));
        captured
    }

    fn copy_safe_class(class: &str) -> bool {
        !matches!(
            class,
            "CabinetWClass"
                | "ExploreWClass"
                | "Progman"
                | "WorkerW"
                | "Shell_TrayWnd"
                | "ConsoleWindowClass"
                | "CASCADIA_HOSTING_WINDOW_CLASS"
                | "mintty"
                | "PuTTY"
                | "Vim"
                | "nvim"
        )
    }

    /// Ctrl / Alt 按下时不模拟按键（避免与用户快捷键冲突）；Shift 允许保留，
    /// 这样 Shift+点击 / Shift+方向键选区也能触发
    fn copy_blocked_modifiers() -> bool {
        let keys = [VK_CONTROL.0 as i32, VK_MENU.0 as i32];
        keys.iter()
            .any(|key| (unsafe { GetAsyncKeyState(*key) } as u16 & 0x8000) != 0)
    }

    /// 点击小窗（无激活窗口）后确认真正要写入的目标窗口仍是刚才划词的那个外部窗口
    fn ensure_target_foreground() -> Option<HWND> {
        unsafe {
            let saved = TARGET_HWND.load(Ordering::Relaxed);
            let saved_hwnd = if saved != 0 {
                HWND(saved as *mut core::ffi::c_void)
            } else {
                HWND::default()
            };
            if saved != 0 && !IsWindow(Some(saved_hwnd)).as_bool() {
                return None;
            }
            let mut fg = GetForegroundWindow();
            if fg.0.is_null() {
                return None;
            }
            let mut pid = 0u32;
            GetWindowThreadProcessId(fg, Some(&mut pid));
            let ours = pid == std::process::id();
            // 焦点变成自己的小窗 / 已被用户切到别的窗口：尝试把焦点还给原目标窗口
            if ours || (saved != 0 && fg.0 as isize != saved) {
                if saved == 0 {
                    return None;
                }
                let _ = SetForegroundWindow(saved_hwnd);
                std::thread::sleep(Duration::from_millis(50));
                fg = GetForegroundWindow();
                if fg.0.is_null() {
                    return None;
                }
                let mut pid2 = 0u32;
                GetWindowThreadProcessId(fg, Some(&mut pid2));
                if pid2 == std::process::id() {
                    return None;
                }
                if saved != 0 && fg.0 as isize != saved {
                    return None;
                }
            }
            Some(fg)
        }
    }

    /// 替换选区：把译文写入剪贴板后向原目标窗口模拟 Ctrl+V，稍后恢复原剪贴板
    pub(super) fn replace_selection(text: &str) -> Result<bool, String> {
        if text.is_empty() || text.chars().count() > 2000 {
            return Ok(false);
        }
        if ensure_target_foreground().is_none() {
            return Ok(false);
        }
        let mut clipboard = arboard::Clipboard::new().map_err(|err| err.to_string())?;
        let Some(backup) = backup_clipboard(&mut clipboard) else {
            return Ok(false);
        };
        clipboard
            .set_text(text.to_string())
            .map_err(|err| err.to_string())?;
        let set_seq = unsafe { GetClipboardSequenceNumber() };
        drop(clipboard);

        crate::cmd::clipboard::suppress_capture_for(Duration::from_millis(900));
        send_ctrl_key(VK_V.0);
        // 等目标应用取走剪贴板内容后再恢复，避免恢复太快让粘贴拿到旧内容；
        // 期间剪贴板被改过（用户又复制了别的）就不恢复，别覆盖新内容
        std::thread::sleep(Duration::from_millis(240));
        if unsafe { GetClipboardSequenceNumber() } == set_seq {
            if let Ok(mut clipboard) = arboard::Clipboard::new() {
                restore_clipboard(&mut clipboard, backup);
            }
        }
        crate::cmd::clipboard::suppress_capture_for(Duration::from_millis(400));
        Ok(true)
    }
}
