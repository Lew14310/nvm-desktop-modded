mod cmd;
mod config;
mod core;
mod mcp;
mod process;
mod utils;

use crate::{
    config::Config,
    core::app,
    process::AsyncHandler,
    utils::{logging::Type, resolve},
};
use once_cell::sync::OnceCell;
use tauri::{AppHandle, Emitter, Manager};

pub static APP_HANDLE: OnceCell<AppHandle> = OnceCell::new();

/// Start as a stdio MCP server. This path must not initialize any Tauri GUI
/// resources because stdout is reserved for the MCP JSON-RPC protocol.
pub fn run_mcp() -> anyhow::Result<()> {
    mcp::run()
}

pub fn run() {
    // Test builds must never fall back to the user's ~/.nvmd directory.
    #[cfg(feature = "e2e")]
    assert!(
        std::env::var_os("NVMD_E2E_DATA_DIR").is_some(),
        "E2E builds must be launched through pnpm test:e2e"
    );
    #[cfg(target_os = "linux")]
    utils::linux::workarounds::apply_nvidia_dmabuf_renderer_workaround();

    let mut builder = tauri::Builder::default()
        // 托盘面板的位置由托盘图标决定，不能让插件还原上次的窗口位置
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .skip_initial_state("main")
                .with_denylist(&["selection-popup"])
                .build(),
        )
        .plugin(tauri_plugin_updater::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::Builder::new().build())
        // 全局快捷键唤起面板：从屏幕偏中下弹出，区别于托盘的右下角
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|_app, shortcut, event| {
                    if event.state == tauri_plugin_global_shortcut::ShortcutState::Pressed {
                        // 收藏夹里设的快捷键优先：命中就直接开程序，不再去掀面板
                        if cmd::launcher::handle_global_shortcut(shortcut) {
                            return;
                        }
                        logging!(info, Type::Window, "Global shortcut triggered");
                        AsyncHandler::spawn(|| async {
                            logging_error!(Type::Window, resolve::toggle_panel_centered().await);
                        });
                    }
                })
                .build(),
        )
        .plugin(tauri_plugin_shell::init())
        // Ensure single instance operation
        .plugin(
            tauri_plugin_single_instance::Builder::new()
                // Set a custom D-Bus ID, used on Linux
                // Defaults to the app's bundle identifier set in tauri.conf.json.
                .dbus_id(if cfg!(feature = "e2e") {
                    "io.github.mp1111.nvm_desktop.e2e"
                } else {
                    "io.github.mp1111.nvm_desktop"
                })
                .callback(|app_handle, _argc, _cwd| {
                    // 再次启动应用（任务栏 / 桌面图标）等同于普通唤起：面板顶部
                    // 统一带搜索栏与常用软件条，按带搜索区的尺寸摆好再显示。
                    let app = app_handle.clone();
                    AsyncHandler::spawn(move || async move {
                        let Some(window) = app.get_webview_window("main") else {
                            return;
                        };
                        if !window.is_visible().unwrap_or(false) {
                            let _ = resolve::apply_panel_mode(&window, true).await;
                            let _ = window.emit(resolve::PANEL_MODE_EVENT, true);
                        }
                        let _ = window.show();
                        let _ = window.unminimize();
                        let _ = window.set_focus();
                        let _ = window.emit(resolve::PANEL_SHOWN_EVENT, ());
                    });
                })
                .build(),
        )
        .setup(|app| {
            APP_HANDLE
                .set(app.app_handle().clone())
                .expect("failed to set global app handle");

            logging!(info, Type::Setup, "Starting application initialization...");

            #[cfg(feature = "e2e")]
            app.handle().plugin(tauri_plugin_wdio::init())?;

            resolve::resolve_setup_async();
            // 剪贴板历史：后台轮询，页面通过事件刷新
            cmd::clipboard::start_monitor(app.handle().clone());
            // 系统级划词翻译：Windows 全局鼠标/键盘钩子 + 隐藏小窗
            cmd::selection_popup::start(app.handle().clone());
            // 请求监听：本机网关，记录走过它的请求
            cmd::netlog::start_listener(app.handle().clone());
            // 浏览器首页：打包版把前端资源与桥接服务挂在 localhost 上
            cmd::browser_home::start_listener();

            logging!(info, Type::Setup, "Initialization has started");
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // setting
            cmd::setting::read_settings,
            cmd::setting::update_settings,
            cmd::setting::shortcut_status,
            // window
            cmd::app::panel_mode,
            // data directory
            cmd::data_dir::get_data_dir_info,
            cmd::data_dir::set_data_dir,
            cmd::data_dir::reset_data_dir,
            // node
            cmd::node::current,
            cmd::node::set_current,
            cmd::node::version_list,
            cmd::node::installed_list,
            cmd::node::install_node,
            cmd::node::enqueue_installs,
            cmd::node::install_tasks,
            cmd::node::cancel_install_task,
            cmd::node::uninstall_node,
            cmd::node::install_node_cancel,
            // project
            cmd::project::project_list,
            cmd::project::add_projects,
            cmd::project::update_projects,
            cmd::project::update_projects_without_tray,
            cmd::project::sync_project_version,
            cmd::project::batch_update_project_version,
            cmd::project::open_with_vscode,
            cmd::project::open_with_webstorm,
            cmd::project::project_scripts,
            cmd::project::open_project_terminal,
            // embedded terminal (PTY)
            cmd::pty::pty_spawn,
            cmd::pty::pty_home,
            cmd::pty::pty_write,
            cmd::pty::pty_resize,
            cmd::pty::pty_kill,
            cmd::pty::pty_kill_all,
            // git cloud projects
            cmd::git::git_status,
            cmd::git::git_config_get,
            cmd::git::git_root_set,
            cmd::git::git_account_save,
            cmd::git::git_account_delete,
            cmd::git::git_account_default,
            cmd::git::git_workspace_list,
            cmd::git::git_workspace_remove,
            cmd::git::git_remote_repos,
            cmd::git::git_clone,
            // local novels
            cmd::novel::novel_list,
            cmd::novel::novel_import,
            cmd::novel::novel_chapters,
            cmd::novel::novel_chapter,
            cmd::novel::novel_progress_set,
            cmd::novel::novel_remove,
            // memos (markdown notes)
            cmd::memo::memo_list,
            cmd::memo::memo_read,
            cmd::memo::memo_save,
            cmd::memo::memo_rename,
            cmd::memo::memo_import,
            cmd::memo::memo_delete,
            // system overview & weather
            cmd::monitor::system_monitor,
            cmd::monitor::weather_snapshot,
            cmd::monitor::kill_process,
            cmd::monitor::open_process_folder,
            cmd::monitor::request_sensor_access,
            // web IDE (Monaco file access)
            cmd::web_ide::open_web_ide_window,
            cmd::web_ide::web_ide_list,
            cmd::web_ide::web_ide_read,
            cmd::web_ide::web_ide_read_asset,
            cmd::web_ide::web_ide_write,
            cmd::web_ide::web_ide_create,
            cmd::web_ide::web_ide_mkdir,
            cmd::web_ide::web_ide_rename,
            cmd::web_ide::web_ide_delete,
            cmd::web_ide::web_ide_restore,
            cmd::web_ide::web_ide_purge,
            cmd::web_ide::web_ide_copy,
            cmd::web_ide::web_ide_stat,
            cmd::web_ide::web_ide_search,
            cmd::web_ide::web_ide_todos,
            cmd::web_ide::web_ide_review_files,
            cmd::web_ide::web_ide_git_status,
            cmd::web_ide::web_ide_git_commit,
            cmd::web_ide::web_ide_git_diff,
            cmd::web_ide::web_ide_git_commit_files,
            cmd::web_ide::web_ide_git_commit_file,
            cmd::web_ide::web_ide_git_discard,
            cmd::web_ide::web_ide_git_log,
            cmd::web_ide::web_ide_git_graph,
            cmd::web_ide::web_ide_git_apply_patch,
            cmd::web_ide::web_ide_kill_port,
            cmd::web_ide::web_ide_script_run,
            cmd::web_ide::web_ide_script_stop,
            cmd::web_ide::web_ide_git_blame,
            cmd::web_ide::web_ide_git_branches,
            cmd::web_ide::web_ide_git_checkout,
            cmd::web_ide::web_ide_git_branch_create,
            cmd::web_ide::web_ide_git_push,
            cmd::web_ide::web_ide_git_pull,
            cmd::web_ide::web_ide_git_check_conflicts,
            cmd::web_ide::web_ide_reveal,
            cmd::web_ide::web_ide_open_terminal,
            cmd::web_ide::web_ide_packages,
            cmd::web_ide::web_ide_package_types,
            cmd::web_ide::web_ide_lsp_start,
            cmd::web_ide::web_ide_lsp_send,
            cmd::web_ide::web_ide_lsp_stop,
            cmd::web_ide::web_ide_lsp_stop_all,
            // bookmarks (saved web links + Chrome import)
            cmd::bookmark::bookmark_list,
            cmd::bookmark::bookmark_upsert,
            cmd::bookmark::bookmark_delete,
            cmd::bookmark::bookmark_delete_many,
            cmd::bookmark::bookmark_reorder,
            cmd::bookmark::bookmark_fetch_icon,
            cmd::bookmark::bookmark_cache_icons,
            cmd::bookmark::bookmark_icon_data_url,
            cmd::bookmark::bookmark_chrome_profiles,
            cmd::bookmark::bookmark_import,
            // per-version global pnpm
            cmd::pnpm::pnpm_versions,
            cmd::pnpm::pnpm_install,
            // jdk releases
            cmd::jdk::jdk_version_list,
            cmd::jdk::jdk_downloaded,
            cmd::jdk::jdk_download_dir,
            cmd::jdk::jdk_download,
            // group
            cmd::group::group_list,
            cmd::group::update_groups,
            cmd::group::update_group_version,
            // configuration
            cmd::configuration::configuration_export,
            cmd::configuration::configuration_import,
            // tools
            cmd::tools::save_text_file,
            cmd::tools::http_request,
            // launcher (system app / document search)
            cmd::launcher::launcher_search,
            cmd::launcher::launcher_open,
            cmd::launcher::launcher_overview,
            cmd::launcher::launcher_pin,
            cmd::launcher::launcher_set_shortcut,
            cmd::launcher::launcher_set_hotkeys,
            cmd::launcher::launcher_set_global_hotkeys,
            // app
            cmd::browser_home::browser_home_url,
            cmd::browser_home::browser_home_save_extension,
            cmd::app::open_dir,
            cmd::app::restart,
            cmd::app::exit_app,
            cmd::app::open_env_variables,
            cmd::app::get_exe_path,
            cmd::app::set_window_size,
            cmd::app::get_system_theme,
            cmd::app::hide_panel,
            // clipboard
            cmd::clipboard::clipboard_list,
            cmd::clipboard::clipboard_star,
            cmd::clipboard::clipboard_delete,
            cmd::clipboard::clipboard_clear_day,
            cmd::clipboard::clipboard_copy,
            cmd::clipboard::clipboard_copy_text,
            // 系统级划词翻译小窗
            cmd::selection_popup::selection_popup_present,
            cmd::selection_popup::selection_popup_drag_arm,
            cmd::selection_popup::selection_popup_focus,
            cmd::selection_popup::selection_popup_hide,
            cmd::selection_popup::selection_popup_copy,
            cmd::selection_popup::selection_popup_replace,
            // 完整翻译词库压缩包
            cmd::translation::translation_pack_status,
            cmd::translation::translation_pack_import,
            cmd::translation::translation_pack_remove,
            // Bergamot 本地神经翻译模型压缩包
            cmd::translation::translation_engine_status,
            cmd::translation::translation_engine_import,
            cmd::translation::translation_engine_remove,
            // 本地大模型（Qwen3.5-4B 导入包）
            cmd::llm::llm_model_status,
            cmd::llm::llm_model_import,
            cmd::llm::llm_model_remove,
            cmd::llm::llm_server_start,
            cmd::llm::llm_server_stop,
            cmd::llm::llm_server_status,
            // netlog
            cmd::netlog::netlog_port,
            cmd::netlog::netlog_projects,
            cmd::netlog::netlog_add_project,
            cmd::netlog::netlog_import_projects,
            cmd::netlog::netlog_remove_project,
            cmd::netlog::netlog_add_base,
            cmd::netlog::netlog_remove_base,
            cmd::netlog::netlog_days,
            cmd::netlog::netlog_hits,
            cmd::netlog::netlog_replay,
            cmd::netlog::netlog_clear,
        ]);

    #[cfg(feature = "e2e")]
    {
        builder = builder.plugin(tauri_plugin_wdio_webdriver::init());
    }

    #[cfg(all(debug_assertions, not(feature = "e2e")))]
    {
        let devtools = tauri_plugin_devtools::init();
        builder = builder.plugin(devtools);
    }

    #[cfg(not(debug_assertions))]
    {
        use tauri_plugin_log::{Builder, Target, TargetKind, TimezoneStrategy};

        let log_plugin = Builder::default()
            .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepAll)
            .targets([
                Target::new(TargetKind::Stdout),
                Target::new(TargetKind::LogDir { file_name: None }),
                // Target::new(TargetKind::Webview),
            ])
            .timezone_strategy(TimezoneStrategy::UseLocal)
            .level(log::LevelFilter::Info)
            .filter(|metadata| {
                let target = metadata.target();
                target == "app"
            })
            .build();

        builder = builder.plugin(log_plugin);
    }

    let app = builder
        .build(tauri::generate_context!())
        .expect("error while running tauri application");

    app.run(|_, evt| match evt {
        tauri::RunEvent::WindowEvent { label, event, .. } => match (label.as_str(), event) {
            ("main", tauri::WindowEvent::Focused(false)) => {
                // 点击面板外部即收起；开 devtools 调试时由 should_hide_on_blur 让路
                if utils::resolve::should_hide_on_blur() {
                    utils::resolve::hide_panel();
                }
            }
            ("main", tauri::WindowEvent::CloseRequested { api, .. }) => {
                api.prevent_close();
                // 关闭窗口（含缩到托盘）前先结束终端进程与主窗口的语言服务，避免后台残留
                cmd::pty::kill_all();
                cmd::web_ide::web_ide_lsp_stop_for_window("main");
                cmd::llm::stop_server();

                AsyncHandler::spawn(move || async move {
                    let closer = Config::settings()
                        .await
                        .data_arc()
                        .get_closer()
                        .unwrap_or("minimize".to_string());
                    if closer == "close" {
                        app::exit_app();
                    } else {
                        app::hide();
                    }
                });
            }
            (_, tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed) => {
                // 独立 IDE 窗口关闭/销毁：停掉该窗口名下的语言服务，避免 tsserver 变孤儿继续吃 CPU
                cmd::web_ide::web_ide_lsp_stop_for_window(&label);
            }
            _ => {}
        },
        tauri::RunEvent::Exit => {
            cmd::llm::stop_server();
        }
        _ => {}
    });
}
