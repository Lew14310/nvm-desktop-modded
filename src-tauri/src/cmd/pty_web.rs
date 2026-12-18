//! 打包版内置浏览器首页的终端接口（`/__nvmd__/pty/*`）。
//!
//! 桌面端窗口走 Rust PTY + Tauri Channel；浏览器首页里的页面没有 Tauri 运行时，
//! `src/services/pty.ts` 会改请求这套 HTTP 协议（整行执行命令 + SSE 回传输出）。
//! dev 下由 `scripts/nvmd-preview-plugin.mjs` 提供同协议实现，这里补齐打包版的服务端。

use std::collections::{HashMap, VecDeque};
use std::convert::Infallible;
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;
use std::time::Duration;

use base64::Engine as _;
use futures::{channel::mpsc, StreamExt};
use once_cell::sync::Lazy;
use parking_lot::Mutex;
use portable_pty::{native_pty_system, CommandBuilder, PtySize};
use serde_json::{json, Value};
use tokio::process::Command;
use warp::http::header::{self, HeaderName, HeaderValue};
use warp::reply::Response;
use warp::Filter;
use warp::Reply;

use super::browser_home::{json_body, json_resp, origin_allowed};
use super::pty::search_path;
use crate::core::project::package_manager;

/// 与 src/components/terminal-panel.tsx 的 ShellPrompt 一致：只显示当前目录名
const MAX_EVENTS: usize = 800;

enum SseFrame {
    Event { id: u64, json: String },
    /// 共享事件流帧：data 是 `{ id, seq, event }`，不带 SSE id（与预览插件 ptyHub 一致）
    Data(String),
    Ping,
}

struct WebTerminal {
    /// 终端会话 id：共享事件流广播时需要带上，前端按 id 分发
    id: String,
    cwd: String,
    manager: &'static str,
    cols: u16,
    rows: u16,
    initialized: bool,
    /// 打开该终端的浏览器标签页标识（多标签页时 kill-all 只清理本页终端）
    owner: String,
    clients: Vec<mpsc::UnboundedSender<SseFrame>>,
    events: VecDeque<(u64, String)>,
    next_seq: u64,
    pid: Option<u32>,
    run_id: u64,
    interrupted: bool,
}

type Session = Arc<Mutex<WebTerminal>>;

static TERMINALS: Lazy<Mutex<HashMap<String, Session>>> = Lazy::new(|| Mutex::new(HashMap::new()));

/// 共享事件流（`/__nvmd__/pty/events` 不带 id）的客户端队列：每次终端事件都广播成 `{ id, seq, event }`
static PTY_HUB: Lazy<Mutex<Vec<mpsc::UnboundedSender<SseFrame>>>> =
    Lazy::new(|| Mutex::new(Vec::new()));

/// 取已有会话；不存在时建一个空壳（SSE 先连上、spawn 后补 Cwd 事件，与预览插件一致）
fn terminal_session(id: &str) -> Session {
    if let Some(session) = TERMINALS.lock().get(id) {
        return Arc::clone(session);
    }
    let mut terminals = TERMINALS.lock();
    if let Some(session) = terminals.get(id) {
        return Arc::clone(session);
    }
    let session = Arc::new(Mutex::new(WebTerminal {
        id: id.to_string(),
        cwd: String::new(),
        manager: "npm",
        cols: 80,
        rows: 24,
        initialized: false,
        owner: String::new(),
        clients: Vec::new(),
        events: VecDeque::new(),
        next_seq: 1,
        pid: None,
        run_id: 0,
        interrupted: false,
    }));
    terminals.insert(id.to_string(), Arc::clone(&session));
    session
}

fn push_event(session: &mut WebTerminal, event: Value) {
    let seq = session.next_seq;
    session.next_seq += 1;
    let text = event.to_string();
    session.events.push_back((seq, text.clone()));
    if session.events.len() > MAX_EVENTS {
        let overflow = session.events.len() - MAX_EVENTS;
        session.events.drain(..overflow);
    }
    session.clients.retain(|tx| {
        tx.unbounded_send(SseFrame::Event {
            id: seq,
            json: text.clone(),
        })
        .is_ok()
    });
    // 共享事件流：与本页其它终端共用一条 SSE，按 id 分发（对应前端 shared-event-stream）
    let mut hub = PTY_HUB.lock();
    if !hub.is_empty() {
        let shared = json!({ "id": session.id, "seq": seq, "event": event }).to_string();
        hub.retain(|tx| tx.unbounded_send(SseFrame::Data(shared.clone())).is_ok());
    }
}

fn push_data(session: &mut WebTerminal, bytes: &[u8]) {
    if bytes.is_empty() {
        return;
    }
    let data = base64::engine::general_purpose::STANDARD.encode(bytes);
    push_event(session, json!({ "type": "Data", "data": data }));
}

/// 结束当前命令：Windows 用 taskkill /T /F 连子进程树一起收，Unix 给进程组发 SIGTERM
fn terminate_child(session: &mut WebTerminal) {
    let Some(pid) = session.pid else {
        return;
    };
    if pid == 0 {
        return;
    }
    #[cfg(windows)]
    {
        let _ = Command::new("taskkill")
            .args(["/pid", &pid.to_string(), "/T", "/F"])
            .creation_flags(0x0800_0000)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();
    }
    #[cfg(unix)]
    {
        let _ = Command::new("kill")
            .args(["-TERM", &format!("-{pid}")])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();
    }
    #[cfg(not(any(windows, unix)))]
    {
        let _ = pid;
    }
}

fn resolve_path(path: &Path) -> PathBuf {
    let absolute = std::path::absolute(path).unwrap_or_else(|_| path.to_path_buf());
    let mut out = PathBuf::new();
    for component in absolute.components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            other => out.push(other.as_os_str()),
        }
    }
    if out.as_os_str().is_empty() {
        absolute
    } else {
        out
    }
}

fn is_cd_command(command: &str) -> bool {
    match command.strip_prefix("cd") {
        Some(rest) => rest.is_empty() || rest.starts_with(char::is_whitespace),
        None => false,
    }
}

fn cd_command(session: &mut WebTerminal, rest: &str) {
    let home = ::dirs::home_dir().unwrap_or_default();
    let mut target = rest.trim().to_string();
    if target.is_empty() {
        target = home.to_string_lossy().to_string();
    }
    if target.len() >= 2
        && ((target.starts_with('"') && target.ends_with('"'))
            || (target.starts_with('\'') && target.ends_with('\'')))
    {
        target = target[1..target.len() - 1].to_string();
    }
    if target == "~" {
        target = home.to_string_lossy().to_string();
    } else if target.starts_with("~/") || target.starts_with("~\\") {
        target = home.join(&target[2..]).to_string_lossy().to_string();
    }
    #[cfg(windows)]
    {
        let bytes = target.as_bytes();
        if bytes.len() == 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
            target.push('\\');
        }
    }
    let target_path = Path::new(&target);
    let next = if target_path.is_absolute() {
        resolve_path(target_path)
    } else {
        resolve_path(&Path::new(&session.cwd).join(target_path))
    };
    let is_dir = std::fs::metadata(&next)
        .map(|meta| meta.is_dir())
        .unwrap_or(false);
    if is_dir {
        session.cwd = next.to_string_lossy().to_string();
        let cwd = session.cwd.clone();
        push_event(session, json!({ "type": "Cwd", "data": cwd }));
        push_event(session, json!({ "type": "Exit", "data": 0 }));
    } else {
        push_data(
            session,
            format!("cd: {target}: no such directory\r\n").as_bytes(),
        );
        push_event(session, json!({ "type": "Exit", "data": 1 }));
    }
}

#[cfg(windows)]
fn find_executable(names: &[&str]) -> Option<PathBuf> {
    let mut dirs: Vec<PathBuf> = std::env::var_os("PATH")
        .map(|path| std::env::split_paths(&path).collect())
        .unwrap_or_default();
    if let Some(root) = std::env::var_os("SystemRoot").or_else(|| std::env::var_os("windir")) {
        let root = PathBuf::from(root);
        dirs.push(root.join("System32").join("WindowsPowerShell").join("v1.0"));
        dirs.push(root.join("System32"));
    }
    for name in names {
        for dir in &dirs {
            let candidate = dir.join(name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

/// 与预览插件的 terminalShell 一致：整行命令交给本机 shell 执行。
/// 用真实 PTY 启动命令，工具才会像在 VS Code 终端里一样输出 ANSI 颜色、
/// 粗体、下划线与进度条；普通管道会让它们自动退化成纯文本。
fn command_builder(command: &str) -> CommandBuilder {
    #[cfg(windows)]
    {
        if let Some(shell) = find_executable(&["pwsh.exe", "powershell.exe"]) {
            let mut cmd = CommandBuilder::new(shell);
            cmd.arg("-NoLogo");
            cmd.arg("-NoProfile");
            cmd.arg("-ExecutionPolicy");
            cmd.arg("RemoteSigned");
            cmd.arg("-Command");
            cmd.arg(format!(
                "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $OutputEncoding=[System.Text.Encoding]::UTF8; {command}"
            ));
            return cmd;
        }
        let comspec = std::env::var("ComSpec").unwrap_or_else(|_| "cmd.exe".to_string());
        let mut cmd = CommandBuilder::new(comspec);
        cmd.arg("/d");
        cmd.arg("/s");
        cmd.arg("/c");
        cmd.arg(format!("chcp 65001>nul & {command}"));
        cmd
    }
    #[cfg(unix)]
    {
        let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/sh".to_string());
        let mut cmd = CommandBuilder::new(shell);
        cmd.arg("-lc");
        cmd.arg(command);
        cmd
    }
    #[cfg(not(any(windows, unix)))]
    {
        let mut cmd = CommandBuilder::new("sh");
        cmd.arg("-c");
        cmd.arg(command);
        cmd
    }
}

async fn run_command(session_ref: &Session, raw: &str) {
    let command = raw.trim().to_string();
    if command.is_empty() {
        let mut session = session_ref.lock();
        push_event(&mut session, json!({ "type": "Exit", "data": 0 }));
        return;
    }

    let (cols, rows) = {
        let mut session = session_ref.lock();
        if session.pid.is_some() {
            return;
        }
        let lower = command.to_ascii_lowercase();
        if lower == "clear" || lower == "cls" {
            push_data(&mut session, b"\x1b[2J\x1b[3J\x1b[H");
            push_event(&mut session, json!({ "type": "Exit", "data": 0 }));
            return;
        }
        if is_cd_command(&command) {
            cd_command(&mut session, &command[2..]);
            return;
        }
        if lower == "pwd" {
            let text = format!("{}\r\n", session.cwd);
            push_data(&mut session, text.as_bytes());
            push_event(&mut session, json!({ "type": "Exit", "data": 0 }));
            return;
        }
        if lower == "exit" {
            push_event(&mut session, json!({ "type": "Exit", "data": 0 }));
            return;
        }
        (session.cols.max(1), session.rows.max(1))
    };

    let cwd = { session_ref.lock().cwd.clone() };
    let path = search_path(&cwd).await;
    let mut cmd = command_builder(&command);
    cmd.cwd(&cwd);
    cmd.env("TERM", "xterm-256color");
    cmd.env("COLORTERM", "truecolor");
    if let Some(path) = path {
        cmd.env("PATH", path);
    }

    let pair = match native_pty_system().openpty(PtySize {
        rows,
        cols,
        pixel_width: 0,
        pixel_height: 0,
    }) {
        Ok(pair) => pair,
        Err(error) => {
            let mut session = session_ref.lock();
            push_data(&mut session, format!("{error}\r\n").as_bytes());
            push_event(&mut session, json!({ "type": "Exit", "data": 127 }));
            return;
        }
    };
    let mut child = match pair.slave.spawn_command(cmd) {
        Ok(child) => child,
        Err(error) => {
            let mut session = session_ref.lock();
            push_data(&mut session, format!("{error}\r\n").as_bytes());
            push_event(&mut session, json!({ "type": "Exit", "data": 127 }));
            return;
        }
    };
    drop(pair.slave);
    let mut reader = match pair.master.try_clone_reader() {
        Ok(reader) => reader,
        Err(error) => {
            let _ = child.kill();
            let mut session = session_ref.lock();
            push_data(&mut session, format!("{error}\r\n").as_bytes());
            push_event(&mut session, json!({ "type": "Exit", "data": 127 }));
            return;
        }
    };
    let mut writer = match pair.master.take_writer() {
        Ok(writer) => writer,
        Err(error) => {
            let _ = child.kill();
            let mut session = session_ref.lock();
            push_data(&mut session, format!("{error}\r\n").as_bytes());
            push_event(&mut session, json!({ "type": "Exit", "data": 127 }));
            return;
        }
    };

    let pid = child.process_id().unwrap_or(0);
    let run_id = {
        let mut session = session_ref.lock();
        if session.pid.is_some() {
            drop(session);
            let _ = child.kill();
            return;
        }
        session.run_id += 1;
        session.pid = Some(pid);
        session.interrupted = false;
        session.run_id
    };

    let master = pair.master;
    let reader_session = Arc::clone(session_ref);
    let (reader_done_tx, reader_done_rx) = std::sync::mpsc::channel::<()>();
    std::thread::spawn(move || {
        let mut buf = vec![0u8; 8192];
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let chunk = &buf[..n];
                    // ConPTY 启动时会发 DSR 询问光标位置并等终端应答后才继续输出；
                    // 浏览器终端只处理整行输入，不会把 xterm 的应答送回来，这里直接代答
                    if chunk.windows(4).any(|window| window == b"\x1b[6n") {
                        let _ = writer.write_all(b"\x1b[1;1R");
                        let _ = writer.flush();
                    }
                    let mut guard = reader_session.lock();
                    if guard.run_id != run_id {
                        return;
                    }
                    push_data(&mut guard, chunk);
                }
            }
        }
        let _ = reader_done_tx.send(());
    });

    // 进程退出后 conhost 仍占着 ConPTY 输出端，必须先 wait 到退出再释放 master
    // 才会让读线程收到 EOF；否则单条命令执行完也永远不会发 Exit 事件。
    let waiter_session = Arc::clone(session_ref);
    std::thread::spawn(move || {
        let exit_code = child
            .wait()
            .map(|status| status.exit_code() as i32)
            .unwrap_or(1);
        drop(master);
        let _ = reader_done_rx.recv_timeout(Duration::from_millis(1500));
        let mut guard = waiter_session.lock();
        if guard.run_id != run_id {
            return;
        }
        guard.pid = None;
        let interrupted = std::mem::replace(&mut guard.interrupted, false);
        let code = if interrupted { 130 } else { exit_code };
        push_event(&mut guard, json!({ "type": "Exit", "data": code }));
    });
}

async fn handle_pty_home(origin: Option<String>) -> Result<Response, warp::Rejection> {
    if !origin_allowed(origin.as_deref()) {
        return Ok(json_resp(403, &json!({ "error": "origin not allowed" })));
    }
    let Some(home) = ::dirs::home_dir() else {
        return Ok(json_resp(
            500,
            &json!({ "error": "home directory unavailable" }),
        ));
    };
    Ok(json_resp(
        200,
        &json!({ "path": home.to_string_lossy().to_string() }),
    ))
}

async fn handle_pty_events(
    origin: Option<String>,
    query: HashMap<String, String>,
    last_event_id: Option<String>,
) -> Result<Response, warp::Rejection> {
    if !origin_allowed(origin.as_deref()) {
        return Ok(json_resp(403, &json!({ "error": "origin not allowed" })));
    }
    let id = query.get("id").cloned().unwrap_or_default();
    let last_id = last_event_id
        .and_then(|value| value.trim().parse::<u64>().ok())
        .unwrap_or(0);

    let (tx, rx) = mpsc::unbounded::<SseFrame>();
    if id.is_empty() {
        // 共享事件流：前端整页只开一条 SSE（不再按终端 id 单独连接），这里加入广播队列；
        // 输出帧为 { id, seq, event }，事件本身由 push_event 顺带广播
        PTY_HUB.lock().push(tx.clone());
    } else {
        let session = terminal_session(&id);
        let mut guard = session.lock();
        for (seq, json) in &guard.events {
            if *seq <= last_id {
                continue;
            }
            let _ = tx.unbounded_send(SseFrame::Event {
                id: *seq,
                json: json.clone(),
            });
        }
        guard.clients.push(tx.clone());
    }

    tokio::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_secs(15));
        interval.tick().await;
        loop {
            interval.tick().await;
            if tx.unbounded_send(SseFrame::Ping).is_err() {
                break;
            }
        }
    });

    // 先发一条注释帧，保证 EventSource 尽快收到响应头进入 open（与预览插件一致）
    let connected = futures::stream::once(async {
        Ok::<_, Infallible>(warp::sse::Event::default().comment("connected"))
    });
    let stream = connected.chain(rx.map(|frame| {
        let event = match frame {
            SseFrame::Event { id, json } => {
                warp::sse::Event::default().id(id.to_string()).data(json)
            }
            SseFrame::Data(json) => warp::sse::Event::default().data(json),
            SseFrame::Ping => warp::sse::Event::default().comment("ping"),
        };
        Ok::<_, Infallible>(event)
    }));
    let mut res = warp::sse::reply(stream).into_response();
    let headers = res.headers_mut();
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    headers.insert(header::CONNECTION, HeaderValue::from_static("keep-alive"));
    headers.insert(
        HeaderName::from_static("x-accel-buffering"),
        HeaderValue::from_static("no"),
    );
    Ok(res)
}

async fn handle_pty_spawn(
    origin: Option<String>,
    body: Value,
) -> Result<Response, warp::Rejection> {
    if !origin_allowed(origin.as_deref()) {
        return Ok(json_resp(403, &json!({ "error": "origin not allowed" })));
    }
    let id = body.get("id").and_then(Value::as_str).unwrap_or("");
    let cwd_raw = body.get("cwd").and_then(Value::as_str).unwrap_or("");
    let cols = body
        .get("cols")
        .and_then(Value::as_u64)
        .unwrap_or(80)
        .clamp(1, 1000) as u16;
    let rows = body
        .get("rows")
        .and_then(Value::as_u64)
        .unwrap_or(24)
        .clamp(1, 1000) as u16;
    let script = body
        .get("script")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string);
    let client_id = body
        .get("clientId")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    if id.is_empty() || cwd_raw.is_empty() {
        return Ok(json_resp(400, &json!({ "error": "missing id or cwd" })));
    }
    let cwd_path = Path::new(cwd_raw);
    if !cwd_path.is_dir() {
        return Ok(json_resp(
            400,
            &json!({ "error": format!("project folder no longer exists: {cwd_raw}") }),
        ));
    }
    let cwd_path = resolve_path(cwd_path);
    let cwd = cwd_path.to_string_lossy().to_string();

    let manager = package_manager(&cwd_path);
    // 前端会先连上 SSE（/events）再调用 spawn，此时会话表里已经有一个占位的
    // 空会话挂着客户端连接。必须就地复用同一个会话，不能删掉重建，否则
    // 事件全推进新会话，旧 SSE 连接永远收不到输出，终端看起来一直卡住。
    let session = terminal_session(id);
    {
        let mut guard = session.lock();
        if guard.initialized {
            terminate_child(&mut guard);
        }
        guard.cwd = cwd.clone();
        guard.manager = manager;
        guard.cols = cols;
        guard.rows = rows;
        guard.initialized = true;
        guard.owner = client_id;
        guard.pid = None;
        guard.run_id += 1;
        guard.interrupted = false;
        guard.events.clear();
        guard.next_seq = 1;
        push_event(&mut guard, json!({ "type": "Cwd", "data": cwd }));
    }
    if let Some(script) = script {
        let line = format!("{manager} run {script}");
        {
            let mut guard = session.lock();
            push_data(&mut guard, format!("\x1b[2m{line}\x1b[0m\r\n").as_bytes());
        }
        run_command(&session, &line).await;
    }
    Ok(json_resp(200, &json!({ "ok": true, "manager": manager })))
}

async fn handle_pty_write(
    origin: Option<String>,
    body: Value,
) -> Result<Response, warp::Rejection> {
    if !origin_allowed(origin.as_deref()) {
        return Ok(json_resp(403, &json!({ "error": "origin not allowed" })));
    }
    let id = body.get("id").and_then(Value::as_str).unwrap_or("");
    let session = { TERMINALS.lock().get(id).cloned() };
    let Some(session) = session else {
        return Ok(json_resp(
            404,
            &json!({ "error": "terminal session is not running" }),
        ));
    };
    if !session.lock().initialized {
        return Ok(json_resp(
            404,
            &json!({ "error": "terminal session is not running" }),
        ));
    }
    let data = body.get("data").and_then(Value::as_str).unwrap_or("");
    if data.contains('\x03') {
        let mut guard = session.lock();
        if guard.pid.is_some() {
            guard.interrupted = true;
            terminate_child(&mut guard);
        }
    } else if data.ends_with('\r') || data.ends_with('\n') {
        let command = data.trim_end_matches(['\r', '\n']).to_string();
        run_command(&session, &command).await;
    }
    Ok(json_resp(200, &json!({ "ok": true })))
}

async fn handle_pty_resize(
    origin: Option<String>,
    body: Value,
) -> Result<Response, warp::Rejection> {
    if !origin_allowed(origin.as_deref()) {
        return Ok(json_resp(403, &json!({ "error": "origin not allowed" })));
    }
    let id = body.get("id").and_then(Value::as_str).unwrap_or("");
    let session = { TERMINALS.lock().get(id).cloned() };
    if let Some(session) = session {
        let mut guard = session.lock();
        if let Some(cols) = body.get("cols").and_then(Value::as_u64) {
            guard.cols = cols.clamp(1, 1000) as u16;
        }
        if let Some(rows) = body.get("rows").and_then(Value::as_u64) {
            guard.rows = rows.clamp(1, 1000) as u16;
        }
    }
    Ok(json_resp(200, &json!({ "ok": true })))
}

async fn handle_pty_kill(origin: Option<String>, body: Value) -> Result<Response, warp::Rejection> {
    if !origin_allowed(origin.as_deref()) {
        return Ok(json_resp(403, &json!({ "error": "origin not allowed" })));
    }
    let id = body.get("id").and_then(Value::as_str).unwrap_or("");
    if let Some(session) = TERMINALS.lock().remove(id) {
        let mut guard = session.lock();
        terminate_child(&mut guard);
        guard.clients.clear();
    }
    Ok(json_resp(200, &json!({ "ok": true })))
}

/// 页面刷新/关闭前兜底：结束本页打开的终端进程并释放会话；
/// 带 clientId 时只清理该页面的终端，避免多标签页开发时误杀其它页面的终端。
async fn handle_pty_kill_all(
    origin: Option<String>,
    body: Value,
) -> Result<Response, warp::Rejection> {
    if !origin_allowed(origin.as_deref()) {
        return Ok(json_resp(403, &json!({ "error": "origin not allowed" })));
    }
    let client_id = body
        .get("clientId")
        .and_then(Value::as_str)
        .unwrap_or("");
    let sessions: Vec<Session> = {
        let mut terminals = TERMINALS.lock();
        let ids: Vec<String> = terminals
            .iter()
            .filter(|(_, session)| {
                let guard = session.lock();
                client_id.is_empty() || guard.owner.is_empty() || guard.owner == client_id
            })
            .map(|(id, _)| id.clone())
            .collect();
        ids.into_iter()
            .filter_map(|id| terminals.remove(&id))
            .collect()
    };
    for session in sessions {
        let mut guard = session.lock();
        terminate_child(&mut guard);
        guard.pid = None;
        guard.clients.clear();
    }
    Ok(json_resp(200, &json!({ "ok": true })))
}

pub(crate) fn routes(
) -> impl Filter<Extract = (impl Reply,), Error = warp::Rejection> + Clone + Send + Sync + 'static {
    let origin = warp::header::optional::<String>("origin");

    let pty_home = warp::path!("__nvmd__" / "pty" / "home")
        .and(warp::get())
        .and(origin.clone())
        .and_then(handle_pty_home);
    let pty_events = warp::path!("__nvmd__" / "pty" / "events")
        .and(warp::get())
        .and(origin.clone())
        .and(warp::query::<HashMap<String, String>>())
        .and(warp::header::optional::<String>("last-event-id"))
        .and_then(handle_pty_events);
    let pty_spawn = warp::path!("__nvmd__" / "pty" / "spawn")
        .and(warp::post())
        .and(origin.clone())
        .and(json_body())
        .and_then(handle_pty_spawn);
    let pty_write = warp::path!("__nvmd__" / "pty" / "write")
        .and(warp::post())
        .and(origin.clone())
        .and(json_body())
        .and_then(handle_pty_write);
    let pty_resize = warp::path!("__nvmd__" / "pty" / "resize")
        .and(warp::post())
        .and(origin.clone())
        .and(json_body())
        .and_then(handle_pty_resize);
    let pty_kill = warp::path!("__nvmd__" / "pty" / "kill")
        .and(warp::post())
        .and(origin.clone())
        .and(json_body())
        .and_then(handle_pty_kill);
    let pty_kill_all = warp::path!("__nvmd__" / "pty" / "kill-all")
        .and(warp::post())
        .and(origin)
        .and(json_body())
        .and_then(handle_pty_kill_all);

    pty_home
        .or(pty_events)
        .or(pty_spawn)
        .or(pty_write)
        .or(pty_resize)
        .or(pty_kill)
        .or(pty_kill_all)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::net::TcpListener;

    async fn spawn_server() -> String {
        let listener = TcpListener::bind(("127.0.0.1", 0)).await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            warp::serve(routes()).incoming(listener).run().await;
        });
        format!("http://{addr}")
    }

    fn client() -> reqwest::Client {
        reqwest::Client::builder().no_proxy().build().unwrap()
    }

    #[test]
    fn resolve_path_normalizes_segments() {
        let (base, expected) = if cfg!(windows) {
            (
                Path::new("C:\\work\\app\\sub").join("../other/./file"),
                PathBuf::from("C:\\work\\app\\other\\file"),
            )
        } else {
            (
                Path::new("/work/app/sub").join("../other/./file"),
                PathBuf::from("/work/app/other/file"),
            )
        };
        assert_eq!(resolve_path(&base), expected);
    }

    /// 共享事件流（不带 id）必须被接受：前端整页只用这一条 SSE，缺 id 返回 400 会让页面直接报
    /// `terminal backend unavailable`（打包版浏览器首页因此打不开终端）
    #[tokio::test]
    async fn pty_shared_events_stream_accepts_missing_id() {
        let base = spawn_server().await;
        let http = client();
        let res = tokio::time::timeout(
            Duration::from_secs(5),
            http.get(format!("{base}/__nvmd__/pty/events")).send(),
        )
        .await
        .unwrap()
        .unwrap();
        assert_eq!(res.status().as_u16(), 200);
        let content_type = res
            .headers()
            .get("content-type")
            .and_then(|value| value.to_str().ok())
            .unwrap_or("");
        assert!(
            content_type.starts_with("text/event-stream"),
            "content-type={content_type}"
        );
        drop(res);
    }

    #[tokio::test]
    async fn pty_routes_spawn_write_kill() {
        let base = spawn_server().await;
        let http = client();
        let dir = std::env::temp_dir().join(format!(
            "nvmd-pty-web-test-{}-{}",
            std::process::id(),
            now_tag()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let cwd = dir.to_string_lossy().to_string();
        let id = format!("test-{}", now_tag());

        let missing = http
            .post(format!("{base}/__nvmd__/pty/spawn"))
            .header("origin", "http://localhost:1420")
            .header("content-type", "application/json")
            .body(
                json!({ "id": "bad", "cwd": dir.join("nope").to_string_lossy(), "cols": 80, "rows": 24 })
                    .to_string(),
            )
            .send()
            .await
            .unwrap();
        assert_eq!(missing.status().as_u16(), 400);

        let evil = http
            .post(format!("{base}/__nvmd__/pty/spawn"))
            .header("origin", "https://evil.example")
            .header("content-type", "application/json")
            .body(json!({ "id": "evil", "cwd": cwd }).to_string())
            .send()
            .await
            .unwrap();
        assert_eq!(evil.status().as_u16(), 403);

        let spawn = http
            .post(format!("{base}/__nvmd__/pty/spawn"))
            .header("origin", "http://localhost:1420")
            .header("content-type", "application/json")
            .body(json!({ "id": id, "cwd": cwd, "cols": 80, "rows": 24 }).to_string())
            .send()
            .await
            .unwrap();
        assert_eq!(spawn.status().as_u16(), 200);
        let body: Value = spawn.json().await.unwrap();
        assert_eq!(body["manager"], "npm");

        let write = http
            .post(format!("{base}/__nvmd__/pty/write"))
            .header("origin", "http://localhost:1420")
            .header("content-type", "application/json")
            .body(json!({ "id": id, "data": "echo nvmd-pty-ok\r" }).to_string())
            .send()
            .await
            .unwrap();
        assert_eq!(write.status().as_u16(), 200);

        let session = TERMINALS.lock().get(&id).cloned().unwrap();
        let mut output = String::new();
        let mut exit_code = None;
        for _ in 0..100 {
            output.clear();
            exit_code = None;
            {
                let guard = session.lock();
                for (_, text) in &guard.events {
                    let value: Value = serde_json::from_str(text).unwrap();
                    if value["type"] == "Data" {
                        let bytes = base64::engine::general_purpose::STANDARD
                            .decode(value["data"].as_str().unwrap())
                            .unwrap();
                        output.push_str(&String::from_utf8_lossy(&bytes));
                    }
                    if value["type"] == "Exit" {
                        exit_code = value["data"].as_i64();
                    }
                }
            }
            if exit_code.is_some() {
                break;
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        assert!(output.contains("nvmd-pty-ok"), "output={output:?}");
        assert_eq!(exit_code, Some(0));

        let kill = http
            .post(format!("{base}/__nvmd__/pty/kill"))
            .header("origin", "http://localhost:1420")
            .header("content-type", "application/json")
            .body(json!({ "id": id }).to_string())
            .send()
            .await
            .unwrap();
        assert_eq!(kill.status().as_u16(), 200);
        assert!(!TERMINALS.lock().contains_key(&id));
        let _ = std::fs::remove_dir_all(&dir);
    }

    fn now_tag() -> u128 {
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|value| value.as_nanos())
            .unwrap_or(0)
    }
}
