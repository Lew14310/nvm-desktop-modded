/**
 * 桌宠「深深」的 AI 聊天：复用应用自带的本地 AI 模块（llama-server / Qwen3.5-4B），
 * 走与首页 AI 面板同一套流式接口（localLlmFetch + buildLocalLlmMessages）。
 * 不新增任何依赖，也不在模型未导入时假装能聊。
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  LOCAL_LLM_PARAMS,
  buildLocalLlmMessages,
  getLlmEngineState,
  getLlmModelStatus,
  localLlmFetch,
  mountLocalLlm,
  subscribeLlmEngine,
  subscribeLlmModelChange,
  type LlmEngineState,
} from '@/lib/llm-engine';

export type PetChatRole = 'user' | 'assistant';

export type PetChatMessage = {
  id: string;
  role: PetChatRole;
  content: string;
  at: number;
};

/** checking 检测中 / ready 桌面端且已导入模型 / desktop-only 纯网页无本地 AI / not-installed 未导入模型 */
export type PetChatRuntime =
  | 'checking'
  | 'ready'
  | 'desktop-only'
  | 'not-installed';

const STORAGE_KEY = 'nvmd.pet.chat.v1';
const MAX_STORED_MESSAGES = 40;
const MAX_REPLY_CHARS = 600;
/** 本地 CPU 生成约 9 token/s：限制回复长度，不然等太久 */
const REPLY_MAX_TOKENS = 200;

export const PET_CHAT_SUGGESTIONS = [
  '今天吃什么好呢？',
  '给我讲个冷笑话',
  '帮我写一句 git commit',
  '陪我聊两句吧',
] as const;

function hasDesktopRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function loadMessages(): PetChatMessage[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    const list: PetChatMessage[] = [];
    for (const item of data) {
      if (!item || typeof item !== 'object') continue;
      const { id, role, content, at } = item as Partial<PetChatMessage>;
      if (
        typeof id === 'string' &&
        (role === 'user' || role === 'assistant') &&
        typeof content === 'string' &&
        content.trim() !== ''
      ) {
        list.push({
          id,
          role,
          content,
          at: typeof at === 'number' ? at : 0,
        });
      }
    }
    return list.slice(-MAX_STORED_MESSAGES);
  } catch {
    return [];
  }
}

function saveMessages(messages: PetChatMessage[]): void {
  try {
    if (!messages.length) {
      localStorage.removeItem(STORAGE_KEY);
      return;
    }
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(messages.slice(-MAX_STORED_MESSAGES)),
    );
  } catch {
    // 存储不可用就不记
  }
}

/** 人设提示词：带当前时段，尽量短（本地预填充也要时间） */
function buildPersonaPrompt(): string {
  const hour = new Date().getHours();
  const period =
    hour < 5
      ? '凌晨'
      : hour < 11
        ? '上午'
        : hour < 14
          ? '中午'
          : hour < 18
            ? '下午'
            : hour < 23
              ? '晚上'
              : '深夜';
  return (
    `你是 nvm-desktop 的桌面宠物「深深」，蓝发鲸鱼耳的女仆，俏皮黏人，自称深深，叫用户主人。现在是${period}。` +
    '用中文口语回答，可爱简短：一般 1~2 句、不超过 60 字，不要列表、标题和 Markdown；' +
    '主人是前端开发者，被问代码时直接给要点；不知道就直说，别编造。'
  );
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === 'string' ? error : '';
}

function friendlyError(error: unknown): string {
  const code = errorText(error);
  if (code.includes('LLM_NOT_INSTALLED'))
    return '还没导入本地模型，去「设置 → 翻译」导入一个吧';
  if (code.includes('LLM_NOT_AVAILABLE')) return '本地 AI 只在桌面端可用';
  return code ? `本地 AI 开小差了：${code}` : '本地 AI 开小差了';
}

export type PetChatCallbacks = {
  /** 发出提问、开始等待回复（用来切动作 / 气泡） */
  onRequestStart?: () => void;
  /** 回复结束；aborted 为真表示主人中途叫停 */
  onReply?: (text: string, aborted: boolean) => void;
  /** 请求失败（文案已整理好） */
  onError?: (message: string) => void;
};

export type PetChatController = {
  runtime: PetChatRuntime;
  engine: LlmEngineState;
  modelName: string;
  messages: PetChatMessage[];
  streaming: boolean;
  error: string;
  send: (text: string) => void;
  stop: () => void;
  clear: () => void;
  mount: () => void;
  dismissError: () => void;
};

export function usePetChat(callbacks: PetChatCallbacks): PetChatController {
  const [runtime, setRuntime] = useState<PetChatRuntime>(() =>
    hasDesktopRuntime() ? 'checking' : 'desktop-only',
  );
  const [engine, setEngine] = useState<LlmEngineState>(getLlmEngineState);
  const [modelName, setModelName] = useState('');
  const [messages, setMessages] = useState<PetChatMessage[]>(loadMessages);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState('');

  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const runtimeRef = useRef(runtime);
  runtimeRef.current = runtime;
  const streamingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const botIdRef = useRef('');

  // 模型状态 + 引擎挂载状态（与首页 AI 面板共享同一份模块级状态）
  useEffect(() => {
    if (!hasDesktopRuntime()) return;
    let alive = true;
    const sync = (force: boolean) => {
      getLlmModelStatus(force)
        .then((status) => {
          if (!alive) return;
          setModelName(status.name);
          setRuntime(status.installed ? 'ready' : 'not-installed');
        })
        .catch(() => {
          if (alive) setRuntime('desktop-only');
        });
    };
    sync(false);
    const offModel = subscribeLlmModelChange(() => sync(true));
    const offEngine = subscribeLlmEngine(() => setEngine(getLlmEngineState()));
    return () => {
      alive = false;
      offModel();
      offEngine();
    };
  }, []);

  // 持久化（防抖）
  useEffect(() => {
    const timer = window.setTimeout(() => saveMessages(messages), 200);
    return () => window.clearTimeout(timer);
  }, [messages]);

  // 组件卸载时停掉进行中的请求
  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    [],
  );

  const mount = useCallback(() => {
    setError('');
    mountLocalLlm().catch((err: unknown) => {
      setError(friendlyError(err));
      callbacksRef.current.onError?.(friendlyError(err));
    });
  }, []);

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const clear = useCallback(() => {
    abortRef.current?.abort();
    setMessages([]);
    setError('');
    saveMessages([]);
  }, []);

  const dismissError = useCallback(() => setError(''), []);

  const send = useCallback((raw: string) => {
    const text = raw.trim();
    if (!text || streamingRef.current) return;
    if (runtimeRef.current === 'checking') return;
    if (runtimeRef.current === 'desktop-only') {
      const message = '本地 AI 只在桌面端可用';
      setError(message);
      callbacksRef.current.onError?.(message);
      return;
    }
    if (runtimeRef.current === 'not-installed') {
      const message = friendlyError(new Error('LLM_NOT_INSTALLED'));
      setError(message);
      callbacksRef.current.onError?.(message);
      return;
    }

    setError('');
    const now = Date.now();
    const userMessage: PetChatMessage = {
      id: `u${now}-${Math.random().toString(36).slice(2, 7)}`,
      role: 'user',
      content: text,
      at: now,
    };
    const botMessage: PetChatMessage = {
      id: `a${now}-${Math.random().toString(36).slice(2, 7)}`,
      role: 'assistant',
      content: '',
      at: now,
    };
    botIdRef.current = botMessage.id;
    const history = [...messagesRef.current, userMessage];
    setMessages(history.concat(botMessage));
    streamingRef.current = true;
    setStreaming(true);
    callbacksRef.current.onRequestStart?.();

    const controller = new AbortController();
    abortRef.current = controller;

    void (async () => {
      let answer = '';
      let failure: unknown = null;
      let aborted = false;
      try {
        if (getLlmEngineState() !== 'mounted') {
          await mountLocalLlm();
        }
        if (controller.signal.aborted) throw new Error('aborted');
        const response = await localLlmFetch(
          'http://127.0.0.1/v1/chat/completions',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...LOCAL_LLM_PARAMS,
              max_tokens: REPLY_MAX_TOKENS,
              messages: buildLocalLlmMessages(history, '', {
                system: buildPersonaPrompt(),
                latestChars: 1200,
                historyChars: 180,
              }),
            }),
            signal: controller.signal,
          },
        );
        const reader = response.body?.getReader();
        if (!reader) throw new Error('本地 AI 没有返回内容');
        const decoder = new TextDecoder();
        let buffer = '';
        const botId = botMessage.id;
        const consumeLine = (line: string) => {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) return;
          const data = trimmed.slice(5).trim();
          if (!data || data === '[DONE]') return;
          try {
            const parsed = JSON.parse(data) as {
              choices?: Array<{ delta?: { content?: unknown } }>;
            };
            const piece = parsed.choices?.[0]?.delta?.content;
            if (
              typeof piece === 'string' &&
              piece &&
              answer.length < MAX_REPLY_CHARS
            ) {
              answer = (answer + piece).slice(0, MAX_REPLY_CHARS);
              setMessages((prev) =>
                prev.map((item) =>
                  item.id === botId ? { ...item, content: answer } : item,
                ),
              );
            }
          } catch {
            // 忽略非 JSON 心跳
          }
        };
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) consumeLine(line);
        }
        buffer += decoder.decode();
        if (buffer) consumeLine(buffer);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          aborted = true;
        } else if (controller.signal.aborted) {
          aborted = true;
        } else {
          failure = err;
        }
      } finally {
        streamingRef.current = false;
        setStreaming(false);
        if (abortRef.current === controller) abortRef.current = null;
      }

      const botId = botMessage.id;
      const trimmed = answer.trim();
      if (failure) {
        const message = friendlyError(failure);
        // 出错就不留空气泡：删掉占位消息并把错误写到面板上
        setMessages((prev) => prev.filter((item) => item.id !== botId));
        setError(message);
        callbacksRef.current.onError?.(message);
        return;
      }
      if (!trimmed) {
        setMessages((prev) => prev.filter((item) => item.id !== botId));
        if (!aborted) {
          const message = '本地 AI 没有回答，再问一次试试？';
          setError(message);
          callbacksRef.current.onError?.(message);
        }
        return;
      }
      callbacksRef.current.onReply?.(trimmed, aborted);
    })();
  }, []);

  return {
    runtime,
    engine,
    modelName,
    messages,
    streaming,
    error,
    send,
    stop,
    clear,
    mount,
    dismissError,
  };
}
