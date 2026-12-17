/**
 * 网页 IDE 的语言服务：Monaco Language Client + typescript-language-server（LSP）。
 * - 桌面端经 Tauri Channel / invoke 与 Rust 拉起的语言服务器通信；
 * - 浏览器预览经 dev 中间件的 HTTP + 共享 SSE 桥通信。
 * 连接失败（未安装语言服务器等）时静默回退，Monaco 内置 TS worker 仍可用。
 */
import { Channel, invoke } from '@tauri-apps/api/core';
import { MonacoLanguageClient, MonacoServices } from 'monaco-languageclient';
import vscodeCompat from 'monaco-languageclient/vscode-compatibility';
import type * as MonacoNs from 'monaco-editor';
import {
  AbstractMessageReader,
  AbstractMessageWriter,
  type DataCallback,
  type Message,
  type MessageReader,
  type MessageWriter,
} from 'vscode-jsonrpc';
import { URI } from 'vscode-uri';

import { isTauriRuntime } from '@/services/pty';

// 有些 LSP 能力 monaco-languageclient 1.0 还没实现，调用即抛 unsupported（如 linkedEditingRange），
// 会打断客户端初始化：把这些注册方法替换成空实现。与 vscode-languageclient 共用同一份预打包模块实例。
type DisposableLike = { dispose(): void };
const noopDisposable = (): DisposableLike => ({ dispose() {} });
function patchUnsupportedVscode(target: unknown, keys: string[]) {
  if (!target || typeof target !== 'object') return;
  const record = target as Record<string, unknown>;
  for (const key of keys) {
    if (typeof record[key] !== 'function') continue;
    record[key] = noopDisposable;
  }
}
patchUnsupportedVscode(
  (vscodeCompat as unknown as { languages?: unknown }).languages,
  [
    'registerEvaluatableExpressionProvider',
    'registerInlineValuesProvider',
    'registerLinkedEditingRangeProvider',
    'registerTypeHierarchyProvider',
    'registerCallHierarchyProvider',
    'createLanguageStatusItem',
  ],
);
patchUnsupportedVscode(
  (vscodeCompat as unknown as { window?: unknown }).window,
  [
    'createStatusBarItem',
    'setStatusBarMessage',
    'createTextEditorDecorationType',
  ],
);

type TsDefaults = {
  modeConfiguration?: Record<string, boolean | undefined>;
  setModeConfiguration?: (config: Record<string, boolean | undefined>) => void;
};

// 语言服务接管后需要让位的内置 TS worker 能力：否则补全 / 悬停 / 诊断等会出现两份
const WORKER_TAKEOVER_FEATURES = [
  'completionItems',
  'signatureHelp',
  'hovers',
  'documentHighlights',
  'definitions',
  'references',
  'documentSymbols',
  'rename',
  'codeActions',
  'inlayHints',
  'diagnostics',
] as const;

function setBuiltinTsFeatures(monaco: typeof MonacoNs, enabled: boolean) {
  const ts = (
    monaco as unknown as {
      typescript?: {
        typescriptDefaults?: TsDefaults;
        javascriptDefaults?: TsDefaults;
      };
    }
  ).typescript;
  for (const defaults of [ts?.typescriptDefaults, ts?.javascriptDefaults]) {
    if (
      !defaults?.modeConfiguration ||
      typeof defaults.setModeConfiguration !== 'function'
    ) {
      continue;
    }
    const next: Record<string, boolean | undefined> = {
      ...defaults.modeConfiguration,
    };
    for (const key of WORKER_TAKEOVER_FEATURES) next[key] = enabled;
    try {
      defaults.setModeConfiguration(next);
    } catch {
      // 版本不支持时忽略，保留内置能力
    }
  }
}

const HTTP_BASE = '/__nvmd__/lsp';

type LspBridgeFrame = {
  id?: unknown;
  message?: unknown;
  exit?: unknown;
  error?: unknown;
};

type LspSessionHandlers = {
  onMessage: (raw: string) => void;
  onClose: (reason?: string) => void;
};

async function postLsp<T = void>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${HTTP_BASE}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const payload = (await response.json()) as { error?: unknown };
      if (typeof payload?.error === 'string' && payload.error) {
        message = payload.error;
      }
    } catch {
      // 非 JSON 错误页保留状态码
    }
    throw new Error(message);
  }
  try {
    return (await response.json()) as T;
  } catch {
    return undefined as T;
  }
}

// 浏览器预览：全页共用一条 SSE（与终端同因：同源 HTTP/1.1 最多 6 条连接），按会话 id 分发
let sharedStream: EventSource | null = null;
let sharedStreamReady: Promise<void> | null = null;
const sessionHandlers = new Map<string, LspSessionHandlers>();

function dispatchFrame(raw: string) {
  let frame: LspBridgeFrame;
  try {
    frame = JSON.parse(raw) as LspBridgeFrame;
  } catch {
    return;
  }
  if (typeof frame?.id !== 'string') return;
  const handler = sessionHandlers.get(frame.id);
  if (!handler) return;
  if (typeof frame.message === 'string') {
    handler.onMessage(frame.message);
  } else if (frame.exit !== undefined || typeof frame.error === 'string') {
    handler.onClose(
      typeof frame.error === 'string'
        ? frame.error
        : `exit ${String(frame.exit)}`,
    );
  }
}

function ensureEventStream(): Promise<void> {
  if (typeof EventSource === 'undefined') {
    return Promise.reject(new Error('lsp backend unavailable'));
  }
  if (sharedStreamReady) return sharedStreamReady;
  let source: EventSource;
  try {
    source = new EventSource(`${HTTP_BASE}/events`);
  } catch {
    return Promise.reject(new Error('lsp backend unavailable'));
  }
  const ready = new Promise<void>((resolve, reject) => {
    let connected = false;
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      source.close();
      reject(new Error('lsp stream timeout'));
    }, 4000);
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      source.close();
      reject(error);
    };
    source.onopen = () => {
      if (settled) return;
      settled = true;
      connected = true;
      clearTimeout(timer);
      resolve();
    };
    source.onerror = () => {
      if (!connected) {
        fail(new Error('lsp backend unavailable'));
        return;
      }
      if (sharedStream === source) {
        sharedStream = null;
        sharedStreamReady = null;
      }
    };
    source.onmessage = (message) => {
      if (typeof message.data === 'string') dispatchFrame(message.data);
    };
  });
  sharedStream = source;
  sharedStreamReady = ready;
  void ready.catch(() => {
    if (sharedStream === source) sharedStream = null;
    if (sharedStreamReady === ready) sharedStreamReady = null;
  });
  return ready;
}

type StartedLspSession = {
  stop: () => void;
  tsserverPath?: string;
};

async function startSession(
  id: string,
  root: string,
  handlers: LspSessionHandlers,
): Promise<StartedLspSession> {
  if (isTauriRuntime()) {
    const channel = new Channel<
      { type: 'Message'; data: string } | { type: 'Exit'; data: number }
    >();
    channel.onmessage = (event) => {
      if (!event) return;
      if (event.type === 'Message') handlers.onMessage(event.data);
      else if (event.type === 'Exit') handlers.onClose(`exit ${event.data}`);
    };
    const tsserverPath = await invoke<string>('web_ide_lsp_start', {
      id,
      root,
      onMessage: channel,
    });
    let stopped = false;
    return {
      tsserverPath: tsserverPath || undefined,
      stop: () => {
        if (stopped) return;
        stopped = true;
        void invoke<void>('web_ide_lsp_stop', { id }).catch(() => {});
      },
    };
  }

  sessionHandlers.set(id, handlers);
  let info: { tsserverPath?: string | null } | undefined;
  try {
    await ensureEventStream();
    info = await postLsp<{ tsserverPath?: string | null }>('start', {
      id,
      root,
    });
  } catch (error) {
    sessionHandlers.delete(id);
    throw error;
  }
  let stopped = false;
  return {
    tsserverPath: info?.tsserverPath || undefined,
    stop: () => {
      if (stopped) return;
      stopped = true;
      sessionHandlers.delete(id);
      void postLsp('stop', { id }).catch(() => {});
    },
  };
}

async function sendSessionMessage(id: string, message: string) {
  if (isTauriRuntime()) {
    await invoke<void>('web_ide_lsp_send', { id, message });
    return;
  }
  await postLsp('send', { id, message });
}

class IdeLspReader extends AbstractMessageReader implements MessageReader {
  private callback: DataCallback | null = null;

  listen(callback: DataCallback) {
    this.callback = callback;
    return {
      dispose: () => {
        if (this.callback === callback) this.callback = null;
      },
    };
  }

  push(message: Message) {
    const callback = this.callback;
    if (!callback) return;
    try {
      callback(message);
    } catch (error) {
      this.fireError(error);
    }
  }

  pushRaw(raw: string) {
    let message: Message;
    try {
      message = JSON.parse(raw) as Message;
    } catch (error) {
      this.fireError(error);
      return;
    }
    this.push(message);
  }

  close(reason?: string) {
    if (reason && reason !== 'exit 0') this.fireError(new Error(reason));
    this.fireClose();
  }
}

class IdeLspWriter extends AbstractMessageWriter implements MessageWriter {
  constructor(private readonly writeRaw: (message: string) => Promise<void>) {
    super();
  }

  async write(message: Message): Promise<void> {
    try {
      await this.writeRaw(JSON.stringify(message));
    } catch (error) {
      this.fireError(error, message);
      throw error;
    }
  }

  end() {
    this.fireClose();
  }
}

type ActiveLsp = {
  root: string;
  monaco: typeof MonacoNs;
  client: MonacoLanguageClient;
  services: { dispose(): void };
  servicesOwner: number;
  stopTransport: () => void;
};

let active: ActiveLsp | null = null;
let generation = 0;
let servicesOwner = 0;
let ownerSequence = 0;

function safeStopClient(client: MonacoLanguageClient) {
  // stop 可能等不到响应；给个上限，避免切项目时一直挂着
  return Promise.race([
    client.stop(1500).catch(() => {}),
    new Promise<void>((resolve) => setTimeout(resolve, 2000)),
  ]);
}

function disposeOwnedServices(services: { dispose(): void }, owner: number) {
  if (servicesOwner !== owner) return;
  servicesOwner = 0;
  try {
    services.dispose();
  } catch {
    // 服务已被替换时忽略
  }
}

async function stopActive() {
  const current = active;
  active = null;
  if (!current) return;
  current.stopTransport();
  await safeStopClient(current.client);
  disposeOwnedServices(current.services, current.servicesOwner);
  setBuiltinTsFeatures(current.monaco, true);
}

export async function disconnectIdeLsp() {
  generation += 1;
  await stopActive();
}

/**
 * 连接工作区根目录对应的语言服务器；重复调用同一根目录直接复用。
 * 返回是否连接成功（失败时保留 Monaco 内置能力并返回 false）。
 */
export async function connectIdeLsp(
  monaco: typeof MonacoNs,
  root: string,
): Promise<boolean> {
  if (!root) return false;
  if (active?.root === root) return true;
  const token = ++generation;
  await stopActive();
  if (token !== generation) return false;
  const sessionId = `lsp-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  let client: MonacoLanguageClient | null = null;
  let services: { dispose(): void } | null = null;
  let servicesOwnerId = 0;
  let stopTransport: (() => void) | null = null;
  const cleanup = async () => {
    stopTransport?.();
    if (client) await safeStopClient(client);
    if (services) disposeOwnedServices(services, servicesOwnerId);
    // 只有仍然是当前这次连接尝试时才恢复内置能力；被新连接取代时由新连接接管
    if (token === generation && !active) setBuiltinTsFeatures(monaco, true);
  };
  try {
    const rootUri = URI.file(root);
    const reader = new IdeLspReader();
    const writer = new IdeLspWriter((message) =>
      sendSessionMessage(sessionId, message),
    );
    const started = await startSession(sessionId, root, {
      onMessage: (raw) => reader.pushRaw(raw),
      onClose: (reason) => reader.close(reason),
    });
    stopTransport = started.stop;
    if (token !== generation) {
      // 启动过程中又切了根目录 / 断开：直接丢弃这次会话
      await cleanup();
      return false;
    }
    services = MonacoServices.install(monaco as never, {
      rootUri: rootUri.toString(),
    }) as { dispose(): void };
    servicesOwnerId = ++ownerSequence;
    servicesOwner = servicesOwnerId;
    // 语言服务器需要一份经典 tsserver（TS7 原生包没有 lib/tsserver.js），由后端定位后经初始化参数传入
    const initializationOptions: Record<string, unknown> = {
      hostInfo: 'nvmd-web-ide',
    };
    if (started.tsserverPath) {
      initializationOptions.tsserver = { path: started.tsserverPath };
    }
    client = new MonacoLanguageClient({
      name: 'TypeScript Language Server',
      clientOptions: {
        documentSelector: [
          { language: 'typescript', scheme: 'file' },
          { language: 'javascript', scheme: 'file' },
        ],
        workspaceFolder: {
          uri: rootUri,
          name: root.split(/[\\/]/).filter(Boolean).pop() ?? 'workspace',
        },
        initializationOptions,
        errorHandler: {
          error: () => ({ action: 1 }),
          closed: () => ({ action: 1 }),
        },
      },
      connectionProvider: {
        get: async () => ({ reader, writer }),
      },
    });
    await client.start();
    if (token !== generation) {
      await cleanup();
      return false;
    }
    active = {
      root,
      monaco,
      client,
      services,
      servicesOwner: servicesOwnerId,
      stopTransport: () => stopTransport?.(),
    };
    // 诊断 / 补全 / 悬停 / 跳转全部由语言服务提供，内置 worker 同名提供者让位
    setBuiltinTsFeatures(monaco, false);
    return true;
  } catch (error) {
    console.warn('[ide-lsp] 语言服务启动失败，继续使用 Monaco 内置能力', error);
    await cleanup();
    return false;
  }
}

/** 当前 LSP 是否已连接（调试 / 状态展示用） */
export function isIdeLspConnected(): boolean {
  return active !== null;
}
