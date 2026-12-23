import {
  ArrowUp,
  Check,
  Copy,
  Eraser,
  LoaderCircle,
  Sparkles,
  Square,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';

import { Button } from '@/components/ui';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import {
  askLocalLlm,
  getLlmModelStatus,
  prewarmLocalLlm,
  subscribeLlmModelChange,
} from '@/lib/llm-engine';
import { cn } from '@/lib/utils';

type ChatEntry = {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  /** 请求失败时的错误信息（展示在气泡里） */
  error?: string;
  /** 用户点了停止生成 */
  stopped?: boolean;
};

const EXAMPLE_KEYS = [
  'Llm-Example-1',
  'Llm-Example-2',
  'Llm-Example-3',
  'Llm-Example-4',
] as const;

/**
 * 收藏夹页的本地 AI 面板（替代原来的「全部收藏」区块）：
 * 对话完全跑在本机（Qwen3.5-4B + 内置 llama-server），流式输出、可随时停止。
 */
export const LocalAiPanel: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [status, setStatus] = useState<Nvmd.LlmModelStatus | null>(null);
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const { copyValue } = useCopyToClipboard();
  const seqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const aliveRef = useRef(true);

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
      abortRef.current?.abort();
    };
  }, [syncStatus]);

  // 新消息 / 流式增量都贴底滚动
  useEffect(() => {
    const host = listRef.current;
    if (!host) return;
    host.scrollTop = host.scrollHeight;
  }, [entries]);

  const installed = Boolean(status?.installed);

  // 打开面板后延迟预热引擎并加载模型，首次提问省掉 2~4 秒启动等待
  useEffect(() => {
    if (!installed) return;
    const timer = window.setTimeout(() => void prewarmLocalLlm(), 600);
    return () => window.clearTimeout(timer);
  }, [installed]);

  const stop = () => {
    abortRef.current?.abort();
  };

  const send = async (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text || busy) return;
    if (!installed) {
      toast.error(t('Llm-Not-Installed'));
      return;
    }
    const userEntry: ChatEntry = {
      id: (seqRef.current += 1),
      role: 'user',
      content: text,
    };
    const assistantId = (seqRef.current += 1);
    const history = [...entries, userEntry]
      .filter((entry) => entry.content.trim() && !entry.error)
      .map((entry) => ({ role: entry.role, content: entry.content }));

    setEntries((prev) => [
      ...prev,
      userEntry,
      { id: assistantId, role: 'assistant', content: '' },
    ]);
    setInput('');
    if (inputRef.current) inputRef.current.style.height = '';
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;

    const patch = (next: Partial<ChatEntry>) => {
      if (!aliveRef.current) return;
      setEntries((prev) =>
        prev.map((entry) =>
          entry.id === assistantId ? { ...entry, ...next } : entry,
        ),
      );
    };

    try {
      const answer = await askLocalLlm({
        messages: history,
        signal: controller.signal,
        onDelta: (full) => patch({ content: full }),
      });
      if (!answer.trim()) patch({ stopped: true });
    } catch (err) {
      const aborted =
        controller.signal.aborted ||
        (err instanceof Error && err.name === 'AbortError');
      if (aborted) {
        patch({ stopped: true });
      } else {
        const message = err instanceof Error ? err.message : String(err);
        patch({ error: message });
        toast.error(t('Llm-Error'), { description: message });
      }
    } finally {
      if (aliveRef.current) setBusy(false);
      if (abortRef.current === controller) abortRef.current = null;
    }
  };

  const clear = () => {
    if (busy) return;
    setEntries([]);
    setCopiedId(null);
    inputRef.current?.focus();
  };

  const copyEntry = async (entry: ChatEntry) => {
    if (!entry.content) return;
    const ok = await copyValue(entry.content);
    if (!ok) return;
    setCopiedId(entry.id);
    window.setTimeout(() => {
      if (aliveRef.current) {
        setCopiedId((current) => (current === entry.id ? null : current));
      }
    }, 1600);
  };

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
          disabled={busy || !entries.length}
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
        <>
          <div
            ref={listRef}
            className='nvmd-ai-list scrollbar-hidden min-h-0 flex-1'
          >
            {!entries.length ? (
              <div className='nvmd-ai-empty'>
                <span className='nvmd-ai-empty-icon'>
                  <Sparkles className='size-5' aria-hidden='true' />
                </span>
                <p className='text-xs font-medium text-foreground'>
                  {t('Llm-Empty-Title')}
                </p>
                <p className='max-w-md text-[11px] leading-relaxed text-muted-foreground'>
                  {t('Llm-Empty-Hint')}
                </p>
                <div className='mt-1 flex max-w-lg flex-wrap items-center justify-center gap-1.5'>
                  {EXAMPLE_KEYS.map((key) => (
                    <button
                      key={key}
                      type='button'
                      className='nvmd-ai-chip'
                      onClick={() => void send(t(key))}
                    >
                      {t(key)}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className='nvmd-ai-messages'>
                {entries.map((entry, index) => {
                  const last = index === entries.length - 1;
                  const pending =
                    busy &&
                    last &&
                    entry.role === 'assistant' &&
                    !entry.content &&
                    !entry.error;
                  return (
                    <div
                      key={entry.id}
                      className={cn(
                        'nvmd-ai-msg',
                        entry.role === 'user' ? 'is-user' : 'is-ai',
                      )}
                    >
                      <div
                        className={cn(
                          'nvmd-ai-bubble',
                          entry.error && 'is-error',
                        )}
                      >
                        {pending ? (
                          <span className='nvmd-ai-typing'>
                            <LoaderCircle
                              className='size-3.5 animate-spin motion-reduce:animate-none'
                              aria-hidden='true'
                            />
                            {t('Llm-Thinking')}
                          </span>
                        ) : entry.error ? (
                          <>
                            {entry.content}
                            <span className='nvmd-ai-error'>
                              {t('Llm-Error-Detail', { error: entry.error })}
                            </span>
                          </>
                        ) : entry.content ? (
                          <>
                            {entry.content}
                            {entry.stopped && (
                              <span className='nvmd-ai-stopped'>
                                {t('Llm-Stopped')}
                              </span>
                            )}
                          </>
                        ) : entry.stopped ? (
                          <span className='nvmd-ai-stopped'>
                            {t('Llm-Stopped')}
                          </span>
                        ) : null}
                      </div>
                      {entry.role === 'assistant' && Boolean(entry.content) && (
                        <button
                          type='button'
                          className='nvmd-ai-copy'
                          title={t('Llm-Copy')}
                          aria-label={t('Llm-Copy')}
                          onClick={() => void copyEntry(entry)}
                        >
                          {copiedId === entry.id ? (
                            <Check className='size-3' aria-hidden='true' />
                          ) : (
                            <Copy className='size-3' aria-hidden='true' />
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className='nvmd-ai-compose'>
            <textarea
              ref={inputRef}
              rows={1}
              value={input}
              onChange={(event) => {
                setInput(event.target.value);
                const el = event.currentTarget;
                el.style.height = 'auto';
                el.style.height = `${Math.min(el.scrollHeight, 110)}px`;
              }}
              onKeyDown={(event) => {
                if (
                  event.key === 'Enter' &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  void send();
                }
              }}
              placeholder={t('Llm-Input-Placeholder')}
              aria-label={t('Llm-Input-Placeholder')}
              className='nvmd-ai-input'
              spellCheck={false}
            />
            <button
              type='button'
              className={cn('nvmd-ai-send', busy && 'is-stop')}
              title={busy ? t('Llm-Stop') : t('Llm-Send')}
              aria-label={busy ? t('Llm-Stop') : t('Llm-Send')}
              disabled={busy ? false : !input.trim()}
              onClick={() => {
                if (busy) stop();
                else void send();
              }}
            >
              {busy ? (
                <Square className='size-3.5' aria-hidden='true' />
              ) : (
                <ArrowUp className='size-4' aria-hidden='true' />
              )}
            </button>
          </div>
        </>
      )}
    </section>
  );
};
