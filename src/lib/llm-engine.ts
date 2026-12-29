/**
 * 本地大模型（Qwen3.5-4B GGUF）客户端：
 * - 模型在「设置 → 翻译」导入为 zip / gguf，Rust 解压到数据目录；推理引擎 llama-server 随应用内置
 * - 首次提问才启动本地引擎（127.0.0.1 随机端口 + 随机密钥）；
 *   收藏夹页通过 Ant Design X 的 XRequest 调用这里提供的 localLlmFetch 流式读 SSE
 * - 模型变更（导入 / 移除）发事件，这里清缓存并通知订阅者；通讯全部在本机，不经过网络
 */
import {
  llmModelStatus,
  llmServerStart,
  llmServerStatus,
  llmServerStop,
} from '@/services/cmds';

const LLM_CHANGED_EVENT = 'nvmd-llm-changed';
const LLM_ENGINE_EVENT = 'nvmd-llm-engine-changed';

export type LlmChatMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

/** 系统提示词尽量短：本地 CPU 上 prompt 处理也要时间，同时压短回答避免等太久 */
const SYSTEM_PROMPT =
  '你是 nvm-desktop 的本地 AI 助手，擅长前端/后端代码报错、API 用法与参数查询。' +
  '用户可能附带【文件：…】的代码或文本，请结合文件内容分析。' +
  '直接给结论和可执行步骤，简短列点，一般不超过 100 字、最多 150 字，代码只给最小关键片段；' +
  '中文提问用中文回答，英文提问用英文回答；不确定就直说。';

/**
 * 本地 CPU 推理限制：预填充约 80 token/s、生成约 9 token/s，
 * 历史只带最近几轮且截断（最新提问保留更多原文），否则每轮预填充就要几十秒
 */
const MAX_HISTORY = 4;
/** 最新提问可能附带代码/文本文件，放宽上限避免文件内容被截断 */
const MAX_LATEST_CHARS = 8000;
const MAX_HISTORY_CHARS = 300;
const MAX_OUTPUT_TOKENS = 256;

/** 本地 llama-server 的采样参数（配合 Ant Design X 的 XRequest params） */
export const LOCAL_LLM_PARAMS = {
  model: 'local',
  temperature: 0.4,
  top_p: 0.9,
  max_tokens: MAX_OUTPUT_TOKENS,
  stream: true,
  // Qwen3.5 默认会先输出思考过程，问答应关闭思考，否则首字要等很久
  chat_template_kwargs: { enable_thinking: false },
};

/** 局部覆盖默认提示词与截断上限：划词「生成注释」要用完整的 JSDoc 系统提示和更长的保留长度 */
export type LocalLlmBuildOptions = {
  system?: string;
  latestChars?: number;
  historyChars?: number;
};

/** 截断历史并拼上系统提示词（最后一条是刚发出的提问，保留更多原文） */
export function buildLocalLlmMessages(
  messages: ReadonlyArray<{ role: string; content: unknown }>,
  skillPrompt = '',
  options?: LocalLlmBuildOptions,
): LlmChatMessage[] {
  const usable = messages.filter(
    (
      message,
    ): message is {
      role: 'user' | 'assistant';
      content: string;
    } =>
      (message.role === 'user' || message.role === 'assistant') &&
      typeof message.content === 'string' &&
      message.content.trim() !== '',
  );
  const recent = usable.slice(-MAX_HISTORY);
  if (!recent.length) return [];
  const latestChars = options?.latestChars ?? MAX_LATEST_CHARS;
  const historyChars = options?.historyChars ?? MAX_HISTORY_CHARS;
  const history = recent.map<LlmChatMessage>((message, index) => ({
    role: message.role,
    content: message.content.slice(
      0,
      index === recent.length - 1 ? latestChars : historyChars,
    ),
  }));
  return [
    {
      role: 'system',
      content: options?.system ?? `${SYSTEM_PROMPT}${skillPrompt}`,
    },
    ...history,
  ];
}

function emptyStatus(): Nvmd.LlmModelStatus {
  return {
    installed: false,
    name: '',
    bytes: 0,
    importedAt: 0,
    path: '',
  };
}

/** Tauri 桌面窗口与浏览器主页（mock IPC 桥）里都有 __TAURI_INTERNALS__，都走同一套命令 */
function isLlmRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

// ---------------------------- 引擎状态（模块级，跨页面 / 跨端共享） ----------------------------

/** 本地引擎的挂载状态：默认停用，挂载后才加载模型占内存 */
export type LlmEngineState = 'stopped' | 'starting' | 'mounted';

let serverPromise: Promise<Nvmd.LlmServerInfo> | null = null;
let engineState: LlmEngineState = 'stopped';
const engineListeners = new Set<() => void>();
let engineListening = false;
let engineSyncing: Promise<void> | null = null;
let mountPromise: Promise<void> | null = null;

export function getLlmEngineState(): LlmEngineState {
  return engineState;
}

function setEngineState(next: LlmEngineState): void {
  if (engineState === next) return;
  engineState = next;
  engineListeners.forEach((listener) => listener());
}

/** 订阅引擎状态：首次订阅时向后端查询真实状态并监听启停事件，桌面端 / 网页预览保持一致 */
export function subscribeLlmEngine(listener: () => void): () => void {
  engineListeners.add(listener);
  ensureEngineSync();
  return () => {
    engineListeners.delete(listener);
  };
}

function ensureEngineSync(): void {
  if (!isLlmRuntime()) return;
  if (!engineListening) {
    engineListening = true;
    void import('@tauri-apps/api/event')
      .then(({ listen }) =>
        listen<boolean>(LLM_ENGINE_EVENT, ({ payload }) => {
          if (payload) {
            setEngineState('mounted');
          } else {
            serverPromise = null;
            setEngineState('stopped');
          }
        }),
      )
      .catch(() => {
        engineListening = false;
      });
  }
  if (engineSyncing || engineState === 'starting') return;
  engineSyncing = llmServerStatus()
    .then((status) => {
      // 查询期间本地已开始挂载：以本地流程为准
      if (engineState === 'starting') return;
      if (status?.running) {
        setEngineState('mounted');
      } else {
        serverPromise = null;
        setEngineState('stopped');
      }
    })
    .catch(() => undefined)
    .finally(() => {
      engineSyncing = null;
    });
}

// ---------------------------- 状态与变更通知 ----------------------------

let statusPromise: Promise<Nvmd.LlmModelStatus> | null = null;
let statusSeq = 0;
let statusListening = false;
const changeListeners = new Set<() => void>();

function ensureLlmListener(): void {
  if (statusListening || !isLlmRuntime()) return;
  statusListening = true;
  void import('@tauri-apps/api/event')
    .then(({ listen }) =>
      listen(LLM_CHANGED_EVENT, () => {
        refreshLlmModel();
      }),
    )
    .catch(() => {
      statusListening = false;
    });
}

/** 读取本地大模型状态（带缓存；force 强制向后端重查） */
export function getLlmModelStatus(force = false): Promise<Nvmd.LlmModelStatus> {
  if (!isLlmRuntime()) return Promise.resolve(emptyStatus());
  ensureLlmListener();
  if (!statusPromise || force) {
    const seq = ++statusSeq;
    statusPromise = llmModelStatus()
      .then((status) =>
        status && typeof status.installed === 'boolean'
          ? status
          : emptyStatus(),
      )
      .catch((err: unknown) => {
        if (seq === statusSeq) statusPromise = null;
        throw err;
      });
  }
  return statusPromise;
}

/** 导入 / 移除模型后立即生效：丢掉已启动的引擎信息、清状态缓存并通知订阅者 */
export function refreshLlmModel(): void {
  serverPromise = null;
  setEngineState('stopped');
  statusPromise = null;
  statusSeq += 1;
  changeListeners.forEach((listener) => listener());
}

/** 订阅模型变化（导入 / 移除后触发；设置页与 AI 面板共用） */
export function subscribeLlmModelChange(listener: () => void): () => void {
  changeListeners.add(listener);
  ensureLlmListener();
  return () => {
    changeListeners.delete(listener);
  };
}

// ---------------------------- 本地引擎与流式问答 ----------------------------

/** 启动本地引擎（Rust 侧已运行则直接复用），缓存端口与密钥 */
function ensureServer(): Promise<Nvmd.LlmServerInfo> {
  if (!serverPromise) {
    const promise = llmServerStart();
    serverPromise = promise;
    promise.catch(() => {
      if (serverPromise === promise) serverPromise = null;
    });
  }
  return serverPromise;
}

/** 挂载本地引擎：拉起 llama-server 并加载模型（占用内存）；重复调用复用同一次挂载 */
export async function mountLocalLlm(): Promise<void> {
  if (!isLlmRuntime()) throw new Error('LLM_NOT_AVAILABLE');
  if (mountPromise) return mountPromise;
  if (engineState === 'mounted') return;
  setEngineState('starting');
  const promise = (async () => {
    const status = await getLlmModelStatus(true);
    if (!status.installed) throw new Error('LLM_NOT_INSTALLED');
    await ensureServer();
  })();
  mountPromise = promise;
  try {
    await promise;
    setEngineState('mounted');
  } catch (err) {
    setEngineState('stopped');
    throw err;
  } finally {
    if (mountPromise === promise) mountPromise = null;
  }
}

/** 停用本地引擎：结束 llama-server 进程释放内存；下次显式挂载或提问时才会重新加载 */
export async function stopLocalLlm(): Promise<void> {
  serverPromise = null;
  setEngineState('stopped');
  if (!isLlmRuntime()) return;
  await llmServerStop();
}

class LlmHttpError extends Error {}

function abortError(): Error {
  const error = new Error('Aborted');
  error.name = 'AbortError';
  return error;
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

async function readError(response: Response): Promise<string> {
  try {
    const text = await response.text();
    try {
      const parsed = JSON.parse(text) as {
        error?: { message?: string } | string;
      };
      const message =
        typeof parsed.error === 'string' ? parsed.error : parsed.error?.message;
      if (message) return message;
    } catch {
      // 不是 JSON：直接用原始文本
    }
    return text.trim() || `HTTP ${response.status}`;
  } catch {
    return `HTTP ${response.status}`;
  }
}

/**
 * 给 Ant Design X 的 XRequest 用的 fetch：
 * 动态取本地 llama-server 的端口与访问密钥；服务被关闭或重启导致请求失败时清缓存并重试一次。
 * 取消请求时保持 AbortError，让 useXChat 把消息标记为 abort 而不是 error。
 */
export async function localLlmFetch(
  _baseURL: Parameters<typeof fetch>[0],
  options: RequestInit = {},
): Promise<Response> {
  if (!isLlmRuntime()) throw new Error('LLM_NOT_AVAILABLE');
  const signal = options.signal ?? undefined;
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (signal?.aborted) throw abortError();
    const info = await ensureServer();
    if (signal?.aborted) throw abortError();
    try {
      const headers = new Headers(options.headers);
      headers.set('Authorization', `Bearer ${info.apiKey}`);
      const response = await fetch(
        `http://127.0.0.1:${info.port}/v1/chat/completions`,
        { ...options, headers, signal: options.signal ?? null },
      );
      if (!response.ok) throw new LlmHttpError(await readError(response));
      return response;
    } catch (err) {
      if (signal?.aborted || isAbortError(err)) throw err;
      if (err instanceof LlmHttpError) throw err;
      lastError = err;
      // 服务可能已被关闭或重启：清掉缓存的端口，下一轮重新拉起
      serverPromise = null;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error(String(lastError ?? 'LLM_REQUEST_FAILED'));
}
