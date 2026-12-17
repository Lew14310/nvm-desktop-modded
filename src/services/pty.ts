import { Channel, invoke } from '@tauri-apps/api/core';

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

function openEventStream(id: string, onEvent: (event: PtyEvent) => void) {
  const source = new EventSource(
    `${HTTP_BASE}/events?id=${encodeURIComponent(id)}`,
  );
  source.onmessage = (message) => {
    try {
      const event = JSON.parse(message.data) as PtyEvent;
      if (event && typeof event.type === 'string') onEvent(event);
    } catch {
      // 心跳或非 JSON 帧忽略
    }
  };
  return source;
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

  // 浏览器模式先建立事件流再触发执行，避免漏掉命令开头的输出
  const source = openEventStream(id, onEvent);
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('terminal stream timeout'));
    }, 4000);
    source.onopen = () => {
      clearTimeout(timer);
      resolve();
    };
    source.onerror = () => {
      clearTimeout(timer);
      reject(new Error('terminal backend unavailable'));
    };
  }).catch((error: unknown) => {
    source.close();
    throw error;
  });

  try {
    const info = await requestJson('spawn', { id, cwd, cols, rows, script });
    return {
      manager: typeof info?.manager === 'string' ? info.manager : undefined,
      close: () => source.close(),
    };
  } catch (error) {
    source.close();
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
  try {
    if (navigator.sendBeacon(`${HTTP_BASE}/kill-all`, '{}')) {
      return Promise.resolve();
    }
  } catch {
    // 退回 keepalive fetch
  }
  return fetch(`${HTTP_BASE}/kill-all`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
    keepalive: true,
  })
    .then(() => undefined)
    .catch(() => {});
}
