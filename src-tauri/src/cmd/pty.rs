use std::{
    collections::HashMap,
    ffi::OsString,
    io::{Read, Write},
    path::PathBuf,
    sync::{Arc, LazyLock, Mutex},
};

use base64::Engine;
use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde::Serialize;
use tauri::ipc::Channel;

use crate::{config::Config, core::project::package_manager, utils::dirs};

/// Events streamed from the PTY reader thread to the terminal panel.
#[derive(Clone, Serialize)]
#[serde(tag = "type", content = "data")]
pub enum PtyEvent {
    /// Raw PTY output, base64 encoded so multi-byte UTF-8 sequences are never
    /// split by JSON serialization.
    Data(String),
    /// The shell exited with this code.
    Exit(i32),
}

struct PtySession {
    writer: Arc<Mutex<Box<dyn Write + Send>>>,
    master: Box<dyn MasterPty + Send>,
    child: Box<dyn Child + Send + Sync>,
}

static SESSIONS: LazyLock<Mutex<HashMap<String, PtySession>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

/// Default working directory for the built-in local terminal.
#[tauri::command]
pub fn pty_home() -> Result<String, String> {
    ::dirs::home_dir()
        .map(|path| path.to_string_lossy().to_string())
        .ok_or_else(|| "home directory unavailable".to_string())
}

/// Spawn an interactive shell in `cwd`. When `script` is given it is typed into
/// the shell like a user would (`<pm> run <script>`) so the shell stays open.
#[tauri::command]
pub async fn pty_spawn(
    id: String,
    cwd: String,
    cols: u16,
    rows: u16,
    script: Option<String>,
    on_event: Channel<PtyEvent>,
) -> Result<String, String> {
    spawn(id, cwd, cols, rows, script, on_event)
        .await
        .map_err(|err| err.to_string())
}

async fn spawn(
    id: String,
    cwd: String,
    cols: u16,
    rows: u16,
    script: Option<String>,
    on_event: Channel<PtyEvent>,
) -> anyhow::Result<String> {
    let dir = PathBuf::from(&cwd);
    if !dir.is_dir() {
        anyhow::bail!("project folder no longer exists: {cwd}");
    }

    let pair = native_pty_system().openpty(PtySize {
        rows: rows.max(1),
        cols: cols.max(1),
        pixel_width: 0,
        pixel_height: 0,
    })?;

    let mut cmd = shell_command();
    cmd.cwd(&dir);
    cmd.env("TERM", "xterm-256color");
    cmd.env("COLORTERM", "truecolor");
    // pnpm 11+ 默认在 run 前校验 node_modules，外部用别的 pnpm 装的依赖会被判定漂移并整库重装；
    // 终端里的脚本执行只跑脚本，不再自动 install（pnpm 11+ 读取 pnpm_config_* 前缀）。
    cmd.env("pnpm_config_verify_deps_before_run", "false");
    cmd.env("pnpm_config_confirm_modules_purge", "false");
    if let Some(path) = search_path(&cwd).await {
        cmd.env("PATH", path);
    }

    let child = pair.slave.spawn_command(cmd)?;
    drop(pair.slave);

    let mut reader = pair.master.try_clone_reader()?;
    let writer = Arc::new(Mutex::new(pair.master.take_writer()?));
    let manager = package_manager(&dir);
    let pending_script = script.map(|name| format!("{manager} run {name}\r"));

    SESSIONS.lock().unwrap().insert(
        id.clone(),
        PtySession {
            writer: Arc::clone(&writer),
            master: pair.master,
            child,
        },
    );

    std::thread::spawn(move || {
        let engine = base64::engine::general_purpose::STANDARD;
        let mut buf = [0u8; 8192];
        let mut pending_script = pending_script;
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let data = engine.encode(&buf[..n]);
                    if on_event.send(PtyEvent::Data(data)).is_err() {
                        break;
                    }
                    // 等 shell 真正出提示符后再输入脚本命令：ConPTY 下
                    // PowerShell 初始化阶段读到的回车可能被吞掉。
                    if let Some(line) = pending_script.take() {
                        let text = String::from_utf8_lossy(&buf[..n]);
                        let trimmed = text.trim_end();
                        let prompt_ready = trimmed.ends_with('>')
                            || trimmed.ends_with('$')
                            || trimmed.ends_with('#')
                            || trimmed.ends_with('%');
                        if prompt_ready {
                            if let Ok(mut handle) = writer.lock() {
                                let _ = handle.write_all(line.as_bytes());
                                let _ = handle.flush();
                            }
                        } else {
                            pending_script = Some(line);
                        }
                    }
                }
            }
        }

        // Shell ended or the panel went away: reap it and drop the session.
        let session = SESSIONS.lock().unwrap().remove(&id);
        let code = match session {
            Some(mut session) => session
                .child
                .wait()
                .map(|status| status.exit_code() as i32)
                .unwrap_or(0),
            None => 0,
        };
        let _ = on_event.send(PtyEvent::Exit(code));
    });

    Ok(manager.to_string())
}

/// Forward keyboard input to the session's stdin.
///
/// 必须走 async 命令：Tauri 的同步命令在主线程执行，而写 PTY 管道在缓冲区满时
/// 会阻塞，主线程一卡住 WebView 的 IPC（包括本通道输出）就全停了。
#[tauri::command]
pub async fn pty_write(id: String, data: String) -> Result<(), String> {
    let writer = {
        let sessions = SESSIONS.lock().unwrap();
        sessions
            .get(&id)
            .map(|session| Arc::clone(&session.writer))
            .ok_or_else(|| "terminal session is not running".to_string())?
    };
    tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        let mut writer = writer.lock().map_err(|err| err.to_string())?;
        writer
            .write_all(data.as_bytes())
            .map_err(|err| err.to_string())?;
        writer.flush().map_err(|err| err.to_string())
    })
    .await
    .map_err(|err| err.to_string())?
}

/// Tell the PTY about a new panel size so full-screen programs reflow.
#[tauri::command]
pub async fn pty_resize(id: String, cols: u16, rows: u16) -> Result<(), String> {
    let sessions = SESSIONS.lock().unwrap();
    let Some(session) = sessions.get(&id) else {
        return Ok(());
    };
    session
        .master
        .resize(PtySize {
            rows: rows.max(1),
            cols: cols.max(1),
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|err| err.to_string())
}

/// Stop a session and release its PTY handles.
///
/// Windows 上释放 ConPTY 主端（ClosePseudoConsole）可能一直等到 conhost 退出，
/// 而 conhost 又依赖读线程把输出排空；若在主线程同步释放，读线程往 WebView
/// 发事件的 IPC 就会反等主线程，形成死锁（dev 下 StrictMode 双挂载清理必现）。
/// 因此这里改为 async 命令并把杀进程/释放句柄放到阻塞线程池。
#[tauri::command]
pub async fn pty_kill(id: String) -> Result<(), String> {
    let session = SESSIONS.lock().unwrap().remove(&id);
    let Some(mut session) = session else {
        return Ok(());
    };
    tauri::async_runtime::spawn_blocking(move || {
        let _ = session.child.kill();
        drop(session);
    })
    .await
    .map_err(|err| err.to_string())?;
    Ok(())
}

/// 页面刷新/关闭时兜底终止所有终端会话，避免后台残留子进程。
#[tauri::command]
pub fn pty_kill_all() {
    kill_all();
}

/// Kill every live session; called before the process exits.
pub fn kill_all() {
    let mut sessions: Vec<PtySession> = SESSIONS
        .lock()
        .unwrap()
        .drain()
        .map(|(_, session)| session)
        .collect();
    if sessions.is_empty() {
        return;
    }
    for session in &mut sessions {
        let _ = session.child.kill();
    }
    // 释放 ConPTY 可能阻塞，退出/重启时不能卡在主线程
    std::thread::spawn(move || drop(sessions));
}

fn shell_command() -> CommandBuilder {
    #[cfg(target_os = "windows")]
    {
        let path_var = std::env::var_os("PATH").unwrap_or_default();
        let has = |exe: &str| std::env::split_paths(&path_var).any(|dir| dir.join(exe).is_file());
        let turn_on: &[&str] = &["-NoLogo", "-ExecutionPolicy", "RemoteSigned"];
        let mut cmd = if has("pwsh.exe") {
            let mut cmd = CommandBuilder::new("pwsh.exe");
            for arg in turn_on {
                cmd.arg(arg);
            }
            cmd
        } else if has("powershell.exe") {
            let mut cmd = CommandBuilder::new("powershell.exe");
            for arg in turn_on {
                cmd.arg(arg);
            }
            cmd
        } else {
            CommandBuilder::new("cmd.exe")
        };
        return cmd;
    }

    #[cfg(unix)]
    {
        let program = std::env::var("SHELL").unwrap_or_else(|_| {
            if cfg!(target_os = "macos") {
                "/bin/zsh".to_string()
            } else {
                "/bin/bash".to_string()
            }
        });
        let mut cmd = CommandBuilder::new(program);
        // Login shell so the user's profile (~/.zshrc / ~/.zprofile) is sourced.
        cmd.arg("-l");
        cmd
    }

    #[cfg(not(any(target_os = "windows", unix)))]
    {
        CommandBuilder::new("sh")
    }
}

/// Build a PATH that puts the project's pinned Node version (and the nvmd shim
/// dir) first, keeping the inherited environment behind it.
pub(crate) async fn search_path(cwd: &str) -> Option<OsString> {
    let mut paths: Vec<PathBuf> = Vec::new();

    let settings = Config::settings().await.data_arc();
    let projects = Config::projects().await.data_arc();
    let groups = Config::groups().await.data_arc();

    if let Some(directory) = settings.get_directory() {
        let version = projects
            .get_list()
            .unwrap_or_default()
            .into_iter()
            .find(|project| project.path == cwd)
            .and_then(|project| project.version)
            .filter(|version| !version.is_empty());
        if let Some(version) = version {
            let resolved = groups
                .get_list()
                .unwrap_or_default()
                .into_iter()
                .find(|group| group.name == version)
                .and_then(|group| group.version)
                .unwrap_or(version);
            let node_dir = PathBuf::from(&directory).join(resolved.trim_start_matches('v'));
            if node_dir.is_dir() {
                #[cfg(not(target_os = "windows"))]
                paths.push(node_dir.join("bin"));
                paths.push(node_dir);
            }
        }
    }

    if let Ok(bin) = dirs::bin_path() {
        if bin.is_dir() {
            paths.push(bin);
        }
    }

    if paths.is_empty() {
        return None;
    }
    if let Some(current) = std::env::var_os("PATH") {
        paths.extend(std::env::split_paths(&current));
    }
    std::env::join_paths(paths).ok()
}
