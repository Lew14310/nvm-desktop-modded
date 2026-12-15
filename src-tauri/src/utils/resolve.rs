use crate::{
    config::{Config, DEFAULT_WINDOW_HEIGHT, DEFAULT_WINDOW_WIDTH, ISettingsResponse},
    core::{handle, tray},
    log_err, logging, logging_error,
    process::AsyncHandler,
    trace_err,
    utils::{logging::Type, migrate, server},
};
use anyhow::Result;
use dark_light::{Mode as SystemTheme, detect as detect_system_theme};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{Emitter, PhysicalPosition, Theme};

/// 托盘面板统一无边框
const DEFAULT_DECORATIONS: bool = false;

/// 面板尺寸的默认值统一由 `config::DEFAULT_WINDOW_WIDTH/HEIGHT` 提供
/// 面板与屏幕边缘的间距
const TRAY_PANEL_GAP: f64 = 8.0;
/// 失焦收起后，忽略紧接着的托盘点击，避免面板关不掉
const TOGGLE_GUARD_MS: u64 = 300;
/// 退场动画时长（毫秒），必须与 `src/styles/panel-motion.css` 里的过渡时间一致
const PANEL_HIDE_ANIM_MS: u64 = 220;
/// 面板显示时前端要播进场动画
pub const PANEL_SHOWN_EVENT: &str = "nvmd-panel-shown";
/// 设置被另一个进程（MCP）改过，界面该重拉了
pub const SETTINGS_CHANGED_EVENT: &str = "nvmd-settings-changed";
/// 面板即将隐藏，前端先播退场动画
pub const PANEL_LEAVING_EVENT: &str = "nvmd-panel-leaving";
/// 告诉前端面板唤起方式：true = 带顶部搜索栏与常用软件条。
/// 快捷键、托盘、再次启动现在统一显示搜索区，保留事件只为兼容前端旧逻辑。
pub const PANEL_MODE_EVENT: &str = "nvmd-panel-mode";
/// 顶部搜索区的高度（逻辑像素）：常用软件条 36 + 搜索栏 56 + 间隙 4，
/// 必须与前端 `.nvmd-favs` + `.nvmd-launcher` 的实际高度一致
const LAUNCHER_HEIGHT: f64 = 71.0;

static LAST_HIDDEN_MS: AtomicU64 = AtomicU64::new(0);
/// 退场动画正在播，防止重复触发导致窗口藏不掉
static HIDING: AtomicBool = AtomicBool::new(false);
/// 当前窗口是不是快捷键模式：设置页改窗口尺寸时要据此决定要不要补上搜索栏高度
static SHORTCUT_MODE: AtomicBool = AtomicBool::new(false);
/// 上次注册快捷键的失败原因，设置页会读出来提示"被占用"
static SHORTCUT_ERROR: Mutex<Option<String>> = Mutex::new(None);

/// 最近一次注册全局快捷键的失败信息；注册成功或关闭快捷键时为 None
pub fn shortcut_error() -> Option<String> {
    SHORTCUT_ERROR.lock().ok().and_then(|err| err.clone())
}

/// 当前窗口是不是带顶部搜索区（托盘与快捷键统一带）。
///
/// 前端拿它做显示时的对账：`nvmd-panel-mode` 事件是在窗口还藏着的时候发的，
/// WebView 若暂停了脚本执行就会错过，单靠事件会把上一次的搜索栏留在界面上。
pub fn shortcut_mode() -> bool {
    SHORTCUT_MODE.load(Ordering::Relaxed)
}

/// handle something when start app
pub fn resolve_setup_async() {
    AsyncHandler::spawn(|| async {
        logging!(
            info,
            Type::Setup,
            "Start executing asynchronous setup tasks..."
        );

        init_window().await;
        // 开机自启动：按设置同步系统注册状态（默认开启）
        logging_error!(Type::Setup, sync_autostart().await);
        // 全局快捷键：设置里的组合键，空串则不注册
        logging_error!(Type::Setup, register_shortcut().await);

        // Start the embedded server
        server::start_embed_server();
        // migrate
        migrate::init();
        // tary
        logging_error!(Type::Setup, tray::Tray::global().init().await);
        logging_error!(Type::Setup, tray::Tray::global().update_part().await);

        // 设置热更新：AI 从 MCP 改了 setting.json，界面不用重启就能看到
        watch_settings();
    });
}

/// 轮询 setting.json 的修改时间，一变就合进内存并通知界面重拉。
///
/// 用轮询而不是文件监听：三个平台行为一致，setting.json 只有几 KB，
/// 一次 metadata 大约几十微秒，比多引一个跨平台监听库划算。
/// 面板藏着的时候降到 5 秒一次——这时用户看不见界面，而唤出面板本身会
/// 立刻对一次账（`nvmd-panel-shown`），所以不会漏。
fn watch_settings() {
    AsyncHandler::spawn(|| async {
        loop {
            let visible = handle::Handle::global()
                .get_main_window()
                .and_then(|window| window.is_visible().ok())
                .unwrap_or(false);
            tokio::time::sleep(Duration::from_millis(if visible { 800 } else { 5000 })).await;

            let changed = crate::core::setting::refresh_from_disk().await;
            if changed {
                if let Some(window) = handle::Handle::global().get_main_window() {
                    let _ = window.emit(SETTINGS_CHANGED_EVENT, ());
                }
            }
        }
    });
}

pub async fn init_window() {
    #[cfg(target_os = "macos")]
    let _ = handle::Handle::app_handle().set_activation_policy(tauri::ActivationPolicy::Accessory);

    // 托盘面板常驻：启动即建窗并隐藏，点击托盘只做 show/hide，避免每次新建 WebView
    log_err!(create_window().await);
    hide_panel();
}

/// 面板是无边框自绘的，Alt+Space 拉出来的原生窗口菜单（还原/移动/大小…）既没用又挡视线。
/// 拦下 WM_SYSCOMMAND 里的 SC_KEYMENU，其余消息原样交回给原来的窗口过程。
#[cfg(target_os = "windows")]
fn block_native_window_menu(window: &tauri::WebviewWindow) {
    use std::sync::atomic::AtomicIsize;
    use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        CallWindowProcW, GWLP_WNDPROC, SC_KEYMENU, SetWindowLongPtrW, WM_SYSCOMMAND, WNDPROC,
    };

    static PREV_PROC: AtomicIsize = AtomicIsize::new(0);

    unsafe extern "system" fn hook(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        if msg == WM_SYSCOMMAND && (wparam.0 & 0xFFF0) == SC_KEYMENU as usize {
            return LRESULT(0);
        }
        let prev: WNDPROC = unsafe { std::mem::transmute(PREV_PROC.load(Ordering::Relaxed)) };
        unsafe { CallWindowProcW(prev, hwnd, msg, wparam, lparam) }
    }

    let Ok(handle) = window.hwnd() else {
        return;
    };
    let hwnd = HWND(handle.0);
    let prev = unsafe { SetWindowLongPtrW(hwnd, GWLP_WNDPROC, hook as *const () as isize) };
    if prev != 0 {
        PREV_PROC.store(prev, Ordering::Relaxed);
    }
}

/// create main window
pub async fn create_window() -> Result<()> {
    logging!(
        info,
        Type::Window,
        true,
        "Start creating and displaying the main window."
    );
    /*
         https://api.wetab.link/api/wallpaper/video-list?
         https://api.wetab.link/api/wallpaper/video-list?pageNo=1

         https://api.wetab.link/api/wallpaper/list?client=mobile&tag=nature
         https://api.wetab.link/api/wallpaper/list?client=mobile&tag=architecture
         https://api.wetab.link/api/wallpaper/list?client=mobile&tag=animals
         https://api.wetab.link/api/wallpaper/list?client=mobile&tag=travel
         https://api.wetab.link/api/wallpaper/list?client=mobile&tag=food-drink
         https://api.wetab.link/api/wallpaper/list?client=mobile&tag=anime
    */

    let app_handle = handle::Handle::app_handle();

    if let Some(window) = handle::Handle::global().get_main_window() {
        logging!(
            info,
            Type::Window,
            true,
            "The main window already exists, the existing window will be displayed."
        );

        #[cfg(target_os = "macos")]
        let _ = app_handle.set_dock_visibility(false);

        // 面板顶部常驻搜索栏，显示前按带搜索栏的尺寸摆好
        let _ = apply_panel_mode(&window, true).await;
        trace_err!(window.show(), "set win visible");
        trace_err!(window.set_focus(), "set win focus");
        let _ = window.emit(PANEL_MODE_EVENT, true);
        let _ = window.emit(PANEL_SHOWN_EVENT, ());
        return Ok(());
    }

    let settings = Config::settings().await.data_arc().into_response();
    let initial_theme_mode = match settings.theme.as_deref() {
        Some("dark") => "dark",
        Some("light") => "light",
        _ => "system",
    };

    let system_theme = detect_system_theme().ok();
    let resolved_theme = match initial_theme_mode {
        "dark" => Some(Theme::Dark),
        "light" => Some(Theme::Light),
        _ => match system_theme {
            Some(SystemTheme::Dark) => Some(Theme::Dark),
            Some(SystemTheme::Light) | Some(SystemTheme::Unspecified) | None => Some(Theme::Light),
        },
    };

    let initial_theme_str = match resolved_theme {
        Some(Theme::Dark) => "dark",
        Some(Theme::Light) => "light",
        _ => "light",
    };

    // 面板尺寸来自设置；字段缺失（老配置没写）或手动改 settings.json 写入
    // 非法值时，统一回退到设置模块的默认尺寸
    let panel_width = settings
        .window_width
        .filter(|value| value.is_finite() && *value > 0.0)
        .unwrap_or(DEFAULT_WINDOW_WIDTH);
    let panel_height = settings
        .window_height
        .filter(|value| value.is_finite() && *value > 0.0)
        .unwrap_or(DEFAULT_WINDOW_HEIGHT);

    let initial_script = build_window_initial_script(settings, initial_theme_str);

    let mut builder = tauri::WebviewWindowBuilder::new(
        app_handle,
        "main",
        tauri::WebviewUrl::App("index.html".into()),
    )
    .title("NVM-Desktop")
    .fullscreen(false)
    .inner_size(panel_width, panel_height)
    .min_inner_size(panel_width, panel_height)
    .max_inner_size(panel_width, panel_height)
    .resizable(false)
    .decorations(DEFAULT_DECORATIONS)
    .skip_taskbar(true)
    .always_on_top(true)
    .transparent(true)
    // Windows 会给无边框窗口画 1px 系统边框（白线），关掉阴影可一并去掉
    .shadow(false)
    // WebView2 默认接管拖放，会吞掉前端的 HTML5 dragstart/drop；
    // 收藏夹和搜索源的拖拽排序都靠它，所以关掉原生处理器
    .disable_drag_drop_handler()
    // waiting `window-state` plugin ready, it'll show the window
    .visible(false)
    .initialization_script(&initial_script);

    if let Some(theme) = resolved_theme {
        builder = builder.theme(Some(theme));
    }

    match builder.build() {
        Ok(window) => {
            logging!(
                info,
                Type::Window,
                true,
                "The main window instance was created successfully."
            );

            // 拦掉 Alt+Space 的原生窗口菜单
            #[cfg(target_os = "windows")]
            block_native_window_menu(&window);

            // The webview paints no background at all: the bare desktop shows
            // through every gap and only the panels carry a tint.
            #[cfg(all(debug_assertions, not(feature = "e2e")))]
            if std::env::var_os("NVMD_DEVTOOLS").is_some() {
                // Opening the inspector takes focus away from the panel, which
                // would hide it on blur while debugging.
                window.open_devtools();
            }
        }
        Err(err) => {
            logging!(
                error,
                Type::Window,
                true,
                "Main window build failed: {}",
                err
            );
        }
    }

    Ok(())
}

fn build_window_initial_script(settings: ISettingsResponse, resolved_theme: &str) -> String {
    let settings_json = serde_json::to_string(&settings).unwrap_or_default();
    let script = r##"
        if (sessionStorage.getItem('__NVMD_INITIAL__') === null) {
            sessionStorage.setItem('__NVMD_INITIAL__', 'no');
        }
    "##;
    format!(
        r##"
		window.__NVMD_INITIAL_SETTINGS__ = {settings_json};
        window.__NVMD_INITIAL_THEME__ = "{resolved_theme}";

        {script}
        "##,
        settings_json = settings_json,
        resolved_theme = resolved_theme,
        script = script,
    )
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

/// 隐藏托盘面板，并记录时间用于抵消「失焦 + 点击托盘」的重复触发。
///
/// 不是立刻 hide：先让前端播完退场动画，窗口再消失，避免「啪」一下消失。
pub fn hide_panel() {
    let Some(window) = handle::Handle::global().get_main_window() else {
        return;
    };
    if !window.is_visible().unwrap_or(false) || HIDING.swap(true, Ordering::Relaxed) {
        return;
    }

    LAST_HIDDEN_MS.store(now_ms(), Ordering::Relaxed);
    let _ = window.emit(PANEL_LEAVING_EVENT, ());

    AsyncHandler::spawn(|| async {
        tokio::time::sleep(Duration::from_millis(PANEL_HIDE_ANIM_MS)).await;
        if let Some(window) = handle::Handle::global().get_main_window() {
            let _ = window.hide();
        }
        HIDING.store(false, Ordering::Relaxed);
    });
}

/// 面板失焦即收起，点击窗口外部就会隐藏。devtools 是独立窗口，打开后会抢走焦点，
/// 所以调试时用 `NVMD_DEVTOOLS=1` 启动：它同时让收起逻辑退让，面板才不会一调试就消失。
pub fn should_hide_on_blur() -> bool {
    std::env::var_os("NVMD_DEVTOOLS").is_none()
}

/// 左键或右键点击托盘图标：切换面板显示，并贴到图标所在屏幕的任务栏上沿
pub async fn toggle_panel(anchor: PhysicalPosition<f64>) -> Result<()> {
    let app_handle = handle::Handle::app_handle();

    if handle::Handle::global().get_main_window().is_none() {
        create_window().await?;
    }

    let Some(window) = handle::Handle::global().get_main_window() else {
        return Ok(());
    };

    if window.is_visible().unwrap_or(false) {
        hide_panel();
        return Ok(());
    }

    // 点击托盘会先让窗口失焦（已经 hide），此时再 show 会导致面板关不掉
    if now_ms().saturating_sub(LAST_HIDDEN_MS.load(Ordering::Relaxed)) < TOGGLE_GUARD_MS {
        return Ok(());
    }

    // 托盘唤起也带上顶部搜索栏与常用软件条，高度统一加 LAUNCHER_HEIGHT
    let size = apply_panel_mode(&window, true).await?;
    // show 之前先送模式，前端摆好布局再露面，避免闪一帧旧状态
    let _ = window.emit(PANEL_MODE_EVENT, true);

    if let Some(monitor) = app_handle
        .monitor_from_point(anchor.x, anchor.y)?
        .or(app_handle.primary_monitor()?)
    {
        position_panel(&window, &monitor, anchor, &size)?;
    }

    HIDING.store(false, Ordering::Relaxed);
    window.show()?;
    window.set_focus()?;
    let _ = window.emit(PANEL_SHOWN_EVENT, ());
    Ok(())
}

/// 快捷键唤起：复用托盘开关逻辑，但把面板摆到屏幕水平居中、垂直偏中下
pub async fn toggle_panel_centered() -> Result<()> {
    let app_handle = handle::Handle::app_handle();

    if handle::Handle::global().get_main_window().is_none() {
        create_window().await?;
    }

    let Some(window) = handle::Handle::global().get_main_window() else {
        return Ok(());
    };

    if window.is_visible().unwrap_or(false) {
        hide_panel();
        return Ok(());
    }

    if now_ms().saturating_sub(LAST_HIDDEN_MS.load(Ordering::Relaxed)) < TOGGLE_GUARD_MS {
        return Ok(());
    }

    // 快捷键模式：在用户设置的高度之上再加一条搜索栏高度
    let size = apply_panel_mode(&window, true).await?;
    let _ = window.emit(PANEL_MODE_EVENT, true);

    // 快捷键可能在任何屏幕上触发，跟着鼠标走
    let cursor = app_handle
        .cursor_position()
        .unwrap_or(PhysicalPosition::new(0.0, 0.0));

    if let Some(monitor) = app_handle
        .monitor_from_point(cursor.x, cursor.y)?
        .or(app_handle.primary_monitor()?)
    {
        position_panel_centered(&window, &monitor, &size)?;
    }

    HIDING.store(false, Ordering::Relaxed);
    window.show()?;
    window.set_focus()?;
    let _ = window.emit(PANEL_SHOWN_EVENT, ());
    Ok(())
}

/// 按唤起方式调整窗口高度：现在统一带顶部搜索区，在设置值之上加 LAUNCHER_HEIGHT。
/// min/max 必须一起放开，否则创建窗口时锁死的上限会把 set_size 拉回去。
/// 返回算好的逻辑尺寸给定位函数用——set_size 后立刻读 inner_size 不保证拿到新值。
pub async fn apply_panel_mode(
    window: &tauri::WebviewWindow,
    shortcut: bool,
) -> Result<tauri::LogicalSize<f64>> {    let settings = Config::settings().await.data_arc().into_response();
    let width = settings
        .window_width
        .filter(|value| value.is_finite() && *value > 0.0)
        .unwrap_or(DEFAULT_WINDOW_WIDTH);
    let base_height = settings
        .window_height
        .filter(|value| value.is_finite() && *value > 0.0)
        .unwrap_or(DEFAULT_WINDOW_HEIGHT);
    let height = base_height + if shortcut { LAUNCHER_HEIGHT } else { 0.0 };

    SHORTCUT_MODE.store(shortcut, Ordering::Relaxed);
    let size = tauri::LogicalSize::new(width, height);
    window.set_min_size(Some(size))?;
    window.set_max_size(Some(size))?;
    window.set_size(size)?;
    Ok(size)
}

/// 水平居中，垂直让面板中心落在工作区约 62% 高度处（偏中下）
fn position_panel_centered(
    window: &tauri::WebviewWindow,
    monitor: &tauri::Monitor,
    size: &tauri::LogicalSize<f64>,
) -> Result<()> {
    let scale = monitor.scale_factor();
    let work = monitor.work_area();

    let left = work.position.x as f64 / scale;
    let right = (work.position.x as f64 + work.size.width as f64) / scale;
    let top = work.position.y as f64 / scale;
    let bottom = (work.position.y as f64 + work.size.height as f64) / scale;

    let width = size.width;
    let height = size.height;

    let x = ((left + right) / 2.0 - width / 2.0).clamp(
        left + TRAY_PANEL_GAP,
        (right - width - TRAY_PANEL_GAP).max(left + TRAY_PANEL_GAP),
    );
    let center_y = top + (bottom - top) * 0.62;
    let y = (center_y - height / 2.0).clamp(
        top + TRAY_PANEL_GAP,
        (bottom - height - TRAY_PANEL_GAP).max(top + TRAY_PANEL_GAP),
    );

    window.set_position(tauri::LogicalPosition::new(x, y))?;
    Ok(())
}

/// 路径是不是 cargo 的构建产物（`target/debug`、`target/release`）。
fn is_dev_path(path: &str) -> bool {
    let path = path.replace('\\', "/").to_ascii_lowercase();
    path.contains("/target/debug/") || path.contains("/target/release/")
}

/// 当前跑的是不是开发构建（cargo 出来的 `target/debug|release`）。
///
/// 这类构建的页面来自 vite dev server（http://localhost:1420），开机时没有服务器，
/// 只会得到一个控制台窗口 + “网页无法展示”；而且 debug 版本身是控制台子系统，
/// 弹黑框也是它。所以开发构建一律不写系统自启动。
fn is_dev_build() -> bool {
    if cfg!(debug_assertions) {
        return true;
    }
    std::env::current_exe()
        .map(|exe| is_dev_path(&exe.to_string_lossy()))
        .unwrap_or(false)
}

/// 注册表里的自启动命令是不是指向开发构建。
///
/// 只清理这一类历史条目：无脑 `disable()` 会把同一台机器上正式版注册的
/// 开机启动也一起关掉，用户下次打开正式版才又被注册回来。
#[cfg(windows)]
fn autostart_targets_dev_build(app_name: &str) -> bool {
    use windows_registry::{CURRENT_USER, LOCAL_MACHINE};

    const RUN_KEY: &str = r"SOFTWARE\Microsoft\Windows\CurrentVersion\Run";
    for root in [LOCAL_MACHINE, CURRENT_USER] {
        let Ok(key) = root.open(RUN_KEY) else { continue };
        let Ok(command) = key.get_string(app_name) else {
            continue;
        };
        if is_dev_path(&command) {
            return true;
        }
    }
    false
}

#[cfg(not(windows))]
fn autostart_targets_dev_build(_app_name: &str) -> bool {
    false
}

/// 按当前设置同步系统开机自启动注册状态。
/// 只在状态与期望不一致时改动，避免每次启动都重写注册表/launchd。
pub async fn sync_autostart() -> Result<()> {
    use tauri_plugin_autostart::ManagerExt;

    let enabled = Config::settings().await.data_arc().get_enable_autostart();
    // Headless (MCP) runs cannot touch the OS autostart entry; the saved value
    // is applied by `sync_autostart` on the next GUI launch.
    let Some(app_handle) = handle::Handle::try_app_handle() else {
        logging!(info, Type::Setup, "Autostart saved, applies on next launch");
        return Ok(());
    };
    let manager = app_handle.autolaunch();

    // 旧版本会把开发构建的路径写进注册表（HKLM 的 Run），开机就变成
    // 黑框 + 网页无法展示。这里不注册，并把历史遗留的条目清掉。
    if is_dev_build() {
        let app_name = app_handle.package_info().name.clone();
        if manager.is_enabled().unwrap_or(false) && autostart_targets_dev_build(&app_name) {
            match manager.disable() {
                Ok(()) => {
                    logging!(
                        info,
                        Type::Setup,
                        "Cleared stale autostart entry of dev build"
                    );
                }
                Err(error) => {
                    logging!(
                        warn,
                        Type::Setup,
                        "Failed to clear dev autostart entry: {error}"
                    );
                }
            }
        }
        return Ok(());
    }
    let current = manager.is_enabled().unwrap_or(false);
    if current == enabled {
        return Ok(());
    }
    if enabled {
        manager.enable()?;
        logging!(info, Type::Setup, "Autostart enabled");
    } else {
        manager.disable()?;
        logging!(info, Type::Setup, "Autostart disabled");
    }
    Ok(())
}

/// 读取设置并（重新）注册全局快捷键；空串表示关闭
pub async fn register_shortcut() -> Result<()> {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;

    let accelerator = Config::settings().await.data_arc().into_response().shortcut;
    let accelerator = accelerator
        .unwrap_or_else(|| crate::config::DEFAULT_SHORTCUT.into())
        .trim()
        .to_string();

    // Headless (MCP) runs have no Tauri context to bind a shortcut to. The value
    // is already persisted, so the GUI picks it up on the next launch.
    let Some(app_handle) = handle::Handle::try_app_handle() else {
        logging!(info, Type::Setup, "Shortcut saved, applies on next launch");
        return Ok(());
    };
    let manager = app_handle.global_shortcut();
    // 改绑前先清空，避免旧组合键残留
    let _ = manager.unregister_all();
    if accelerator.is_empty() {
        if let Ok(mut slot) = SHORTCUT_ERROR.lock() {
            *slot = None;
        }
        logging!(info, Type::Setup, "Global shortcut disabled");
        // unregister_all 把收藏夹的全局键也清了，这里补回来
        sync_launcher_shortcuts(app_handle);
        return Ok(());
    }

    let result = match manager.register(accelerator.as_str()) {
        Ok(()) => {
            if let Ok(mut slot) = SHORTCUT_ERROR.lock() {
                *slot = None;
            }
            logging!(
                info,
                Type::Setup,
                "Global shortcut registered: {accelerator}"
            );
            Ok(())
        }
        Err(err) => {
            // 被别的软件占用是最常见的原因，把原始错误留给设置页显示
            let message = format!("{accelerator}: {err}");
            if let Ok(mut slot) = SHORTCUT_ERROR.lock() {
                *slot = Some(message.clone());
            }
            logging!(error, Type::Setup, "Global shortcut failed: {message}");
            Err(anyhow::anyhow!(message))
        }
    };

    // 面板唤起键注册完（成功与否），再把收藏夹里那些全局键挂回去
    sync_launcher_shortcuts(app_handle);
    result
}

/// 把收藏夹的自定义快捷键重新挂到系统上；注册失败的只记日志，不打断流程。
fn sync_launcher_shortcuts(app_handle: &tauri::AppHandle) {
    let failed = crate::cmd::launcher::sync_global_shortcuts(app_handle);
    if !failed.is_empty() {
        logging!(
            warn,
            Type::Setup,
            "Launcher shortcuts not registered: {failed:?}"
        );
    }
}

/// 把面板摆到图标正上方：水平居中于图标，垂直贴住工作区下沿
fn position_panel(
    window: &tauri::WebviewWindow,
    monitor: &tauri::Monitor,
    anchor: PhysicalPosition<f64>,
    size: &tauri::LogicalSize<f64>,
) -> Result<()> {
    let scale = monitor.scale_factor();
    let work = monitor.work_area();

    let left = work.position.x as f64 / scale;
    let right = (work.position.x as f64 + work.size.width as f64) / scale;
    let top = work.position.y as f64 / scale;
    let bottom = (work.position.y as f64 + work.size.height as f64) / scale;

    // 尺寸由调用方算好传进来：set_size 之后立刻读 inner_size 可能是旧值
    let width = size.width;
    let height = size.height;

    let min_x = left + TRAY_PANEL_GAP;
    let max_x = (right - width - TRAY_PANEL_GAP).max(min_x);
    let x = (anchor.x / scale - width / 2.0).clamp(min_x, max_x);

    // Windows/Linux 任务栏在底部，向上探出；macOS 图标在菜单栏，只能向下展开
    #[cfg(target_os = "macos")]
    let y = (top + anchor.y / scale + TRAY_PANEL_GAP).min(bottom - height - TRAY_PANEL_GAP);
    #[cfg(not(target_os = "macos"))]
    let y = (bottom - height - TRAY_PANEL_GAP).max(top + TRAY_PANEL_GAP);

    window.set_position(tauri::LogicalPosition::new(x, y))?;
    Ok(())
}

/// 设置中修改窗口大小后立即生效：同步 inner/min/max 三个约束并重新贴边
pub fn apply_window_size(width: f64, height: f64) -> Result<()> {
    // settings.json 可能被手动编辑，这里做信任边界校验
    const MIN_WIDTH: f64 = 400.0;
    const MAX_WIDTH: f64 = 2000.0;
    const MIN_HEIGHT: f64 = 300.0;
    const MAX_HEIGHT: f64 = 1400.0;

    anyhow::ensure!(
        width.is_finite()
            && height.is_finite()
            && (MIN_WIDTH..=MAX_WIDTH).contains(&width)
            && (MIN_HEIGHT..=MAX_HEIGHT).contains(&height),
        "Window size out of range: {width}x{height}"
    );

    let Some(window) = handle::Handle::global().get_main_window() else {
        anyhow::bail!("Main window not found");
    };

    // 快捷键模式下窗口还顶着一条搜索栏，改尺寸时要把它的高度算进去
    let height = height
        + if SHORTCUT_MODE.load(Ordering::Relaxed) {
            LAUNCHER_HEIGHT
        } else {
            0.0
        };
    let size = tauri::LogicalSize::new(width, height);
    window.set_min_size(Some(size))?;
    window.set_max_size(Some(size))?;
    window.set_size(size)?;

    // 保持水平中心不变，重新贴住工作区边缘；面板隐藏时 current_monitor 可能为空，跳过即可
    if let Ok(Some(monitor)) = window.current_monitor() {
        let scale = monitor.scale_factor();
        let position = window.outer_position()?;
        let anchor = PhysicalPosition::new(
            position.x as f64 + (width * scale) / 2.0,
            position.y as f64 + height * scale,
        );
        position_panel(&window, &monitor, anchor, &size)?;
    }

    Ok(())
}
