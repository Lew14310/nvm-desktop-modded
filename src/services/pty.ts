import { Channel, invoke } from '@tauri-apps/api/core';

import { createSharedEventStream } from '@/lib/shared-event-stream';

export type PtyEvent =
  | { type: 'Data'; data: string }
  | { type: 'Exit'; data: number }
  | { type: 'Cwd'; data: string };

export type PtySpawnOptions = {
  id: string;
  cwd: string;
  cols: number;
  rows: number;
  script?: string;
  onEvent: (event: PtyEvent) => void;
};

export type PtySession = {
  /** 浏览器模式下后端识别出的包管理器 */
  manager?: string;
  /** 释放前端事件流（桌面端无操作） */
  close: () => void;
};

const HTTP_BASE = '/__nvmd__/pty';

/** 桌面端窗口走 Tauri Channel；浏览器预览（mock IPC 或本地首页）走 dev/内置 HTTP 服务。 */
export function isTauriRuntime() {
  return (
    '__TAURI_INTERNALS__' in window &&
    document.documentElement.dataset.nvmdPreview !== 'true'
  );
}

async function requestJson(path: string, body: unknown) {
  const response = await fetch(`${HTTP_BASE}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const payload = (await response.json()) as { error?: unknown };
      if (typeof payload.error === 'string' && payload.error) {
        message = payload.error;
      }
    } catch {
      // 非 JSON 错误页，保留状态码
    }
    throw new Error(message);
  }
  try {
    return (await response.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

// 浏览器里同源 HTTP/1.1 最多 6 条连接：每个终端各开一条 SSE 会很快把连接池占满，
// 其它请求（网页 IDE 读目录 / 读文件）只能无限排队。全页甚至多个标签页共用一条事件流，
// 按 id 分发（跨标签页由 shared-event-stream 选主并经 BroadcastChannel 转发）。
const ptyStream = createSharedEventStream({
  url: `${HTTP_BASE}/events`,
  name: 'nvmd.pty.events.v1',
  timeoutMessage: 'terminal stream timeout',
  unavailableMessage: 'terminal backend unavailable',
});

const ptyListeners = new Map<string, Set<(event: PtyEvent) => void>>();

/** 本页标识：关闭/刷新时只清理本页打开的终端，避免多标签页开发时误杀其它页面的终端 */
const PTY_CLIENT_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

function subscribePty(id: string, onEvent: (event: PtyEvent) => void) {
  let listeners = ptyListeners.get(id);
  if (!listeners) {
    listeners = new Set();
    ptyListeners.set(id, listeners);
  }
  listeners.add(onEvent);
  return () => {
    const current = ptyListeners.get(id);
    if (!current) return;
    current.delete(onEvent);
    if (!current.size) ptyListeners.delete(id);
  };
}

function dispatchPtyFrame(raw: string) {
  let frame: { id?: unknown; event?: unknown };
  try {
    frame = JSON.parse(raw) as { id?: unknown; event?: unknown };
  } catch {
    // 心跳或非 JSON 帧忽略
    return;
  }
  if (typeof frame?.id !== 'string') return;
  const event = frame.event as PtyEvent | null;
  if (!event || typeof event.type !== 'string') return;
  const listeners = ptyListeners.get(frame.id);
  if (!listeners) return;
  for (const listener of listeners) {
    try {
      listener(event);
    } catch {
      // 单个终端的回调出错不影响其它终端
    }
  }
}

ptyStream.subscribe((raw) => dispatchPtyFrame(raw));

function ensureEventStream(): Promise<void> {
  return ptyStream.ensureReady();
}

export async function ptyHome(): Promise<string> {
  if (isTauriRuntime()) return invoke<string>('pty_home');
  const response = await fetch(`${HTTP_BASE}/home`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const payload = (await response.json()) as { path?: string };
  if (!payload?.path) throw new Error('terminal home unavailable');
  return payload.path;
}

export async function ptySpawn(options: PtySpawnOptions): Promise<PtySession> {
  const { id, cwd, cols, rows, script, onEvent } = options;
  if (isTauriRuntime()) {
    const channel = new Channel<PtyEvent>();
    channel.onmessage = (event) => onEvent(event);
    const manager = await invoke<string>('pty_spawn', {
      id,
      cwd,
      cols,
      rows,
      script,
      onEvent: channel,
    });
    return {
      manager: typeof manager === 'string' && manager ? manager : undefined,
      close: () => {},
    };
  }

  // 浏览器模式：订阅共享事件流里的本会话事件，先等事件流就绪再触发执行，避免漏掉命令开头的输出
  const unsubscribe = subscribePty(id, onEvent);
  try {
    await ensureEventStream();
    const info = await requestJson('spawn', {
      id,
      cwd,
      cols,
      rows,
      script,
      clientId: PTY_CLIENT_ID,
    });
    return {
      manager: typeof info?.manager === 'string' ? info.manager : undefined,
      close: unsubscribe,
    };
  } catch (error) {
    unsubscribe();
    throw error;
  }
}

export function ptyWrite(id: string, data: string) {
  if (isTauriRuntime()) return invoke<void>('pty_write', { id, data });
  return requestJson('write', { id, data }).then(() => undefined);
}

export function ptyResize(id: string, cols: number, rows: number) {
  if (isTauriRuntime()) return invoke<void>('pty_resize', { id, cols, rows });
  return requestJson('resize', { id, cols, rows }).then(() => undefined);
}

export function ptyKill(id: string) {
  if (isTauriRuntime()) {
    return invoke<void>('pty_kill', { id }).catch(() => {});
  }
  return requestJson('kill', { id })
    .then(() => undefined)
    .catch(() => {});
}

/** 页面刷新/关闭前兜底终止全部终端进程；浏览器模式用 sendBeacon 保证卸载时也能发出。 */
export function ptyKillAll() {
  if (isTauriRuntime()) {
    return invoke<void>('pty_kill_all').catch(() => {});
  }
  const body = JSON.stringify({ clientId: PTY_CLIENT_ID });
  try {
    if (navigator.sendBeacon(`${HTTP_BASE}/kill-all`, body)) {
      return Promise.resolve();
    }
  } catch {
    // 退回 keepalive fetch
  }
  return fetch(`${HTTP_BASE}/kill-all`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  })
    .then(() => undefined)
    .catch(() => {});
}
