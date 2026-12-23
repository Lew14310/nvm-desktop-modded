import {
  Bubble,
  Prompts,
  Sender,
  Welcome,
  XProvider,
  type BubbleItemType,
  type BubbleListProps,
  type PromptsItemType,
} from '@ant-design/x';
import {
  OpenAIChatProvider,
  XRequest,
  useXChat,
  type SSEFields,
  type XModelMessage,
  type XModelParams,
  type XRequestOptions,
} from '@ant-design/x-sdk';
import { Check, Copy, Eraser, LoaderCircle, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Markdown from 'react-markdown';
import { useNavigate } from 'react-router';
import remarkGfm from 'remark-gfm';
import { toast } from 'sonner';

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
import { cn } from '@/lib/utils';

const EXAMPLE_KEYS = [
  'Llm-Example-1',
  'Llm-Example-2',
  'Llm-Example-3',
  'Llm-Example-4',
] as const;

type LlmOutput = Partial<Record<SSEFields, unknown>>;

/**
 * Ant Design X 的 OpenAI 兼容 provider，只重写请求参数转换：
 * 历史交给 buildLocalLlmMessages 截断并补上系统提示词，避免本地 CPU 预填充过慢
 */
class LocalLlmChatProvider extends OpenAIChatProvider<
  XModelMessage,
  XModelParams,
  LlmOutput
> {
  transformParams(
    requestParams: Partial<XModelParams>,
    options: XRequestOptions<XModelParams, LlmOutput, XModelMessage>,
  ): XModelParams {
    const merged = super.transformParams(requestParams, options);
    return {
      ...merged,
      messages: buildLocalLlmMessages(merged.messages ?? []),
    };
  }
}

function createChatProvider(onError: (message: string) => void) {
  return new LocalLlmChatProvider({
    request: XRequest<XModelParams, LlmOutput, XModelMessage>(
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

function messageText(content: XModelMessage['content']): string {
  if (typeof content === 'string') return content;
  return content && typeof content === 'object' && 'text' in content
    ? String(content.text ?? '')
    : '';
}

/**
 * 收藏夹页的本地 AI 面板（替代原来的「全部收藏」区块）：
 * 对话界面用 Ant Design X（Welcome / Prompts / Bubble.List / Sender + useXChat），
 * 推理完全跑在本机（Qwen3.5-4B + 内置 llama-server），流式输出、可随时停止。
 */
export const LocalAiPanel: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const antdTheme = useAntdTheme();
  const { copyValue } = useCopyToClipboard();
  const [status, setStatus] = useState<Nvmd.LlmModelStatus | null>(null);
  const [input, setInput] = useState('');
  const [errorText, setErrorText] = useState('');
  const [copiedId, setCopiedId] = useState<string | number | null>(null);
  const aliveRef = useRef(true);
  const abortRef = useRef<() => void>(() => {});
  const busyRef = useRef(false);

  const [provider] = useState(() =>
    createChatProvider((message) => setErrorText(message)),
  );
  const { parsedMessages, onRequest, abort, isRequesting, setMessages } =
    useXChat<XModelMessage, XModelMessage, XModelParams, LlmOutput>({
      provider,
      requestPlaceholder: { role: 'assistant', content: '' },
    });

  const busy = isRequesting;
  const installed = Boolean(status?.installed);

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
    abortRef.current = abort;
    busyRef.current = busy;
  });

  useEffect(() => {
    aliveRef.current = true;
    syncStatus();
    const unsubscribe = subscribeLlmModelChange(() => syncStatus(true));
    return () => {
      aliveRef.current = false;
      unsubscribe();
      // XRequest 在还没发起过请求时 abortController 尚未创建，只在请求进行中才取消
      if (busyRef.current) abortRef.current();
    };
  }, [syncStatus]);

  // 打开面板后延迟预热引擎并加载模型，首次提问省掉 2~4 秒启动等待
  useEffect(() => {
    if (!installed) return;
    const timer = window.setTimeout(() => void prewarmLocalLlm(), 600);
    return () => window.clearTimeout(timer);
  }, [installed]);

  const stop = () => {
    abort();
  };

  const send = (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text || busy) return;
    if (!installed) {
      toast.error(t('Llm-Not-Installed'));
      return;
    }
    setInput('');
    setErrorText('');
    onRequest({ messages: [{ role: 'user', content: text }] });
  };

  const clear = () => {
    if (busy) return;
    setMessages([]);
    setErrorText('');
    setCopiedId(null);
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
        contentRender: (
          content: unknown,
          info: { status?: string },
        ): React.ReactNode => {
          const text = typeof content === 'string' ? content : '';
          return (
            <>
              {text ? (
                <div className='nvmd-ai-md'>
                  <Markdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      // 应用在 WebView 里，外链只保留文字，避免把整个页面导航走
                      a: ({ children }) => (
                        <span className='nvmd-ai-link'>{children}</span>
                      ),
                    }}
                  >
                    {text}
                  </Markdown>
                </div>
              ) : null}
              {info.status === 'error' ? (
                <span className='nvmd-ai-error'>
                  {t('Llm-Error-Detail', {
                    error: errorText || t('Llm-Error'),
                  })}
                </span>
              ) : null}
              {info.status === 'abort' ? (
                <span className='nvmd-ai-stopped'>{t('Llm-Stopped')}</span>
              ) : null}
            </>
          );
        },
      },
    }),
    [errorText, t],
  );

  const items: BubbleItemType[] = parsedMessages.map(
    ({ id, message, status: messageStatus }) => {
      const isUser = message.role === 'user';
      const content = messageText(message.content);
      const waiting =
        !isUser &&
        (messageStatus === 'loading' ||
          (messageStatus === 'updating' && !content));
      const item: BubbleItemType = {
        key: id,
        role: isUser ? 'user' : 'ai',
        content,
        status: messageStatus,
        loading: waiting,
        streaming: !isUser && messageStatus === 'updating' && Boolean(content),
      };
      if (!isUser && content) {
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
      return item;
    },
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
            className={cn('nvmd-ai-badge', installed && 'is-ready')}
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
          disabled={busy || !parsedMessages.length}
          title={t('Llm-Clear')}
          aria-label={t('Llm-Clear')}
          onClick={clear}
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
      ) : (
        <XProvider theme={antdTheme}>
          <div className='nvmd-ai-chat flex min-h-0 flex-1 flex-col'>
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
            />
          </div>
        </XProvider>
      )}
    </section>
  );
};
