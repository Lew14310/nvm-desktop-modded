import {
  Bubble,
  Conversations,
  Prompts,
  Sender,
  Think,
  Welcome,
  XProvider,
  type BubbleItemType,
  type BubbleListProps,
  type ConversationItemType,
  type PromptsItemType,
} from '@ant-design/x';
import {
  OpenAIChatProvider,
  XRequest,
  useXChat,
  type SSEFields,
  type TransformMessage,
  type XModelMessage,
  type XModelParams,
  type XRequestOptions,
} from '@ant-design/x-sdk';
import type { MenuProps } from 'antd';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  Copy,
  Download,
  Eraser,
  FileText,
  LoaderCircle,
  MessageSquare,
  Paperclip,
  Pencil,
  Plus,
  Power,
  Sparkles,
  Square,
  Trash2,
  WandSparkles,
  X,
} from 'lucide-react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type FC,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { MarkdownView } from '@/components/markdown-view';
import { Button } from '@/components/ui';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import {
  CONVERSATIONS_CHANGE_EVENT,
  CONVERSATIONS_KEY,
  SKILLS_CHANGE_EVENT,
  SKILLS_KEY,
} from '@/lib/appearance-prefs';
import { useAntdTheme } from '@/lib/antd-theme';
import {
  LOCAL_LLM_PARAMS,
  buildLocalLlmMessages,
  getLlmEngineState,
  getLlmModelStatus,
  localLlmFetch,
  mountLocalLlm,
  stopLocalLlm,
  subscribeLlmEngine,
  subscribeLlmModelChange,
  type LlmEngineState,
} from '@/lib/llm-engine';
import {
  MAX_ENABLED_SKILLS,
  buildSkillPrompt,
  downloadSkill,
  loadSkills,
  readSkillFiles,
  saveSkills,
  type LlmSkill,
} from '@/lib/llm-skills';
import { cn } from '@/lib/utils';

const EXAMPLE_KEYS = [
  'Llm-Example-1',
  'Llm-Example-2',
  'Llm-Example-3',
  'Llm-Example-4',
] as const;

/** 对话记录持久化（与浏览器预览同步通道共用同一键） */
const STORAGE_KEY = CONVERSATIONS_KEY;
const MAX_CONVERSATIONS = 40;
const MAX_MESSAGES_PER_CONVERSATION = 80;
const MAX_TITLE_CHARS = 26;

/** 文件识别：纯文本模型只接受可读取的文本/代码文件，限制体积避免撑爆本地 CPU 预填充 */
const MAX_ATTACH_FILES = 5;
const MAX_ATTACH_BYTES = 256 * 1024;
const MAX_ATTACH_TOTAL_CHARS = 6000;
const MAX_ATTACH_FILE_CHARS = 6000;
const TEXT_EXTENSIONS =
  '.c,.cc,.cpp,.cs,.css,.go,.h,.htm,.html,.java,.js,.json,.jsonc,.jsx,.less,.log,.lua,.md,.py,.rb,.rs,.sass,.scss,.sh,.sql,.svg,.toml,.ts,.tsx,.txt,.vue,.xml,.yaml,.yml';
const TEXT_EXT_RE = new RegExp(
  `\\.(${TEXT_EXTENSIONS.slice(1).replaceAll(',.', '|')})$`,
  'i',
);

type AttachedFile = {
  name: string;
  size: number;
  content: string;
};

/** 读取用户选择的文件为文本；二进制 / 超限文件跳过并返回提示 */
async function readAttachments(
  files: FileList | File[],
): Promise<{ accepted: AttachedFile[]; rejected: string[] }> {
  const accepted: AttachedFile[] = [];
  const rejected: string[] = [];
  let totalChars = 0;
  for (const file of Array.from(files).slice(0, MAX_ATTACH_FILES)) {
    if (
      file.size > MAX_ATTACH_BYTES ||
      (file.name && !TEXT_EXT_RE.test(file.name))
    ) {
      rejected.push(file.name);
      continue;
    }
    try {
      const raw = await file.text();
      if (raw.includes('\0')) {
        rejected.push(file.name);
        continue;
      }
      const remaining = Math.min(
        MAX_ATTACH_FILE_CHARS,
        MAX_ATTACH_TOTAL_CHARS - totalChars,
      );
      if (remaining <= 0) {
        rejected.push(file.name);
        continue;
      }
      const content = raw.slice(0, remaining);
      totalChars += content.length;
      accepted.push({ name: file.name, size: file.size, content });
    } catch {
      rejected.push(file.name);
    }
  }
  return { accepted, rejected };
}

/**
 * 把附件格式化为可直接送进本地模型的上下文片段。
 * 用长度前缀而非代码围栏，避免文件内容自身含 ``` 时把展示层解析截断。
 */
function formatAttachments(
  files: ReadonlyArray<{ name: string; content: string }>,
): string {
  return files
    .map(
      (file) =>
        `【文件：${file.name}|${file.content.length}】\n${file.content}`,
    )
    .join('\n\n');
}
type DisplayFile = { name: string; content: string };

/** 从用户消息 content 开头顺序拆出附件块，供气泡以文件卡片展示、正文只留用户输入 */
function splitUserContent(content: string): {
  files: DisplayFile[];
  text: string;
} {
  const files: DisplayFile[] = [];
  const head = /^【文件：([^】|\n]+)\|(\d+)】\n/;
  let pos = 0;
  while (pos < content.length) {
    const match = head.exec(content.slice(pos));
    if (!match) break;
    const len = Number(match[2]);
    const bodyStart = pos + match[0].length;
    if (!Number.isFinite(len) || len < 0 || bodyStart + len > content.length) {
      break;
    }
    files.push({
      name: match[1],
      content: content.slice(bodyStart, bodyStart + len),
    });
    pos = bodyStart + len;
    if (content.startsWith('\n\n', pos)) pos += 2;
    else break;
  }
  if (files.length) return { files, text: content.slice(pos).trim() };

  // 兼容历史围栏格式「【文件：name】\n```\n…\n```」
  const legacy = content.replace(
    /【文件：([^】\n]+)】\n```\n([\s\S]*?)\n```/g,
    (_, name: string, body: string) => {
      files.push({ name, content: body });
      return '';
    },
  );
  return { files, text: legacy.trim() };
}

/** 用户气泡里的文件卡片：默认折叠，点击展开查看内容 */
function UserFileCard({ file }: { file: DisplayFile }) {
  const [open, setOpen] = useState(false);
  const { t } = useTranslation();
  return (
    <div className={`nvmd-ai-file-card${open ? ' is-open' : ''}`}>
      <button
        type='button'
        className='nvmd-ai-file-card-head'
        aria-expanded={open}
        title={open ? t('Llm-File-Collapse') : t('Llm-File-Expand')}
        onClick={() => setOpen((v) => !v)}
      >
        <FileText className='size-4' aria-hidden='true' />
        <span className='nvmd-ai-file-card-name'>{file.name}</span>
        <ChevronDown
          className='size-3.5 nvmd-ai-file-card-arrow'
          aria-hidden='true'
        />
      </button>
      {open ? (
        <pre className='nvmd-ai-file-card-body'>{file.content}</pre>
      ) : null}
    </div>
  );
}

type LlmOutput = Partial<Record<SSEFields, unknown>>;
type LocalLlmMessage = XModelMessage & { reasoning?: string };

type StoredLlmMessage = {
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
};

type StoredConversation = {
  id: string;
  title: string;
  messages: StoredLlmMessage[];
  updatedAt: number;
};

type ConversationStore = {
  version: 1;
  activeKey: string;
  conversations: StoredConversation[];
};

/**
 * Ant Design X 的 OpenAI 兼容 provider：
 * - 重写请求参数：历史交给 buildLocalLlmMessages 截断并补上系统提示词，避免本地 CPU 预填充过慢
 * - 重写消息转换：把流式 delta.reasoning_content 累积到消息的 reasoning 字段，供 Think 组件展示
 */
class LocalLlmChatProvider extends OpenAIChatProvider<
  LocalLlmMessage,
  XModelParams,
  LlmOutput
> {
  /** 每次请求前读取最新的已启用技能提示（技能开关变化不重建 provider） */
  getSkillPrompt: () => string = () => '';

  transformParams(
    requestParams: Partial<XModelParams>,
    options: XRequestOptions<XModelParams, LlmOutput, LocalLlmMessage>,
  ): XModelParams {
    const merged = super.transformParams(requestParams, options);
    return {
      ...merged,
      messages: buildLocalLlmMessages(
        merged.messages ?? [],
        this.getSkillPrompt(),
      ),
    };
  }

  transformMessage(
    info: TransformMessage<LocalLlmMessage, LlmOutput>,
  ): LocalLlmMessage {
    const base = super.transformMessage(info);
    let reasoningDelta = '';
    try {
      let parsed: unknown = null;
      if (
        info.responseHeaders.get('content-type')?.includes('text/event-stream')
      ) {
        const data = (info.chunk as { data?: unknown } | undefined)?.data;
        if (typeof data === 'string' && data.trim() !== '[DONE]') {
          parsed = JSON.parse(data);
        }
      } else {
        parsed = info.chunk ?? null;
      }
      const choices = (parsed as { choices?: unknown } | null)?.choices;
      if (Array.isArray(choices)) {
        for (const choice of choices) {
          const item = choice as {
            delta?: Record<string, unknown>;
            message?: Record<string, unknown>;
          };
          const piece = item.delta ?? item.message;
          if (!piece) continue;
          if (typeof piece.reasoning_content === 'string') {
            reasoningDelta += piece.reasoning_content;
          } else if (typeof piece.reasoning === 'string') {
            reasoningDelta += piece.reasoning;
          }
        }
      }
    } catch {
      // 非法 chunk 忽略，保留正文部分
    }
    return {
      ...base,
      reasoning: `${info.originMessage?.reasoning ?? ''}${reasoningDelta}`,
    };
  }
}

function createChatProvider(
  onError: (message: string) => void,
  getSkillPrompt: () => string,
) {
  const provider = new LocalLlmChatProvider({
    request: XRequest<XModelParams, LlmOutput, LocalLlmMessage>(
      'http://127.0.0.1/v1/chat/completions',
      {
        manual: true,
        params: LOCAL_LLM_PARAMS,
        fetch: localLlmFetch,
        callbacks: {
          onSuccess: () => undefined,
          onError: (error) => {
            if (error.name !== 'AbortError') onError(error.message);
          },
        },
      },
    ),
  });
  provider.getSkillPrompt = getSkillPrompt;
  return provider;
}

// ---------------------------- 本地对话持久化 ----------------------------

function newConversationId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return `conv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createEmptyConversation(): StoredConversation {
  return {
    id: newConversationId(),
    title: '',
    messages: [],
    updatedAt: Date.now(),
  };
}

function normalizeStoredMessage(value: unknown): StoredLlmMessage | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Partial<StoredLlmMessage>;
  if (item.role !== 'user' && item.role !== 'assistant') return null;
  const content = typeof item.content === 'string' ? item.content : '';
  const reasoning =
    typeof item.reasoning === 'string' ? item.reasoning : undefined;
  if (!content.trim() && !(reasoning ?? '').trim()) return null;
  return {
    role: item.role,
    content,
    ...(reasoning ? { reasoning } : {}),
  };
}

function loadConversationStore(): ConversationStore {
  const fallback = (): ConversationStore => {
    const empty = createEmptyConversation();
    return { version: 1, activeKey: empty.id, conversations: [empty] };
  };
  if (typeof window === 'undefined') return fallback();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback();
    const data = JSON.parse(raw) as Partial<ConversationStore>;
    if (!data || typeof data !== 'object') return fallback();
    const rawConversations = data.conversations;
    if (!Array.isArray(rawConversations)) return fallback();
    const conversations: StoredConversation[] = [];
    for (const entry of rawConversations) {
      if (!entry || typeof entry !== 'object') continue;
      const item = entry as Partial<StoredConversation>;
      if (typeof item.id !== 'string' || !item.id) continue;
      const messages: StoredLlmMessage[] = [];
      if (Array.isArray(item.messages)) {
        for (const rawMessage of item.messages) {
          const message = normalizeStoredMessage(rawMessage);
          if (message) messages.push(message);
        }
      }
      conversations.push({
        id: item.id,
        title: typeof item.title === 'string' ? item.title : '',
        messages: messages.slice(-MAX_MESSAGES_PER_CONVERSATION),
        updatedAt:
          typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
      });
      if (conversations.length >= MAX_CONVERSATIONS) break;
    }
    if (!conversations.length) return fallback();
    const storedActiveKey =
      typeof data.activeKey === 'string' ? data.activeKey : '';
    const activeKey =
      storedActiveKey &&
      conversations.some((conversation) => conversation.id === storedActiveKey)
        ? storedActiveKey
        : conversations[0].id;
    return { version: 1, activeKey, conversations };
  } catch {
    return fallback();
  }
}

function deriveConversationTitle(messages: StoredLlmMessage[]): string {
  const first = messages.find(
    (message) => message.role === 'user' && message.content.trim(),
  );
  if (!first) return '';
  const { files, text } = splitUserContent(first.content);
  const raw = text || files[0]?.name || '';
  const clean = raw.replace(/\s+/g, ' ').trim();
  return clean.length > MAX_TITLE_CHARS
    ? `${clean.slice(0, MAX_TITLE_CHARS)}…`
    : clean;
}

function sameStoredMessages(
  left: StoredLlmMessage[],
  right: StoredLlmMessage[],
): boolean {
  if (left.length !== right.length) return false;
  return left.every(
    (message, index) =>
      message.role === right[index].role &&
      message.content === right[index].content &&
      (message.reasoning ?? '') === (right[index].reasoning ?? ''),
  );
}

function toStoredMessages(
  messages: ReadonlyArray<{ message: LocalLlmMessage; status: string }>,
): StoredLlmMessage[] {
  const result: StoredLlmMessage[] = [];
  for (const entry of messages) {
    if (entry.status === 'loading') continue;
    const role = entry.message.role === 'user' ? 'user' : 'assistant';
    const content =
      typeof entry.message.content === 'string' ? entry.message.content : '';
    const reasoning =
      typeof entry.message.reasoning === 'string'
        ? entry.message.reasoning
        : '';
    if (!content.trim() && !reasoning.trim()) continue;
    result.push({
      role,
      content,
      ...(reasoning ? { reasoning } : {}),
    });
  }
  return result.slice(-MAX_MESSAGES_PER_CONVERSATION);
}

function messageText(content: XModelMessage['content']): string {
  if (typeof content === 'string') return content;
  return content && typeof content === 'object' && 'text' in content
    ? String(content.text ?? '')
    : '';
}

// ---------------------------- 单个对话会话 ----------------------------

export type AiChatSessionHandle = {
  clear: () => void;
  stop: () => void;
};

type QueuedMessage = {
  id: string;
  content: string;
  text: string;
  files: number;
};

type AiChatSessionProps = {
  conversationId: string;
  initialMessages: StoredLlmMessage[];
  onPersist: (id: string, messages: StoredLlmMessage[]) => void;
  onBusyChange: (busy: boolean) => void;
  getSkillPrompt: () => string;
  footerActions?: ReactNode;
};

const AiChatSession = forwardRef<AiChatSessionHandle, AiChatSessionProps>(
  function AiChatSession(
    {
      conversationId,
      initialMessages,
      onPersist,
      onBusyChange,
      getSkillPrompt,
      footerActions,
    },
    ref,
  ) {
    const { t } = useTranslation();
    const [, copyValue] = useCopyToClipboard();
    const [input, setInput] = useState('');
    const [attachments, setAttachments] = useState<AttachedFile[]>([]);
    const [attachError, setAttachError] = useState('');
    const [errorText, setErrorText] = useState('');
    const [copiedId, setCopiedId] = useState<string | number | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const aliveRef = useRef(true);
    const abortRef = useRef<() => void>(() => {});
    const inFlightRef = useRef(false);
    const queueRef = useRef<QueuedMessage[]>([]);
    const [queue, setQueue] = useState<QueuedMessage[]>([]);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editingText, setEditingText] = useState('');
    const prevBusyRef = useRef(false);
    const dispatchRef = useRef<(content: string) => void>(() => {});
    const queueCount = queue.length;

    /** 同步更新队列 state 与 ref，保证派发下降沿读到最新值 */
    const applyQueue = (
      updater: (prev: QueuedMessage[]) => QueuedMessage[],
    ) => {
      const next = updater(queueRef.current);
      queueRef.current = next;
      setQueue(next);
    };

    const [provider] = useState(() =>
      createChatProvider((message) => setErrorText(message), getSkillPrompt),
    );

    const [defaultMessages] = useState(() =>
      initialMessages.map((message, index) => ({
        id: `${conversationId}-${index}`,
        status: (message.role === 'user' ? 'local' : 'success') as
          | 'local'
          | 'success',
        message: {
          role: message.role,
          content: message.content,
          ...(message.reasoning ? { reasoning: message.reasoning } : {}),
        },
      })),
    );

    const { parsedMessages, onRequest, abort, isRequesting, setMessages } =
      useXChat<LocalLlmMessage, LocalLlmMessage, XModelParams, LlmOutput>({
        provider,
        defaultMessages,
        requestPlaceholder: { role: 'assistant', content: '' },
      });

    const busy = isRequesting;

    /** 真正发出一条请求；队列里的消息由「请求结束」下降沿依次派发 */
    const dispatch = (content: string) => {
      inFlightRef.current = true;
      setErrorText('');
      onRequest({ messages: [{ role: 'user', content }] });
    };
    dispatchRef.current = dispatch;

    useEffect(() => {
      abortRef.current = abort;
    });

    // 上一条请求结束（busy true→false）时，自动把队列下一条顶上去
    useEffect(() => {
      const wasBusy = prevBusyRef.current;
      prevBusyRef.current = busy;
      if (!wasBusy || busy || !aliveRef.current) return;
      const next = queueRef.current[0];
      if (!next) {
        inFlightRef.current = false;
        return;
      }
      applyQueue((prev) => prev.slice(1));
      dispatchRef.current(next.content);
    }, [busy]);

    useEffect(() => {
      aliveRef.current = true;
      return () => {
        aliveRef.current = false;
      };
    }, []);

    useEffect(() => {
      onBusyChange(busy || queueCount > 0);
    }, [busy, queueCount, onBusyChange]);

    useEffect(() => () => onBusyChange(false), [onBusyChange]);

    const storedMessages = useMemo(
      () => toStoredMessages(parsedMessages),
      [parsedMessages],
    );
    const storedRef = useRef(storedMessages);
    storedRef.current = storedMessages;
    const persistRef = useRef(onPersist);
    persistRef.current = onPersist;
    const lastPersistRef = useRef(0);
    const pendingPersistRef = useRef<number | null>(null);

    // 流式输出时节流写入（约每 400ms 一次），避免每个 token 都触发父级重渲染与 localStorage 写入
    useEffect(() => {
      const flush = () => {
        if (pendingPersistRef.current !== null) {
          window.clearTimeout(pendingPersistRef.current);
          pendingPersistRef.current = null;
        }
        lastPersistRef.current = Date.now();
        persistRef.current(conversationId, storedRef.current);
      };
      const elapsed = Date.now() - lastPersistRef.current;
      if (elapsed >= 400) {
        flush();
      } else if (pendingPersistRef.current === null) {
        pendingPersistRef.current = window.setTimeout(flush, 400 - elapsed);
      }
    }, [conversationId, storedMessages]);

    // 切换对话 / 卸载时保存最后一批内容，清空队列并中止还在生成的请求
    useEffect(
      () => () => {
        if (pendingPersistRef.current !== null) {
          window.clearTimeout(pendingPersistRef.current);
          pendingPersistRef.current = null;
        }
        queueRef.current = [];
        if (inFlightRef.current) abortRef.current();
        persistRef.current(conversationId, storedRef.current);
      },
      [conversationId],
    );

    const clear = useCallback(() => {
      if (inFlightRef.current) return;
      applyQueue(() => []);
      setEditingId(null);
      setMessages([]);
      setErrorText('');
      setCopiedId(null);
    }, [setMessages]);

    const stop = useCallback(() => {
      applyQueue(() => []);
      setEditingId(null);
      abort();
    }, [abort]);

    useImperativeHandle(ref, () => ({ clear, stop }), [clear, stop]);

    const handleFiles = async (files: FileList | File[] | null) => {
      if (!files || !files.length) return;
      const { accepted, rejected } = await readAttachments(files);
      if (!aliveRef.current) return;
      if (accepted.length) {
        setAttachments((prev) =>
          [...prev, ...accepted].slice(0, MAX_ATTACH_FILES),
        );
        setAttachError('');
      }
      if (rejected.length) {
        setAttachError(t('Llm-Attach-Rejected', { count: rejected.length }));
      }
    };

    const send = (raw?: string) => {
      const text = (raw ?? input).trim();
      if (!text && !attachments.length) return;
      const parts: string[] = [];
      if (attachments.length) parts.push(formatAttachments(attachments));
      if (text) parts.push(text);
      const content = parts.join('\n\n');
      setInput('');
      setAttachments([]);
      setAttachError('');
      if (inFlightRef.current) {
        applyQueue((prev) => [
          ...prev,
          {
            id: newConversationId(),
            content,
            text,
            files: attachments.length,
          },
        ]);
        return;
      }
      dispatch(content);
    };

    const queueMove = (id: string, delta: number) => {
      applyQueue((prev) => {
        const index = prev.findIndex((item) => item.id === id);
        const target = index + delta;
        if (index < 0 || target < 0 || target >= prev.length) return prev;
        const next = [...prev];
        [next[index], next[target]] = [next[target], next[index]];
        return next;
      });
    };

    const queueRemove = (id: string) => {
      applyQueue((prev) => prev.filter((item) => item.id !== id));
      if (editingId === id) setEditingId(null);
    };

    const queueStartEdit = (item: QueuedMessage) => {
      setEditingId(item.id);
      setEditingText(item.text);
    };

    const queueSaveEdit = (id: string) => {
      const text = editingText.trim();
      applyQueue((prev) =>
        prev.flatMap((item) => {
          if (item.id !== id) return [item];
          const { files } = splitUserContent(item.content);
          if (!text && !files.length) return [];
          const parts: string[] = [];
          if (files.length) parts.push(formatAttachments(files));
          if (text) parts.push(text);
          return [{ ...item, content: parts.join('\n\n'), text }];
        }),
      );
      setEditingId(null);
    };

    const copyEntry = async (id: string | number, text: string) => {
      if (!text) return;
      const ok = await copyValue(text);
      if (!ok) return;
      setCopiedId(id);
      window.setTimeout(() => {
        if (aliveRef.current) {
          setCopiedId((current) => (current === id ? null : current));
        }
      }, 1600);
    };

    const promptItems = useMemo<PromptsItemType[]>(
      () => EXAMPLE_KEYS.map((key) => ({ key, label: t(key) })),
      [t],
    );

    const roles = useMemo<NonNullable<BubbleListProps['role']>>(
      () => ({
        user: { placement: 'end', variant: 'filled', shape: 'corner' },
        ai: {
          placement: 'start',
          variant: 'outlined',
          shape: 'corner',
          avatar: (
            <span className='nvmd-ai-avatar' aria-hidden='true'>
              <Sparkles className='size-3.5' />
            </span>
          ),
          loadingRender: () => (
            <span className='nvmd-ai-typing'>
              <LoaderCircle
                className='size-3.5 animate-spin motion-reduce:animate-none'
                aria-hidden='true'
              />
              {t('Llm-Thinking')}
            </span>
          ),
        },
      }),
      [t],
    );

    const items: BubbleItemType[] = parsedMessages.map(
      ({ id, message, status: messageStatus }) => {
        const isUser = message.role === 'user';
        const content = messageText(message.content);
        const reasoning =
          typeof message.reasoning === 'string' ? message.reasoning.trim() : '';
        const waiting =
          !isUser &&
          (messageStatus === 'loading' ||
            (messageStatus === 'updating' && !content && !reasoning));
        const item: BubbleItemType = {
          key: id,
          role: isUser ? 'user' : 'ai',
          content,
          status: messageStatus,
          loading: waiting,
          streaming:
            !isUser && messageStatus === 'updating' && Boolean(content),
        };
        if (isUser) {
          const { files, text } = splitUserContent(content);
          if (files.length) {
            item.content = text;
            item.contentRender = () => (
              <div className='nvmd-ai-user-body'>
                {files.map((file, index) => (
                  <UserFileCard key={`${file.name}-${index}`} file={file} />
                ))}
                {text ? (
                  <span className='nvmd-ai-user-text'>{text}</span>
                ) : null}
              </div>
            );
          }
        } else {
          const thinking = messageStatus === 'updating' && !content;
          item.contentRender = () => (
            <>
              {reasoning ? (
                <Think
                  className='nvmd-ai-think'
                  title={
                    thinking
                      ? t('Llm-Thinking-Process')
                      : t('Llm-Thought-Process')
                  }
                  loading={thinking}
                  blink={thinking}
                  defaultExpanded={thinking}
                >
                  <div className='nvmd-ai-think-body'>{reasoning}</div>
                </Think>
              ) : null}
              {content ? (
                <MarkdownView
                  content={content}
                  streaming={
                    messageStatus === 'updating'
                      ? {
                          hasNextChunk: true,
                          incompleteMarkdown: 'complete',
                          enableAnimation: true,
                          animationConfig: {
                            splitBy: 'sentence',
                            maxSentenceChars: 100,
                          },
                        }
                      : false
                  }
                />
              ) : null}
              {messageStatus === 'error' ? (
                <span className='nvmd-ai-error'>
                  {t('Llm-Error-Detail', {
                    error: errorText || t('Llm-Error'),
                  })}
                </span>
              ) : null}
              {messageStatus === 'abort' ? (
                <span className='nvmd-ai-stopped'>{t('Llm-Stopped')}</span>
              ) : null}
            </>
          );
          if (content) {
            item.extra = (
              <button
                type='button'
                className='nvmd-ai-copy'
                title={t('Llm-Copy')}
                aria-label={t('Llm-Copy')}
                onClick={() => void copyEntry(id, content)}
              >
                {copiedId === id ? (
                  <Check className='size-3' aria-hidden='true' />
                ) : (
                  <Copy className='size-3' aria-hidden='true' />
                )}
              </button>
            );
          }
        }
        return item;
      },
    );

    return (
      <div
        className='nvmd-ai-chat flex min-h-0 min-w-0 flex-1 flex-col'
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes('Files')) {
            event.preventDefault();
          }
        }}
        onDrop={(event) => {
          if (event.dataTransfer.files.length) {
            event.preventDefault();
            void handleFiles(event.dataTransfer.files);
          }
        }}
      >
        {!parsedMessages.length ? (
          <div className='nvmd-ai-empty flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-4 py-6 text-center'>
            <Welcome
              variant='borderless'
              icon={
                <span className='nvmd-ai-empty-icon'>
                  <Sparkles className='size-5' aria-hidden='true' />
                </span>
              }
              title={t('Llm-Empty-Title')}
              description={t('Llm-Empty-Hint')}
            />
            <Prompts
              items={promptItems}
              wrap
              fadeIn
              onItemClick={({ data }) => send(String(data.label ?? ''))}
            />
          </div>
        ) : (
          <div className='nvmd-ai-list scrollbar-hidden min-h-0 flex-1 overflow-hidden'>
            <Bubble.List
              className='nvmd-ai-bubbles'
              items={items}
              role={roles}
              autoScroll
              style={{ height: '100%' }}
            />
          </div>
        )}
        {queue.length ? (
          <div className='nvmd-ai-queue'>
            <div className='nvmd-ai-queue-head'>
              <span>{t('Llm-Queue-Title', { count: queue.length })}</span>
              <button
                type='button'
                className='nvmd-ai-queue-clear'
                title={t('Llm-Queue-Clear')}
                onClick={() => {
                  applyQueue(() => []);
                  setEditingId(null);
                }}
              >
                {t('Llm-Queue-Clear')}
              </button>
            </div>
            <div className='nvmd-ai-queue-list'>
              {queue.map((item, index) => (
                <div key={item.id} className='nvmd-ai-queue-item'>
                  <span className='nvmd-ai-queue-index'>{index + 1}</span>
                  {editingId === item.id ? (
                    <div className='nvmd-ai-queue-edit'>
                      <textarea
                        className='nvmd-ai-queue-input'
                        value={editingText}
                        rows={2}
                        onChange={(event) => setEditingText(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' && !event.shiftKey) {
                            event.preventDefault();
                            queueSaveEdit(item.id);
                          } else if (event.key === 'Escape') {
                            setEditingId(null);
                          }
                        }}
                      />
                      <div className='nvmd-ai-queue-edit-ops'>
                        <button
                          type='button'
                          title={t('Llm-Queue-Save')}
                          onClick={() => queueSaveEdit(item.id)}
                        >
                          <Check className='size-3' aria-hidden='true' />
                        </button>
                        <button
                          type='button'
                          title={t('Llm-Queue-Cancel')}
                          onClick={() => setEditingId(null)}
                        >
                          <X className='size-3' aria-hidden='true' />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className='nvmd-ai-queue-text' title={item.text}>
                        {item.files ? (
                          <span className='nvmd-ai-queue-files'>
                            <FileText className='size-3' aria-hidden='true' />
                            {item.files}
                          </span>
                        ) : null}
                        <span className='nvmd-ai-queue-preview'>
                          {item.text || t('Llm-Queue-Only-Files')}
                        </span>
                      </div>
                      <div className='nvmd-ai-queue-ops'>
                        <button
                          type='button'
                          disabled={index === 0}
                          title={t('Llm-Queue-Up')}
                          onClick={() => queueMove(item.id, -1)}
                        >
                          <ArrowUp className='size-3' aria-hidden='true' />
                        </button>
                        <button
                          type='button'
                          disabled={index === queue.length - 1}
                          title={t('Llm-Queue-Down')}
                          onClick={() => queueMove(item.id, 1)}
                        >
                          <ArrowDown className='size-3' aria-hidden='true' />
                        </button>
                        <button
                          type='button'
                          title={t('Llm-Queue-Edit')}
                          onClick={() => queueStartEdit(item)}
                        >
                          <Pencil className='size-3' aria-hidden='true' />
                        </button>
                        <button
                          type='button'
                          title={t('Llm-Queue-Remove')}
                          onClick={() => queueRemove(item.id)}
                        >
                          <Trash2 className='size-3' aria-hidden='true' />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : null}
        <Sender
          className='nvmd-ai-sender'
          value={input}
          onChange={(value) => setInput(value)}
          onSubmit={(message) => send(message)}
          submitType='enter'
          autoSize={{ minRows: 1, maxRows: 5 }}
          placeholder={t('Llm-Input-Placeholder')}
          header={
            attachments.length || attachError ? (
              <div className='nvmd-ai-attachments'>
                {attachments.map((file, index) => (
                  <span
                    key={`${file.name}-${index}`}
                    className='nvmd-ai-attach-chip'
                    title={file.name}
                  >
                    <FileText className='size-3' aria-hidden='true' />
                    <span className='nvmd-ai-attach-name'>{file.name}</span>
                    <button
                      type='button'
                      className='nvmd-ai-attach-remove'
                      title={t('Llm-Attach-Remove')}
                      aria-label={t('Llm-Attach-Remove')}
                      onClick={() =>
                        setAttachments((prev) =>
                          prev.filter((_, i) => i !== index),
                        )
                      }
                    >
                      <X className='size-3' aria-hidden='true' />
                    </button>
                  </span>
                ))}
                {attachError ? (
                  <span className='nvmd-ai-attach-error'>{attachError}</span>
                ) : null}
              </div>
            ) : null
          }
          footer={
            <div className='nvmd-ai-sender-foot'>
              <div className='nvmd-ai-sender-foot-left'>
                <input
                  ref={fileInputRef}
                  type='file'
                  className='nvmd-ai-file-input'
                  multiple
                  accept={TEXT_EXTENSIONS}
                  onChange={(event) => {
                    void handleFiles(event.currentTarget.files);
                    event.currentTarget.value = '';
                  }}
                />
                <button
                  type='button'
                  className='nvmd-ai-attach-btn'
                  title={t('Llm-Attach-Hint')}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Paperclip className='size-3.5' aria-hidden='true' />
                  <span>{t('Llm-Attach')}</span>
                </button>
                {footerActions}
                {busy || queueCount ? (
                  <button
                    type='button'
                    className='nvmd-ai-stop-btn'
                    title={t('Llm-Stop')}
                    onClick={stop}
                  >
                    <Square className='size-3' aria-hidden='true' />
                    <span>{t('Llm-Stop')}</span>
                  </button>
                ) : null}
              </div>
              <span className='nvmd-ai-sender-hint'>
                {t('Llm-Sender-Hint')}
              </span>
            </div>
          }
        />
      </div>
    );
  },
);

// ---------------------------- 技能管理覆盖层 ----------------------------

type SkillsOverlayProps = {
  skills: LlmSkill[];
  error: string;
  onError: (message: string) => void;
  onChange: (updater: (prev: LlmSkill[]) => LlmSkill[]) => void;
  onClose: () => void;
};

const SkillsOverlay: FC<SkillsOverlayProps> = ({
  skills,
  error,
  onError,
  onChange,
  onClose,
}) => {
  const { t } = useTranslation();
  const fileRef = useRef<HTMLInputElement>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const enabledCount = skills.filter((skill) => skill.enabled).length;
  const atLimit = enabledCount >= MAX_ENABLED_SKILLS;

  const handleFiles = (files: FileList | null) => {
    if (!files?.length) return;
    void readSkillFiles(files, skills.length).then(
      ({ accepted, rejected, full }) => {
        // 已有启用项占掉名额，新导入的只补剩余名额，其余默认关闭
        const remaining = Math.max(0, MAX_ENABLED_SKILLS - enabledCount);
        const nextSkills = accepted.map((skill, index) => ({
          ...skill,
          enabled: index < remaining,
        }));
        if (nextSkills.length) {
          onChange((prev) => [...prev, ...nextSkills]);
          onError('');
        }
        if (full) {
          onError(t('Llm-Skills-Full'));
        } else if (rejected.length) {
          onError(t('Llm-Skills-Reject', { count: rejected.length }));
        } else if (nextSkills.length > remaining) {
          onError(t('Llm-Skills-Capped', { max: MAX_ENABLED_SKILLS }));
        }
      },
    );
  };

  const toggleSkill = (id: string) => {
    const target = skills.find((skill) => skill.id === id);
    if (!target) return;
    if (!target.enabled && atLimit) {
      onError(t('Llm-Skills-Limit', { max: MAX_ENABLED_SKILLS }));
      return;
    }
    onError('');
    onChange((prev) =>
      prev.map((skill) =>
        skill.id === id ? { ...skill, enabled: !skill.enabled } : skill,
      ),
    );
  };

  const removeSkill = (id: string) => {
    onError('');
    onChange((prev) => prev.filter((skill) => skill.id !== id));
    if (expandedId === id) setExpandedId(null);
  };

  return (
    <div
      className='nvmd-ai-skills'
      role='dialog'
      aria-label={t('Llm-Skills-Title')}
    >
      <div className='nvmd-ai-skills-head'>
        <div className='min-w-0'>
          <div className='flex items-center gap-1.5'>
            <WandSparkles className='size-3.5' aria-hidden='true' />
            <span className='nvmd-ai-skills-title'>
              {t('Llm-Skills-Title')}
            </span>
            <span className='nvmd-ai-skills-active'>
              {t('Llm-Skills-Active', {
                count: enabledCount,
                max: MAX_ENABLED_SKILLS,
              })}
            </span>
          </div>
          <p className='nvmd-ai-skills-hint'>{t('Llm-Skills-Hint')}</p>
        </div>
        <button
          type='button'
          className='nvmd-ai-skills-close'
          title={t('Llm-Skills-Close')}
          aria-label={t('Llm-Skills-Close')}
          onClick={onClose}
        >
          <X className='size-3.5' aria-hidden='true' />
        </button>
      </div>

      <div className='nvmd-ai-skills-upload'>
        <input
          ref={fileRef}
          type='file'
          className='nvmd-ai-file-input'
          multiple
          accept='.md,.markdown,.txt'
          onChange={(event) => {
            handleFiles(event.currentTarget.files);
            event.currentTarget.value = '';
          }}
        />
        <button
          type='button'
          className='nvmd-ai-skills-upload-btn'
          onClick={() => fileRef.current?.click()}
        >
          <Plus className='size-3.5' aria-hidden='true' />
          <span>{t('Llm-Skills-Upload')}</span>
        </button>
        <span className='nvmd-ai-skills-format'>{t('Llm-Skills-Format')}</span>
      </div>

      {error ? <div className='nvmd-ai-skills-error'>{error}</div> : null}

      <div className='nvmd-ai-skills-list'>
        {!skills.length ? (
          <div className='nvmd-ai-skills-empty'>{t('Llm-Skills-Empty')}</div>
        ) : (
          skills.map((skill) => {
            const expanded = expandedId === skill.id;
            const hasDetail = Boolean(skill.usage || skill.examples);
            return (
              <div
                key={skill.id}
                className={`nvmd-ai-skill-card${skill.enabled ? ' is-on' : ''}`}
              >
                <div className='nvmd-ai-skill-card-head'>
                  <div className='flex min-w-0 items-center gap-1.5'>
                    <span className='nvmd-ai-skill-name' title={skill.name}>
                      {skill.name}
                    </span>
                    {skill.builtin ? (
                      <span className='nvmd-ai-skill-builtin'>
                        {t('Llm-Skills-Builtin')}
                      </span>
                    ) : null}
                  </div>
                  <div className='flex flex-none items-center gap-1'>
                    <button
                      type='button'
                      className={`nvmd-ai-skill-switch${!skill.enabled && atLimit ? ' is-locked' : ''}`}
                      role='switch'
                      aria-checked={skill.enabled}
                      aria-disabled={!skill.enabled && atLimit}
                      title={
                        skill.enabled
                          ? t('Llm-Skills-Disable')
                          : atLimit
                            ? t('Llm-Skills-Limit', {
                                max: MAX_ENABLED_SKILLS,
                              })
                            : t('Llm-Skills-Enable')
                      }
                      onClick={() => toggleSkill(skill.id)}
                    >
                      <span className='nvmd-ai-skill-switch-thumb' />
                    </button>
                    <button
                      type='button'
                      className='nvmd-ai-skill-dl'
                      title={t('Llm-Skills-Download')}
                      aria-label={t('Llm-Skills-Download')}
                      onClick={() => downloadSkill(skill)}
                    >
                      <Download className='size-3' aria-hidden='true' />
                    </button>
                    <button
                      type='button'
                      className='nvmd-ai-skill-del'
                      title={t('Llm-Skills-Delete')}
                      aria-label={t('Llm-Skills-Delete')}
                      onClick={() => removeSkill(skill.id)}
                    >
                      <Trash2 className='size-3' aria-hidden='true' />
                    </button>
                  </div>
                </div>
                {skill.description ? (
                  <p className='nvmd-ai-skill-desc'>{skill.description}</p>
                ) : null}
                {hasDetail ? (
                  <>
                    <button
                      type='button'
                      className='nvmd-ai-skill-expand'
                      aria-expanded={expanded}
                      onClick={() => setExpandedId(expanded ? null : skill.id)}
                    >
                      <ChevronDown
                        className={`size-3${expanded ? ' is-open' : ''}`}
                        aria-hidden='true'
                      />
                      <span>
                        {t(
                          expanded
                            ? 'Llm-Skills-Collapse'
                            : 'Llm-Skills-Expand',
                        )}
                      </span>
                    </button>
                    {expanded ? (
                      <div className='nvmd-ai-skill-detail'>
                        {skill.usage ? (
                          <div className='nvmd-ai-skill-block'>
                            <span className='nvmd-ai-skill-block-label'>
                              {t('Llm-Skills-Usage')}
                            </span>
                            <pre>{skill.usage}</pre>
                          </div>
                        ) : null}
                        {skill.examples ? (
                          <div className='nvmd-ai-skill-block'>
                            <span className='nvmd-ai-skill-block-label'>
                              {t('Llm-Skills-Examples')}
                            </span>
                            <pre>{skill.examples}</pre>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

// ---------------------------- 收藏夹页 AI 面板 ----------------------------

/**
 * 收藏夹页的本地 AI 面板（替代原来的「全部收藏」区块）：
 * - 对话：Ant Design X 的 Welcome / Prompts / Bubble.List / Sender + Think + XMarkdown + CodeHighlighter
 * - 对话管理：Conversations 侧栏，可新建 / 切换 / 删除，记录保存在本机 localStorage
 * - 推理完全跑在本机（Qwen3.5-4B + 内置 llama-server），流式输出、可随时停止
 */
export const LocalAiPanel: FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const antdTheme = useAntdTheme();
  const [status, setStatus] = useState<Nvmd.LlmModelStatus | null>(null);
  const [store, setStore] = useState<ConversationStore>(loadConversationStore);
  const [busy, setBusy] = useState(false);
  const [skills, setSkills] = useState<LlmSkill[]>(loadSkills);
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [skillError, setSkillError] = useState('');
  const [engine, setEngine] = useState<LlmEngineState>(getLlmEngineState);
  const [engineError, setEngineError] = useState('');
  const skillsRef = useRef(skills);
  skillsRef.current = skills;
  const aliveRef = useRef(true);
  const sessionRef = useRef<AiChatSessionHandle>(null);

  /** 每次请求前按最新已启用技能拼系统提示词（技能开关变化不重建 provider） */
  const getSkillPrompt = useCallback(
    () => buildSkillPrompt(skillsRef.current),
    [],
  );
  const updateSkills = useCallback(
    (updater: (prev: LlmSkill[]) => LlmSkill[]) => {
      setSkills((prev) => {
        const next = updater(prev);
        skillsRef.current = next;
        saveSkills(next);
        return next;
      });
    },
    [],
  );
  const enabledSkillCount = skills.filter((skill) => skill.enabled).length;

  const installed = Boolean(status?.installed);
  const { conversations, activeKey } = store;
  const activeConversation =
    conversations.find((conversation) => conversation.id === activeKey) ??
    conversations[0];

  const syncStatus = useCallback((force = false) => {
    getLlmModelStatus(force)
      .then((next) => {
        if (aliveRef.current) setStatus(next);
      })
      .catch(() => {
        if (aliveRef.current) {
          setStatus({
            installed: false,
            name: '',
            bytes: 0,
            importedAt: 0,
            path: '',
          });
        }
      });
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    syncStatus();
    const unsubscribeModel = subscribeLlmModelChange(() => {
      // 模型被更换 / 移除后后端会停掉引擎（引擎状态由共享状态与事件同步）
      setSkillsOpen(false);
      syncStatus(true);
    });
    const unsubscribeEngine = subscribeLlmEngine(() => {
      setEngine(getLlmEngineState());
    });
    return () => {
      aliveRef.current = false;
      unsubscribeModel();
      unsubscribeEngine();
      // 切换页面不停用引擎：挂载状态由模块级共享状态保持，可随时从其它页面 / 网页继续使用
    };
  }, [syncStatus]);

  const mountEngine = useCallback(() => {
    setEngineError('');
    mountLocalLlm().catch((err: unknown) => {
      if (aliveRef.current) {
        setEngineError(err instanceof Error ? err.message : String(err));
      }
    });
  }, []);

  const stopEngine = useCallback(() => {
    if (getLlmEngineState() === 'stopped') return;
    sessionRef.current?.stop();
    setSkillsOpen(false);
    setEngineError('');
    stopLocalLlm().catch((err: unknown) => {
      if (aliveRef.current) {
        setEngineError(err instanceof Error ? err.message : String(err));
      }
    });
  }, []);

  const persistedRef = useRef(false);
  useEffect(() => {
    // 首次挂载不写回：初始空会话 store 一旦写进 localStorage，会被同步通道推给对端，
    // 把浏览器里已有的对话整份覆盖成空
    if (!persistedRef.current) {
      persistedRef.current = true;
      return;
    }
    try {
      const raw = JSON.stringify(store);
      // 远端同步落盘后内容相同就别再写回，避免经同步通道来回推送
      if (window.localStorage.getItem(STORAGE_KEY) === raw) return;
      window.localStorage.setItem(STORAGE_KEY, raw);
    } catch {
      // 存储不可用 / 写满时忽略，不影响本次会话
    }
  }, [store]);

  // 浏览器预览与桌面端是不同 origin，各自 localStorage 隔离；
  // 经同步通道收到对端写入后刷新技能（含开关）与对话，不用重开面板
  useEffect(() => {
    const reloadSkills = () => setSkills(loadSkills());
    const reloadConversations = () => setStore(loadConversationStore());
    const onStorage = (event: StorageEvent) => {
      if (event.key === SKILLS_KEY) reloadSkills();
      else if (event.key === STORAGE_KEY) reloadConversations();
    };
    window.addEventListener(SKILLS_CHANGE_EVENT, reloadSkills);
    window.addEventListener(CONVERSATIONS_CHANGE_EVENT, reloadConversations);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SKILLS_CHANGE_EVENT, reloadSkills);
      window.removeEventListener(
        CONVERSATIONS_CHANGE_EVENT,
        reloadConversations,
      );
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const persistMessages = useCallback(
    (id: string, messages: StoredLlmMessage[]) => {
      setStore((prev) => {
        const index = prev.conversations.findIndex(
          (conversation) => conversation.id === id,
        );
        if (index < 0) return prev;
        const target = prev.conversations[index];
        const title = deriveConversationTitle(messages);
        if (
          target.title === title &&
          sameStoredMessages(target.messages, messages)
        ) {
          return prev;
        }
        const nextConversations = [...prev.conversations];
        nextConversations[index] = {
          ...target,
          messages,
          title,
          updatedAt: Date.now(),
        };
        return { ...prev, conversations: nextConversations };
      });
    },
    [],
  );

  const createConversation = useCallback(() => {
    setStore((prev) => {
      const active = prev.conversations.find(
        (conversation) => conversation.id === prev.activeKey,
      );
      if (active && !active.messages.length && !active.title) return prev;
      const fresh = createEmptyConversation();
      return {
        ...prev,
        activeKey: fresh.id,
        conversations: [fresh, ...prev.conversations].slice(
          0,
          MAX_CONVERSATIONS,
        ),
      };
    });
  }, []);

  const switchConversation = useCallback((key: string) => {
    setStore((prev) =>
      prev.activeKey === key ? prev : { ...prev, activeKey: key },
    );
  }, []);

  const deleteConversation = useCallback((key: string) => {
    setStore((prev) => {
      const rest = prev.conversations.filter(
        (conversation) => conversation.id !== key,
      );
      if (!rest.length) {
        const fresh = createEmptyConversation();
        return { version: 1, activeKey: fresh.id, conversations: [fresh] };
      }
      return {
        ...prev,
        activeKey: prev.activeKey === key ? rest[0].id : prev.activeKey,
        conversations: rest,
      };
    });
  }, []);

  const conversationItems = useMemo<ConversationItemType[]>(
    () =>
      conversations.map((conversation) => ({
        key: conversation.id,
        label: conversation.title || t('Llm-New-Chat'),
        icon: <MessageSquare className='size-3.5' aria-hidden='true' />,
      })),
    [conversations, t],
  );

  const conversationMenu = useCallback(
    (item: ConversationItemType): MenuProps => ({
      items: [
        {
          key: 'delete',
          label: t('Llm-Delete-Chat'),
          danger: true,
          icon: <Trash2 className='size-3.5' aria-hidden='true' />,
        },
      ],
      onClick: ({ key, domEvent }) => {
        domEvent.stopPropagation();
        if (key === 'delete') deleteConversation(String(item.key));
      },
    }),
    [deleteConversation, t],
  );

  const footerActions = (
    <>
      <button
        type='button'
        className={`nvmd-ai-skill-entry${skillsOpen ? ' is-open' : ''}`}
        title={t('Llm-Skills-Title')}
        onClick={() => {
          setSkillsOpen((value) => !value);
          setSkillError('');
        }}
      >
        <WandSparkles className='size-3.5' aria-hidden='true' />
        <span>{t('Llm-Skills')}</span>
        {enabledSkillCount ? (
          <span className='nvmd-ai-skill-count'>{enabledSkillCount}</span>
        ) : null}
      </button>
      <button
        type='button'
        className='nvmd-ai-clear'
        disabled={busy}
        title={t('Llm-Clear')}
        aria-label={t('Llm-Clear')}
        onClick={() => sessionRef.current?.clear()}
      >
        <Eraser className='size-3.5' aria-hidden='true' />
        <span>{t('Llm-Clear')}</span>
      </button>
      <button
        type='button'
        className='nvmd-ai-power'
        title={t('Llm-Engine-Stop-Hint')}
        aria-label={t('Llm-Engine-Unmount')}
        onClick={stopEngine}
      >
        <Power className='size-3.5' aria-hidden='true' />
        <span>{t('Llm-Engine-Unmount')}</span>
      </button>
    </>
  );

  return (
    <section
      className='nvmd-bookmarks-panel nvmd-ai flex min-h-0 flex-1 flex-col'
      aria-label={t('Llm-Panel-Title')}
    >
      {status === null ? (
        <div className='nvmd-ai-unavailable'>
          <LoaderCircle
            className='size-4 animate-spin motion-reduce:animate-none'
            aria-hidden='true'
          />
          <span>{t('Llm-Checking')}</span>
        </div>
      ) : !installed ? (
        <div className='nvmd-ai-unavailable'>
          <span className='nvmd-ai-empty-icon'>
            <Sparkles className='size-5' aria-hidden='true' />
          </span>
          <p className='text-sm font-medium text-foreground'>
            {t('Llm-Not-Installed')}
          </p>
          <p className='max-w-sm text-xs leading-relaxed text-muted-foreground'>
            {t('Llm-Not-Installed-Hint')}
          </p>
          <Button
            type='button'
            size='sm'
            className='h-9 gap-1.5 px-3 text-xs'
            onClick={() => navigate('/translation')}
          >
            {t('Llm-Go-Settings')}
          </Button>
        </div>
      ) : engine !== 'mounted' ? (
        <div className='nvmd-ai-unavailable nvmd-ai-engine'>
          <span className='nvmd-ai-empty-icon nvmd-ai-engine-icon'>
            {engine === 'starting' ? (
              <LoaderCircle
                className='size-5 animate-spin motion-reduce:animate-none'
                aria-hidden='true'
              />
            ) : (
              <Power className='size-5' aria-hidden='true' />
            )}
          </span>
          <p className='text-sm font-medium text-foreground'>
            {engine === 'starting'
              ? t('Llm-Engine-Mounting')
              : t('Llm-Engine-Stopped-Title')}
          </p>
          {engine === 'stopped' ? (
            <p className='max-w-sm text-xs leading-relaxed text-muted-foreground'>
              {t('Llm-Engine-Stopped-Hint')}
            </p>
          ) : null}
          {engineError ? (
            <p className='nvmd-ai-engine-err'>
              {t('Llm-Engine-Failed', { error: engineError })}
            </p>
          ) : null}
          {engine === 'stopped' ? (
            <Button
              type='button'
              size='sm'
              className='h-9 gap-1.5 px-3 text-xs'
              onClick={mountEngine}
            >
              <Power className='size-3.5' aria-hidden='true' />
              {t('Llm-Engine-Mount')}
            </Button>
          ) : null}
        </div>
      ) : activeConversation ? (
        <XProvider theme={antdTheme}>
          <div className='nvmd-ai-layout'>
            <aside className='nvmd-ai-side'>
              <span className='nvmd-ai-side-rail' aria-hidden='true'>
                <MessageSquare className='size-3.5' />
                <span className='nvmd-ai-side-rail-text'>
                  {t('Llm-Conversations')}
                </span>
              </span>
              <div className='nvmd-ai-side-inner'>
                <div className='nvmd-ai-side-head'>
                  <span className='nvmd-ai-side-title'>
                    {t('Llm-Conversations')}
                  </span>
                  <span className='nvmd-ai-side-count'>
                    {conversations.length}
                  </span>
                </div>
                <Conversations
                  className='nvmd-ai-conversations'
                  items={conversationItems}
                  activeKey={store.activeKey}
                  onActiveChange={(key) => switchConversation(String(key))}
                  creation={{
                    label: t('Llm-New-Chat'),
                    icon: <Plus className='size-3.5' aria-hidden='true' />,
                    onClick: createConversation,
                  }}
                  menu={conversationMenu}
                />
              </div>
            </aside>
            <AiChatSession
              key={activeConversation.id}
              ref={sessionRef}
              conversationId={activeConversation.id}
              initialMessages={activeConversation.messages}
              onPersist={persistMessages}
              onBusyChange={setBusy}
              getSkillPrompt={getSkillPrompt}
              footerActions={footerActions}
            />
          </div>
        </XProvider>
      ) : null}

      {skillsOpen && installed && engine === 'mounted' ? (
        <SkillsOverlay
          skills={skills}
          error={skillError}
          onError={setSkillError}
          onChange={updateSkills}
          onClose={() => setSkillsOpen(false)}
        />
      ) : null}
    </section>
  );
};

/** 从模型文件名里取一个短名（Qwen3.5-4B-Q4_K_M.gguf → Qwen3.5-4B） */
function shortModelName(name?: string) {
  const base = (name ?? '').trim().replace(/\.(gguf|zip)$/i, '');
  if (!base) return 'Qwen3.5-4B';
  const match = /([A-Za-z][\w.]*-\d+(?:\.\d+)?B)/.exec(base);
  if (match) return match[1];
  return base.length > 22 ? `${base.slice(0, 22)}…` : base;
}

/**
 * 首页底部「03 本地 AI」一行：状态点 + 一句话 + 挂载 / 停止 / 对话。
 * 完整对话面板（LocalAiPanel）只在展开时挂载，首页默认只留这一行，不抢首屏重心。
 */
export const StartAiBar: FC<{ expanded: boolean; onToggle: () => void }> = ({
  expanded,
  onToggle,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [status, setStatus] = useState<Nvmd.LlmModelStatus | null>(null);
  const [engine, setEngine] = useState<LlmEngineState>(getLlmEngineState);
  const [error, setError] = useState('');
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    const refresh = (force = false) => {
      getLlmModelStatus(force)
        .then((next) => {
          if (aliveRef.current) setStatus(next);
        })
        .catch(() => {
          if (aliveRef.current) {
            setStatus({
              installed: false,
              name: '',
              bytes: 0,
              importedAt: 0,
              path: '',
            });
          }
        });
    };
    refresh();
    const offModel = subscribeLlmModelChange(() => refresh(true));
    const offEngine = subscribeLlmEngine(() => {
      if (aliveRef.current) {
        setEngine(getLlmEngineState());
        setError('');
      }
    });
    return () => {
      aliveRef.current = false;
      offModel();
      offEngine();
    };
  }, []);

  const installed = Boolean(status?.installed);
  const mounted = engine === 'mounted';
  const starting = engine === 'starting';
  const phase: 'checking' | 'uninstalled' | 'mounted' | 'starting' | 'stopped' =
    status === null
      ? 'checking'
      : !installed
        ? 'uninstalled'
        : mounted
          ? 'mounted'
          : starting
            ? 'starting'
            : 'stopped';

  const model = shortModelName(status?.name);
  const stateText =
    phase === 'checking'
      ? t('Llm-Checking')
      : phase === 'uninstalled'
        ? t('Start-Ai-Unmounted')
        : phase === 'mounted'
          ? `${t('Start-Ai-Running')} · ${model}`
          : phase === 'starting'
            ? t('Llm-Engine-Mounting')
            : t('Llm-Engine-Stopped-Title');
  const note =
    phase === 'uninstalled'
      ? t('Start-Ai-Empty-Note')
      : phase === 'mounted'
        ? t('Start-Ai-Running-Note')
        : phase === 'stopped'
          ? t('Llm-Engine-Stopped-Hint')
          : '';
  const tone =
    phase === 'mounted' ? 'is-ok' : phase === 'starting' ? 'is-warn' : '';

  const mount = () => {
    setError('');
    mountLocalLlm().catch((err: unknown) => {
      if (aliveRef.current) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  const stop = () => {
    setError('');
    stopLocalLlm().catch((err: unknown) => {
      if (aliveRef.current) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  };

  return (
    <>
      <section className='nvmd-airow' aria-label={t('Llm-Panel-Title')}>
        <div className='nvmd-airow-main'>
          <span className='nvmd-airow-name'>{t('Llm-Panel-Title')}</span>
          <span className='nvmd-airow-state'>
            <i className={cn('nvmd-dot', tone)} aria-hidden='true' />
            {stateText}
          </span>
          {error ? (
            <span className='nvmd-airow-error' role='alert' title={error}>
              {t('Llm-Engine-Failed', { error })}
            </span>
          ) : note ? (
            <span className='nvmd-airow-note'>{note}</span>
          ) : null}
        </div>
        <div className='nvmd-airow-acts'>
          {phase === 'uninstalled' ? (
            <button
              type='button'
              className='nvmd-btn nvmd-btn-soft nvmd-btn-sm'
              onClick={() => navigate('/translation')}
            >
              {t('Llm-Go-Settings')}
            </button>
          ) : null}
          {phase === 'stopped' ? (
            <button
              type='button'
              className='nvmd-btn nvmd-btn-soft nvmd-btn-sm'
              onClick={mount}
            >
              {t('Llm-Engine-Mount')}
            </button>
          ) : null}
          {phase === 'starting' ? (
            <button
              type='button'
              className='nvmd-btn nvmd-btn-soft nvmd-btn-sm'
              disabled
            >
              <LoaderCircle
                className='size-3 animate-spin motion-reduce:animate-none'
                aria-hidden='true'
              />
              {t('Llm-Engine-Mounting')}
            </button>
          ) : null}
          {phase === 'mounted' ? (
            <>
              <button
                type='button'
                className='nvmd-btn nvmd-btn-ghost nvmd-btn-sm'
                aria-expanded={expanded}
                onClick={onToggle}
              >
                {expanded ? t('Start-Ai-Collapse') : t('Start-Ai-Chat')}
              </button>
              <button
                type='button'
                className='nvmd-btn nvmd-btn-ghost nvmd-btn-sm'
                onClick={stop}
              >
                {t('Llm-Engine-Unmount')}
              </button>
            </>
          ) : null}
        </div>
      </section>
      {expanded && mounted ? (
        <div className='nvmd-airow-panel'>
          <LocalAiPanel />
        </div>
      ) : null}
    </>
  );
};
