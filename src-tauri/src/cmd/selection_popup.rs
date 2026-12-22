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
) -> CmdResult<()> {
    #[cfg(target_os = "windows")]
    {
        return win::present(&app, id, x, y, width, height);
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, id, x, y, width, height);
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

#[cfg(target_os = "windows")]
mod win {
    use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU64, Ordering};
    use std::sync::mpsc::{self, Receiver, Sender};
    use std::sync::{LazyLock, Mutex, OnceLock};
    use std::time::{Duration, Instant};

    use tauri::{AppHandle, Emitter, Manager};
    use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
    use windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MONITOR_DEFAULTTONEAREST, MONITORINFO, MonitorFromPoint,
    };
    use windows::Win32::System::Com::{
        CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx,
    };
    use windows::Win32::UI::Accessibility::{
        CUIAutomation, IUIAutomation, IUIAutomationElement, IUIAutomationTextPattern,
        UIA_TextPatternId,
    };
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, KEYBD_EVENT_FLAGS, KEYEVENTF_KEYUP, VK_C, VK_CONTROL, VK_MENU, VK_SHIFT,
        keybd_event,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        CallNextHookEx, DispatchMessageW, GWL_EXSTYLE, GetClassNameW, GetForegroundWindow,
        GetMessageW, GetWindowLongPtrW, GetWindowThreadProcessId, HWND_TOPMOST, KBDLLHOOKSTRUCT,
        LLKHF_INJECTED, MSG, MSLLHOOKSTRUCT, SW_HIDE, SWP_NOACTIVATE, SWP_SHOWWINDOW,
        SetWindowLongPtrW, SetWindowPos, SetWindowsHookExW, ShowWindowAsync, TranslateMessage,
        UnhookWindowsHookEx, WH_KEYBOARD_LL, WH_MOUSE_LL, WM_KEYDOWN, WM_LBUTTONDOWN, WM_LBUTTONUP,
        WM_SYSKEYDOWN, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
    };

    use super::super::CmdResult;
    use super::{POPUP_LABEL, SELECTION_EVENT, SelectionPayload};

    /// 小窗句柄（隐藏窗口常驻，显示/隐藏只切原生可见性，不销毁 WebView）
    static POPUP_HWND: AtomicIsize = AtomicIsize::new(0);
    static POPUP_VISIBLE: AtomicBool = AtomicBool::new(false);
    /// 小窗当前屏幕矩形（物理像素），钩子用来判断点击是否落在小窗里
    static POPUP_RECT: LazyLock<Mutex<Option<(i32, i32, i32, i32)>>> =
        LazyLock::new(|| Mutex::new(None));

    /// 每次鼠标按下 / 键盘按键 / 新选词都递增，用来丢弃过期的异步任务与迟到的 present
    static TASK_SEQ: AtomicU64 = AtomicU64::new(0);
    static TASK_TX: OnceLock<Sender<MouseTask>> = OnceLock::new();
    static MOUSE_STATE: LazyLock<Mutex<HookState>> =
        LazyLock::new(|| Mutex::new(HookState::default()));

    struct MouseTask {
        seq: u64,
        x: i32,
        y: i32,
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
        class: String,
    }

    pub(super) fn start(app: AppHandle) {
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

    /// 无焦点显示小窗：不是当前窗口、不抢输入焦点，位置夹在当前屏幕工作区内
    pub(super) fn present(
        app: &AppHandle,
        id: u64,
        x: f64,
        y: f64,
        width: f64,
        height: f64,
    ) -> CmdResult<()> {
        if id != TASK_SEQ.load(Ordering::Relaxed) {
            return Ok(());
        }
        let width = width.round().clamp(160.0, 640.0) as i32;
        let height = height.round().clamp(80.0, 640.0) as i32;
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
            let (left, top) = origin_for(point, width, height);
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
            POPUP_VISIBLE.store(true, Ordering::Relaxed);
        })
        .map_err(|err| err.to_string())
    }

    pub(super) fn hide() {
        let raw = POPUP_HWND.load(Ordering::Relaxed);
        POPUP_VISIBLE.store(false, Ordering::Relaxed);
        if raw != 0 {
            unsafe {
                let _ = ShowWindowAsync(HWND(raw as *mut core::ffi::c_void), SW_HIDE);
            }
        }
    }

    fn origin_for(point: POINT, width: i32, height: i32) -> (i32, i32) {
        unsafe {
            let monitor = MonitorFromPoint(point, MONITOR_DEFAULTTONEAREST);
            let mut info = MONITORINFO {
                cbSize: std::mem::size_of::<MONITORINFO>() as u32,
                ..Default::default()
            };
            let work = if GetMonitorInfoW(monitor, &mut info).as_bool() {
                info.rcWork
            } else {
                RECT {
                    left: 0,
                    top: 0,
                    right: 1920,
                    bottom: 1080,
                }
            };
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
            if message == WM_LBUTTONDOWN || message == WM_LBUTTONUP {
                let info = unsafe { &*(lparam.0 as *const MSLLHOOKSTRUCT) };
                if message == WM_LBUTTONDOWN {
                    on_mouse_down(info.pt);
                } else {
                    on_mouse_up(info.pt);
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
                    // 用户开始敲键盘（含 Esc / 继续输入）：收起小窗并作废尚未弹出的结果
                    TASK_SEQ.fetch_add(1, Ordering::Relaxed);
                    if POPUP_VISIBLE.load(Ordering::Relaxed) {
                        hide();
                    }
                }
            }
        }
        unsafe { CallNextHookEx(None, code, wparam, lparam) }
    }

    fn on_mouse_down(point: POINT) {
        // 点在小窗内部（例如点复制按钮）：保持小窗、不当作新的划选手势
        if is_inside_popup(point) {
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

    fn on_mouse_up(point: POINT) {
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

        if is_inside_popup(point) || !(dragged || is_double) {
            return;
        }
        // 本应用窗口内的选区由前端弹窗处理，不走全局通道，避免重复弹两个
        if foreground_info().is_none() {
            return;
        }
        let seq = TASK_SEQ.fetch_add(1, Ordering::Relaxed) + 1;
        if let Some(tx) = TASK_TX.get() {
            let _ = tx.send(MouseTask {
                seq,
                x: point.x,
                y: point.y,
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
            let mut buf = [0u16; 128];
            let len = GetClassNameW(hwnd, &mut buf);
            let class = String::from_utf16_lossy(&buf[..len.max(0) as usize]);
            Some(ForegroundInfo { class })
        }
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
            let Some(fg) = foreground_info() else {
                continue;
            };
            let Some(text) = read_selection(&automation, task.x, task.y, &fg) else {
                continue;
            };
            if task.seq != TASK_SEQ.load(Ordering::Relaxed) {
                continue;
            }
            let text = text.trim();
            let char_count = text.chars().count();
            if text.is_empty() || char_count > 48 || text.chars().any(|c| c.is_control()) {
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
        fg: &ForegroundInfo,
    ) -> Option<String> {
        if let Some(auto) = automation {
            if let Some(text) = uia_selection(auto, x, y) {
                if !text.trim().is_empty() {
                    return Some(text);
                }
            }
        }
        clipboard_fallback(fg)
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

    fn clipboard_fallback(fg: &ForegroundInfo) -> Option<String> {
        // 终端里 Ctrl+C 是中断进程，文件管理器里会复制文件：这些前台窗口绝不模拟按键
        if !copy_safe_class(&fg.class) || !modifiers_clear() {
            return None;
        }
        // 只有剪贴板里原本是文本（或空文本）才敢临时借用：非文本内容（文件/图片）
        // 用 arboard 恢复不了，宁可这次不翻也不能弄丢用户剪贴板。
        let mut clipboard = arboard::Clipboard::new().ok()?;
        let previous = clipboard.get_text().ok()?;

        crate::cmd::clipboard::suppress_capture_for(Duration::from_millis(700));
        unsafe {
            keybd_event(VK_CONTROL.0 as u8, 0, KEYBD_EVENT_FLAGS(0), 0);
            keybd_event(VK_C.0 as u8, 0, KEYBD_EVENT_FLAGS(0), 0);
            keybd_event(VK_C.0 as u8, 0, KEYEVENTF_KEYUP, 0);
            keybd_event(VK_CONTROL.0 as u8, 0, KEYEVENTF_KEYUP, 0);
        }
        let deadline = Instant::now() + Duration::from_millis(240);
        let mut captured: Option<String> = None;
        loop {
            std::thread::sleep(Duration::from_millis(12));
            if let Ok(text) = clipboard.get_text() {
                if text != previous && !text.is_empty() {
                    captured = Some(text);
                    break;
                }
            }
            if Instant::now() >= deadline {
                break;
            }
        }
        // 恢复原剪贴板文本，不让用户按一次选中就把剪贴板内容换掉
        if previous.is_empty() {
            let _ = clipboard.clear();
        } else {
            let _ = clipboard.set_text(previous);
        }
        crate::cmd::clipboard::suppress_capture_for(Duration::from_millis(400));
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

    fn modifiers_clear() -> bool {
        let keys = [VK_SHIFT.0 as i32, VK_MENU.0 as i32, VK_CONTROL.0 as i32];
        keys.iter()
            .all(|key| (unsafe { GetAsyncKeyState(*key) } as u16 & 0x8000) == 0)
    }
}
