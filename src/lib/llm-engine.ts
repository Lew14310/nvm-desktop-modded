/**
 * 本地大模型（Qwen3.5-4B GGUF）客户端：
 * - 模型在「设置 → 翻译」导入为 zip / gguf，Rust 解压到数据目录；推理引擎 llama-server 随应用内置
 * - 首次提问才启动本地引擎（127.0.0.1 随机端口 + 随机密钥），前端直接流式请求 SSE
 * - 模型变更（导入 / 移除）发事件，这里清缓存并通知订阅者；通讯全部在本机，不经过网络
 */
import { llmModelStatus, llmServerStart } from '@/services/cmds';

const LLM_CHANGED_EVENT = 'nvmd-llm-changed';

export type LlmChatMessage = {
  role: 'user' | 'assistant';
  content: string;
};

/** 系统提示词尽量短：本地 CPU 上 prompt 处理也要时间，同时压短回答避免等太久 */
const SYSTEM_PROMPT =
  '你是 nvm-desktop 的本地 AI 助手，擅长前端/后端代码报错、API 用法与参数查询。' +
  '直接给结论和可执行步骤，简短列点，一般不超过 100 字、最多 150 字，代码只给最小关键片段；' +
  '中文提问用中文回答，英文提问用英文回答；不确定就直说。';

/**
 * 本地 CPU 推理限制：预填充约 80 token/s、生成约 9 token/s，
 * 历史只带最近几轮且截断（最新提问保留更多原文），否则每轮预填充就要几十秒
 */
const MAX_HISTORY = 4;
const MAX_LATEST_CHARS = 1200;
const MAX_HISTORY_CHARS = 300;
const MAX_OUTPUT_TOKENS = 256;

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

// ---------------------------- 状态与变更通知 ----------------------------

let statusPromise: Promise<Nvmd.LlmModelStatus> | null = null;
let statusSeq = 0;
let statusListening = false;
let serverPromise: Promise<Nvmd.LlmServerInfo> | null = null;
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

/** 提前拉起本地引擎并加载模型（打开 AI 面板时调用），首次提问就不用再等加载 */
export async function prewarmLocalLlm(): Promise<void> {
  if (!isLlmRuntime()) return;
  try {
    const status = await getLlmModelStatus();
    if (status.installed) await ensureServer();
  } catch {
    // 预热失败不提示：真正提问时会重新启动并给出明确错误
  }
}

function abortError(): Error {
  const error = new Error('Aborted');
  error.name = 'AbortError';
  return error;
}

async function errorText(response: Response): Promise<string> {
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

export type AskLocalLlmOptions = {
  /** 对话历史（最后一条为用户最新提问），只取最近几轮、截断超长消息 */
  messages: LlmChatMessage[];
  /** 每收到一段增量内容回调一次，参数为拼接后的完整回答 */
  onDelta?: (full: string) => void;
  signal?: AbortSignal;
};

/**
 * 向本地大模型提问并流式返回回答；取消时抛 AbortError。
 * 首次调用会拉起 llama-server 并加载模型（约几秒），之后复用同一进程。
 */
export async function askLocalLlm({
  messages,
  onDelta,
  signal,
}: AskLocalLlmOptions): Promise<string> {
  if (!isLlmRuntime()) throw new Error('LLM_NOT_AVAILABLE');
  if (signal?.aborted) throw abortError();

  const recent = messages
    .filter((message) => message.content.trim())
    .slice(-MAX_HISTORY);
  const history = recent.map((message, index) => ({
    role: message.role,
    content: message.content.slice(
      0,
      index === recent.length - 1 ? MAX_LATEST_CHARS : MAX_HISTORY_CHARS,
    ),
  }));
  if (!history.length) return '';

  const body = JSON.stringify({
    model: 'local',
    messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...history],
    temperature: 0.4,
    top_p: 0.9,
    max_tokens: MAX_OUTPUT_TOKENS,
    stream: true,
    // Qwen3.5 默认会先输出思考过程，问答应关闭思考，否则首字要等很久
    chat_template_kwargs: { enable_thinking: false },
  });

  let response: Response | null = null;
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (signal?.aborted) throw abortError();
    const info = await ensureServer();
    if (signal?.aborted) throw abortError();
    try {
      const next = await fetch(
        `http://127.0.0.1:${info.port}/v1/chat/completions`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${info.apiKey}`,
          },
          body,
          signal,
        },
      );
      response = next;
      break;
    } catch (err) {
      if (signal?.aborted) throw err;
      lastError = err;
      // 服务可能已被关闭或重启：清掉缓存的端口，下一轮重新拉起
      serverPromise = null;
    }
  }
  if (!response) {
    throw new Error(
      lastError instanceof Error ? lastError.message : String(lastError),
    );
  }
  if (!response.ok) {
    throw new Error(await errorText(response));
  }
  if (!response.body) {
    throw new Error('本地模型没有返回内容');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let full = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf('\n');
      while (newline >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (line.startsWith('data:')) {
          const payload = line.slice(5).trim();
          if (payload && payload !== '[DONE]') {
            try {
              const chunk = JSON.parse(payload) as {
                choices?: Array<{
                  delta?: { content?: string | null };
                }>;
              };
              const delta = chunk.choices?.[0]?.delta?.content;
              if (delta) {
                full += delta;
                onDelta?.(full);
              }
            } catch {
              // 截断或非标准帧：忽略这一行，继续读后续流
            }
          }
        }
        newline = buffer.indexOf('\n');
      }
    }
  } catch (err) {
    if (signal?.aborted) throw abortError();
    throw err;
  } finally {
    reader.releaseLock();
  }
  if (signal?.aborted) throw abortError();
  return full;
}
