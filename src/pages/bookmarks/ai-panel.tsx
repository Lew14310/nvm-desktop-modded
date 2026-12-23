import {
  Bubble,
  CodeHighlighter,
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
import XMarkdown, {
  type ComponentProps as XMarkdownComponentProps,
  type StreamingOption,
  type XMarkdownProps,
} from '@ant-design/x-markdown';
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
  Brain,
  Check,
  Copy,
  Eraser,
  LoaderCircle,
  MessageSquare,
  Plus,
  Sparkles,
  Trash2,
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

import { Button } from '@/components/ui';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { useAntdTheme } from '@/lib/antd-theme';
import {
  LOCAL_LLM_PARAMS,
  buildLocalLlmMessages,
  getLlmModelStatus,
  localLlmFetch,
  prewarmLocalLlm,
  subscribeLlmModelChange,
} from '@/lib/llm-engine';

const EXAMPLE_KEYS = [
  'Llm-Example-1',
  'Llm-Example-2',
  'Llm-Example-3',
  'Llm-Example-4',
] as const;

/** 对话记录 / 深度思考偏好持久化（只存本机） */
const STORAGE_KEY = 'nvmd-llm-conversations-v1';
const DEEP_THINK_KEY = 'nvmd-llm-deep-think';
const MAX_CONVERSATIONS = 40;
const MAX_MESSAGES_PER_CONVERSATION = 80;
const MAX_TITLE_CHARS = 26;
/** 开启深度思考时给思考过程留足 token，否则答案会被截断 */
const MAX_THINK_TOKENS = 768;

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
  transformParams(
    requestParams: Partial<XModelParams>,
    options: XRequestOptions<XModelParams, LlmOutput, LocalLlmMessage>,
  ): XModelParams {
    const merged = super.transformParams(requestParams, options);
    return {
      ...merged,
      messages: buildLocalLlmMessages(merged.messages ?? []),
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

function createChatProvider(onError: (message: string) => void) {
  return new LocalLlmChatProvider({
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
}

// ---------------------------- XMarkdown + CodeHighlighter ----------------------------

const STREAMING_OPTIONS: StreamingOption = {
  hasNextChunk: true,
  incompleteMarkdown: 'complete',
  enableAnimation: true,
  animationConfig: { splitBy: 'sentence', maxSentenceChars: 100 },
};

const LANG_ALIASES: Record<string, string> = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'jsx',
  ts: 'typescript',
  tsx: 'tsx',
  py: 'python',
  py3: 'python',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  yml: 'yaml',
  md: 'markdown',
  html: 'markup',
  xml: 'markup',
  svg: 'markup',
  vue: 'markup',
  jsonc: 'json',
  cxx: 'cpp',
  'c++': 'cpp',
  cs: 'csharp',
  rs: 'rust',
  rb: 'ruby',
  kt: 'kotlin',
  golang: 'go',
  dockerfile: 'docker',
  db: 'sql',
};

function normalizeLang(lang?: string): string {
  const first = (lang ?? '').trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  if (!first) return '';
  return LANG_ALIASES[first] ?? first;
}

function nodeToText(children: ReactNode): string {
  if (typeof children === 'string') return children;
  if (typeof children === 'number') return String(children);
  if (Array.isArray(children)) return children.map(nodeToText).join('');
  if (children && typeof children === 'object' && 'props' in children) {
    const props = (children as { props?: { children?: ReactNode } }).props;
    return nodeToText(props?.children);
  }
  return '';
}

function MarkdownLink(props: XMarkdownComponentProps) {
  const href = (props as { href?: unknown }).href;
  return (
    <span
      className='nvmd-ai-link'
      title={typeof href === 'string' ? href : undefined}
    >
      {props.children}
    </span>
  );
}

function MarkdownPre({ children }: XMarkdownComponentProps) {
  return <>{children}</>;
}

/** 代码块：交给 Ant Design X 的 CodeHighlighter 语法高亮，并保留复制按钮 */
function MarkdownCode({ block, lang, children }: XMarkdownComponentProps) {
  const { t } = useTranslation();
  const { copyValue } = useCopyToClipboard();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    },
    [],
  );

  const text = nodeToText(children);
  if (!block) {
    return <code className='nvmd-ai-inline-code'>{children}</code>;
  }

  const language = normalizeLang(lang);
  const copy = async () => {
    if (!text) return;
    const ok = await copyValue(text);
    if (!ok) return;
    setCopied(true);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 1600);
  };

  const header = (
    <div className='nvmd-ai-code-head'>
      <span className='nvmd-ai-code-lang'>{language || 'code'}</span>
      <button
        type='button'
        className='nvmd-ai-code-copy'
        title={t('Llm-Copy-Code')}
        aria-label={t('Llm-Copy-Code')}
        onClick={() => void copy()}
      >
        {copied ? (
          <Check className='size-3' aria-hidden='true' />
        ) : (
          <Copy className='size-3' aria-hidden='true' />
        )}
        <span>{copied ? t('Llm-Copied') : t('Llm-Copy-Code')}</span>
      </button>
    </div>
  );

  if (!language) {
    return (
      <div className='nvmd-ai-code nvmd-ai-code-plain'>
        {header}
        <pre>
          <code>{text}</code>
        </pre>
      </div>
    );
  }

  return (
    <CodeHighlighter
      className='nvmd-ai-code'
      lang={language}
      header={header}
      prismLightMode={false}
    >
      {text}
    </CodeHighlighter>
  );
}

const MARKDOWN_COMPONENTS: NonNullable<XMarkdownProps['components']> = {
  pre: MarkdownPre,
  code: MarkdownCode,
  a: MarkdownLink,
};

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
  const text = first.content.replace(/\s+/g, ' ').trim();
  return text.length > MAX_TITLE_CHARS
    ? `${text.slice(0, MAX_TITLE_CHARS)}…`
    : text;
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
};

type AiChatSessionProps = {
  conversationId: string;
  initialMessages: StoredLlmMessage[];
  deepThink: boolean;
  onDeepThinkChange: (next: boolean) => void;
  onPersist: (id: string, messages: StoredLlmMessage[]) => void;
  onBusyChange: (busy: boolean) => void;
};

const AiChatSession = forwardRef<AiChatSessionHandle, AiChatSessionProps>(
  function AiChatSession(
    {
      conversationId,
      initialMessages,
      deepThink,
      onDeepThinkChange,
      onPersist,
      onBusyChange,
    },
    ref,
  ) {
    const { t } = useTranslation();
    const { copyValue } = useCopyToClipboard();
    const [input, setInput] = useState('');
    const [errorText, setErrorText] = useState('');
    const [copiedId, setCopiedId] = useState<string | number | null>(null);
    const aliveRef = useRef(true);
    const abortRef = useRef<() => void>(() => {});
    const busyRef = useRef(false);

    const [provider] = useState(() =>
      createChatProvider((message) => setErrorText(message)),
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

    useEffect(() => {
      abortRef.current = abort;
      busyRef.current = busy;
    });

    useEffect(() => {
      aliveRef.current = true;
      return () => {
        aliveRef.current = false;
      };
    }, []);

    useEffect(() => {
      onBusyChange(busy);
    }, [busy, onBusyChange]);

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

    // 切换对话 / 卸载时保存最后一批内容，并中止还在生成的请求
    useEffect(
      () => () => {
        if (pendingPersistRef.current !== null) {
          window.clearTimeout(pendingPersistRef.current);
          pendingPersistRef.current = null;
        }
        if (busyRef.current) abortRef.current();
        persistRef.current(conversationId, storedRef.current);
      },
      [conversationId],
    );

    const clear = useCallback(() => {
      if (busyRef.current) return;
      setMessages([]);
      setErrorText('');
      setCopiedId(null);
    }, [setMessages]);

    useImperativeHandle(ref, () => ({ clear }), [clear]);

    const stop = () => {
      abort();
    };

    const send = (raw?: string) => {
      const text = (raw ?? input).trim();
      if (!text || busyRef.current) return;
      setInput('');
      setErrorText('');
      busyRef.current = true;
      onRequest({
        messages: [{ role: 'user', content: text }],
        ...(deepThink
          ? {
              max_tokens: MAX_THINK_TOKENS,
              chat_template_kwargs: { enable_thinking: true },
            }
          : {}),
      });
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
        if (!isUser) {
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
                <XMarkdown
                  className='nvmd-ai-md'
                  content={content}
                  streaming={
                    messageStatus === 'updating' ? STREAMING_OPTIONS : false
                  }
                  components={MARKDOWN_COMPONENTS}
                  disableDefaultStyles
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
      <div className='nvmd-ai-chat flex min-h-0 min-w-0 flex-1 flex-col'>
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
        <Sender
          className='nvmd-ai-sender'
          value={input}
          onChange={(value) => setInput(value)}
          onSubmit={(message) => send(message)}
          loading={busy}
          onCancel={stop}
          submitType='enter'
          autoSize={{ minRows: 1, maxRows: 5 }}
          placeholder={t('Llm-Input-Placeholder')}
          footer={
            <div className='nvmd-ai-sender-foot'>
              <button
                type='button'
                className={`nvmd-ai-think-toggle${deepThink ? ' is-on' : ''}`}
                aria-pressed={deepThink}
                title={t('Llm-DeepThink-Hint')}
                onClick={() => onDeepThinkChange(!deepThink)}
              >
                <Brain className='size-3.5' aria-hidden='true' />
                <span>{t('Llm-DeepThink')}</span>
                {deepThink ? (
                  <span className='nvmd-ai-think-state'>
                    {t('Llm-DeepThink-On')}
                  </span>
                ) : null}
              </button>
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
  const [deepThink, setDeepThink] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(DEEP_THINK_KEY) === '1';
    } catch {
      return false;
    }
  });
  const aliveRef = useRef(true);
  const sessionRef = useRef<AiChatSessionHandle>(null);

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
    const unsubscribe = subscribeLlmModelChange(() => syncStatus(true));
    return () => {
      aliveRef.current = false;
      unsubscribe();
    };
  }, [syncStatus]);

  // 打开面板后延迟预热引擎并加载模型，首次提问省掉 2~4 秒启动等待
  useEffect(() => {
    if (!installed) return;
    const timer = window.setTimeout(() => void prewarmLocalLlm(), 600);
    return () => window.clearTimeout(timer);
  }, [installed]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
      // 存储不可用 / 写满时忽略，不影响本次会话
    }
  }, [store]);

  useEffect(() => {
    try {
      window.localStorage.setItem(DEEP_THINK_KEY, deepThink ? '1' : '0');
    } catch {
      // 忽略存储异常
    }
  }, [deepThink]);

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

  return (
    <section
      className='nvmd-bookmarks-panel nvmd-ai flex min-h-0 flex-1 flex-col'
      aria-label={t('Llm-Panel-Title')}
    >
      <header className='nvmd-ai-head'>
        <div className='flex min-w-0 items-center gap-2'>
          <span className='nvmd-ai-head-icon'>
            <Sparkles className='size-4' aria-hidden='true' />
          </span>
          <span className='truncate text-xs font-semibold text-foreground'>
            {t('Llm-Panel-Title')}
          </span>
          <span
            className={`nvmd-ai-badge${installed ? ' is-ready' : ''}`}
            title={installed ? status?.name : t('Llm-Bundled')}
          >
            <span className='nvmd-ai-dot' aria-hidden='true' />
            <span className='truncate'>
              {status === null
                ? t('Llm-Checking')
                : installed
                  ? status?.name || t('Llm-Installed')
                  : t('Llm-Bundled')}
            </span>
          </span>
        </div>
        <button
          type='button'
          className='nvmd-ai-clear'
          disabled={!installed || busy}
          title={t('Llm-Clear')}
          aria-label={t('Llm-Clear')}
          onClick={() => sessionRef.current?.clear()}
        >
          <Eraser className='size-3.5' aria-hidden='true' />
          <span>{t('Llm-Clear')}</span>
        </button>
      </header>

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
      ) : activeConversation ? (
        <XProvider theme={antdTheme}>
          <div className='nvmd-ai-layout'>
            <aside className='nvmd-ai-side'>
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
            </aside>
            <AiChatSession
              key={activeConversation.id}
              ref={sessionRef}
              conversationId={activeConversation.id}
              initialMessages={activeConversation.messages}
              deepThink={deepThink}
              onDeepThinkChange={setDeepThink}
              onPersist={persistMessages}
              onBusyChange={setBusy}
            />
          </div>
        </XProvider>
      ) : null}
    </section>
  );
};
