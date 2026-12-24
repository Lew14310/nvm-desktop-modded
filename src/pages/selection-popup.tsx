/**
 * 系统级划词小窗（独立透明窗口 /selection-popup）。
 * Windows 端全局钩子在别的软件里选中词后，通过 `nvmd-selection-text` 事件把
 * 选中的文字与屏幕坐标传进来；这里复用离线词典算出结果，量好卡片尺寸后
 * 交给 Rust 把窗口无焦点地摆到光标旁边。点击条目由 Rust 写剪贴板，避免
 * 非激活窗口调 navigator.clipboard 被拒绝。
 *
 * 卡片底部固定带「交给我吧」：即使没有翻译结果也能把选中的内容交给本地 AI
 * 回答。点击后小窗钉在原地并展开 AI 面板，拖动标题栏可移动，Esc 关闭。
 */
import { invoke } from '@tauri-apps/api/core';
import { listen, type Event } from '@tauri-apps/api/event';
import { GripHorizontal, LoaderCircle, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { SelectionResultCard } from '@/components/selection-result-card';
import { translateSelectionWithEngine } from '@/lib/bergamot-engine';
import {
  buildLocalLlmMessages,
  getLlmModelStatus,
  LOCAL_LLM_PARAMS,
  localLlmFetch,
} from '@/lib/llm-engine';
import {
  canEngineSelection,
  MAX_SELECTION_LENGTH,
  translateSelection,
  type SelectionTranslation,
} from '@/lib/selection-translate';
import {
  loadZhEnDictionary,
  subscribeZhEnDictionaryChange,
  type ZhEnDictionary,
} from '@/lib/zh-en-dict';
import { isTauriRuntime } from '@/services/pty';

const SELECTION_EVENT = 'nvmd-selection-text';
const POPUP_CLOSE_EVENT = 'nvmd-selection-popup-close';
const POPUP_PAD = 8;
const MAX_AI_ANSWER_CHARS = 4000;

type SelectionPayload = { id: number; text: string; x: number; y: number };

type PopupState = {
  id: number;
  x: number;
  y: number;
  text: string;
  result: SelectionTranslation | null;
  translating: boolean;
  pinned: boolean;
};

type AiPhase = 'idle' | 'loading' | 'streaming' | 'done' | 'error';

type AiState = {
  phase: AiPhase;
  answer: string;
  error: string;
  /** 本地大模型还没导入（不是请求出错） */
  unavailable: boolean;
};

const EMPTY_AI: AiState = {
  phase: 'idle',
  answer: '',
  error: '',
  unavailable: false,
};

const hideWindow = () => {
  void invoke('selection_popup_hide').catch(() => {});
};

/** 选中的是问句就回答，否则解释这段内容；英文提问模型会自然用英文答 */
function buildSelectionPrompt(text: string): string {
  const trimmed = text.trim();
  const isQuestion =
    /[?？]\s*$/.test(trimmed) ||
    /(吗|呢|么|如何|怎么|怎样|为什么|是什么)[？?]?\s*$/.test(trimmed);
  return isQuestion
    ? `请回答下面这个问题，条理清晰、直接给结论：\n\n${trimmed}`
    : `请解释下面这段选中的内容，直接给出要点和结论：\n\n${trimmed}`;
}

/** 流式读本地 llama-server 的 SSE；返回 unavailable 表示模型未导入 */
async function streamLocalAi(
  text: string,
  signal: AbortSignal,
  onDelta: (answer: string) => void,
): Promise<'done' | 'unavailable'> {
  const status = await getLlmModelStatus();
  if (signal.aborted) return 'done';
  if (!status.installed) return 'unavailable';
  const response = await localLlmFetch('http://127.0.0.1/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...LOCAL_LLM_PARAMS,
      messages: buildLocalLlmMessages([
        { role: 'user', content: buildSelectionPrompt(text) },
      ]),
    }),
    signal,
  });
  const reader = response.body?.getReader();
  if (!reader) throw new Error('EMPTY_STREAM');
  const decoder = new TextDecoder();
  let buffer = '';
  let answer = '';
  const consumeLine = (raw: string) => {
    const line = raw.trim();
    if (!line.startsWith('data:')) return;
    const data = line.slice(5).trim();
    if (!data || data === '[DONE]') return;
    try {
      const parsed = JSON.parse(data) as {
        choices?: Array<{ delta?: { content?: unknown } }>;
      };
      const piece = parsed.choices?.[0]?.delta?.content;
      if (
        typeof piece === 'string' &&
        piece &&
        answer.length < MAX_AI_ANSWER_CHARS
      ) {
        answer = (answer + piece).slice(0, MAX_AI_ANSWER_CHARS);
        onDelta(answer);
      }
    } catch {
      /* 忽略非 JSON 的心跳 / 注释行 */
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
  return 'done';
}

export const Component: React.FC = () => {
  const { t } = useTranslation();
  const [popup, setPopup] = useState<PopupState | null>(null);
  const [ai, setAi] = useState<AiState>(EMPTY_AI);
  const [copied, setCopied] = useState<string | null>(null);
  const dictRef = useRef<ZhEnDictionary | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const aliveRef = useRef(true);
  const activeIdRef = useRef(0);
  const pinnedRef = useRef(false);
  const aiAbortRef = useRef<AbortController | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    aliveRef.current = true;
    const clearHideTimer = () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };
    const abortAi = () => {
      aiAbortRef.current?.abort();
      aiAbortRef.current = null;
      setAi(EMPTY_AI);
    };

    // 词库改为首次真正选中时再加载：完整词库有 60MB，隐藏窗口启动时不该预载
    if (!isTauriRuntime()) {
      return () => {
        aliveRef.current = false;
        clearHideTimer();
      };
    }

    const offDictChange = subscribeZhEnDictionaryChange(() => {
      dictRef.current = null;
    });

    const off = listen<SelectionPayload>(
      SELECTION_EVENT,
      (event: Event<SelectionPayload>) => {
        const payload = event.payload;
        if (!payload || typeof payload.text !== 'string') return;
        if (!aliveRef.current) return;
        // 固定态（AI 面板展开）期间新的选区不替换、不收起，只能 Esc / × 关闭
        if (pinnedRef.current) return;
        const id = Number(payload.id) || 0;
        const tooLongForDict =
          Array.from(payload.text).length > MAX_SELECTION_LENGTH;
        activeIdRef.current = id;
        clearHideTimer();
        setCopied(null);
        abortAi();

        const patch = (fields: Partial<PopupState>) => {
          if (!aliveRef.current || id !== activeIdRef.current) return;
          setPopup((prev) =>
            prev && prev.id === id ? { ...prev, ...fields } : prev,
          );
        };
        setPopup({
          id,
          x: payload.x,
          y: payload.y,
          text: payload.text,
          result: null,
          translating: !tooLongForDict,
          pinned: false,
        });
        // 多行 / 长选区不走词典翻译（≤120 字才查词），直接弹卡片交给 AI
        if (tooLongForDict) return;

        const apply = (dict: ZhEnDictionary) => {
          if (!aliveRef.current || id !== activeIdRef.current) return;
          const quick = translateSelection(dict, payload.text);
          if (
            quick?.words.length ||
            (quick && !canEngineSelection(payload.text))
          ) {
            patch({ result: quick, translating: false });
            return;
          }
          if (quick) patch({ result: quick, translating: false });
          // 先摆出词典直译保底；神经引擎译完后原位更新成通顺整句
          void translateSelectionWithEngine(dict, payload.text)
            .then((result) => {
              if (result && (result.sentence?.engine || !quick)) {
                patch({ result, translating: false });
              } else if (!result && !quick) {
                patch({ result: null, translating: false });
              } else {
                patch({ translating: false });
              }
            })
            .catch(() => patch({ translating: false }));
        };

        if (dictRef.current) {
          apply(dictRef.current);
          return;
        }
        void loadZhEnDictionary()
          .then((dict) => {
            dictRef.current = dict;
            apply(dict);
          })
          .catch(() => {
            // 词库加载失败也保留小窗：仍然可以「交给我吧」让 AI 回答
            patch({ translating: false });
          });
      },
    );

    const offClose = listen(POPUP_CLOSE_EVENT, () => {
      if (!aliveRef.current) return;
      pinnedRef.current = false;
      activeIdRef.current = 0;
      abortAi();
      setPopup(null);
      setCopied(null);
    });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      clearHideTimer();
      pinnedRef.current = false;
      activeIdRef.current = 0;
      abortAi();
      setPopup(null);
      setCopied(null);
      void invoke('selection_popup_drag_arm', { armed: false }).catch(() => {});
      hideWindow();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      aliveRef.current = false;
      pinnedRef.current = false;
      clearHideTimer();
      aiAbortRef.current?.abort();
      aiAbortRef.current = null;
      window.removeEventListener('keydown', onKeyDown);
      offDictChange();
      void off.then((unlisten) => unlisten());
      void offClose.then((unlisten) => unlisten());
      void invoke('selection_popup_drag_arm', { armed: false }).catch(() => {});
    };
  }, []);

  // 卡片渲染完后量出真实尺寸，把物理像素宽高连同事件 id 交给 Rust 摆窗口
  useEffect(() => {
    if (!popup || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const width = Math.ceil((rect.width + POPUP_PAD * 2) * dpr);
    const height = Math.ceil((rect.height + POPUP_PAD * 2) * dpr);
    void invoke('selection_popup_present', {
      id: popup.id,
      x: popup.x,
      y: popup.y,
      width,
      height,
      pinned: popup.pinned,
    }).catch(() => {});
  }, [popup]);

  const finishAndHide = () => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
    }
    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null;
      setPopup(null);
      setCopied(null);
      hideWindow();
    }, 520);
  };

  const handlePick = async (text: string) => {
    setCopied(text);
    try {
      await invoke('selection_popup_copy', { text });
    } catch {
      /* 复制失败也继续收起 */
    }
    finishAndHide();
  };

  const handleReplace = async (text: string) => {
    if (!popup) return;
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    try {
      await invoke('selection_popup_replace', { text });
    } catch {
      /* 替换失败也收起，避免小窗残留挡视线 */
    }
    setPopup(null);
    setCopied(null);
    hideWindow();
  };

  const armDrag = (armed: boolean) => {
    void invoke('selection_popup_drag_arm', { armed }).catch(() => {});
  };

  /** 点「交给我吧」：小窗钉在原位置，展开 AI 面板并开始流式回答 */
  const handleAskAi = () => {
    if (!popup || popup.pinned) return;
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    const text = popup.text;
    pinnedRef.current = true;
    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;
    setPopup((prev) => (prev ? { ...prev, pinned: true } : prev));
    setAi({ phase: 'loading', answer: '', error: '', unavailable: false });
    void streamLocalAi(text, controller.signal, (answer) => {
      if (!aliveRef.current || aiAbortRef.current !== controller) return;
      setAi((prev) => ({ ...prev, phase: 'streaming', answer }));
    })
      .then((outcome) => {
        if (!aliveRef.current || aiAbortRef.current !== controller) return;
        aiAbortRef.current = null;
        if (outcome === 'unavailable') {
          setAi({ phase: 'error', answer: '', error: '', unavailable: true });
          return;
        }
        setAi((prev) =>
          prev.answer
            ? { ...prev, phase: 'done' }
            : { ...prev, phase: 'error', error: t('Sel-Ai-Empty') },
        );
      })
      .catch((err: unknown) => {
        if (!aliveRef.current || aiAbortRef.current !== controller) return;
        aiAbortRef.current = null;
        if (err instanceof Error && err.name === 'AbortError') {
          setAi((prev) => ({ ...prev, phase: 'done' }));
          return;
        }
        const message = err instanceof Error ? err.message : String(err);
        setAi((prev) => ({ ...prev, phase: 'error', error: message }));
      });
  };

  const handleCloseAi = () => {
    pinnedRef.current = false;
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    activeIdRef.current = 0;
    setAi(EMPTY_AI);
    setPopup(null);
    setCopied(null);
    armDrag(false);
    hideWindow();
  };

  const aiBusy = ai.phase === 'loading' || ai.phase === 'streaming';

  return (
    <div className='nvmd-popup-root'>
      {popup &&
        (popup.pinned ? (
          <div
            ref={cardRef}
            className='nvmd-selpop nvmd-selpop-standalone nvmd-selpop-ai'
            role='dialog'
            aria-label={t('Sel-Ai-Title')}
          >
            <div className='nvmd-selpop-ai-head'>
              <div
                className='nvmd-selpop-ai-drag'
                title={t('Sel-Ai-Drag')}
                onPointerEnter={() => armDrag(true)}
                onPointerLeave={() => armDrag(false)}
                onPointerDown={() => armDrag(true)}
                onPointerUp={() => armDrag(false)}
                onPointerCancel={() => armDrag(false)}
              >
                <Sparkles className='nvmd-selpop-ai-icon' aria-hidden='true' />
                <span className='nvmd-selpop-ai-title'>{t('Sel-Ai-Ask')}</span>
                <GripHorizontal
                  className='nvmd-selpop-ai-grip'
                  aria-hidden='true'
                />
              </div>
              <button
                type='button'
                className='nvmd-selpop-ai-close'
                title={t('Sel-Ai-Close')}
                aria-label={t('Sel-Ai-Close')}
                onClick={handleCloseAi}
              >
                <X className='nvmd-selpop-ai-closeicon' aria-hidden='true' />
              </button>
            </div>
            <div className='nvmd-selpop-ai-question'>
              <span className='nvmd-selpop-ai-qlabel'>
                {t('Sel-Ai-Selected')}
              </span>
              <span className='nvmd-selpop-ai-qtext' title={popup.text}>
                {popup.text}
              </span>
            </div>
            <div className='nvmd-selpop-ai-answer'>
              {ai.unavailable ? (
                <div className='nvmd-selpop-ai-error'>
                  <strong>{t('Llm-Not-Installed')}</strong>
                  <span>{t('Llm-Not-Installed-Hint')}</span>
                </div>
              ) : ai.phase === 'error' ? (
                <div className='nvmd-selpop-ai-error'>
                  {t('Llm-Error-Detail', {
                    error: ai.error || t('Llm-Error'),
                  })}
                </div>
              ) : ai.answer ? (
                <>
                  <div className='nvmd-selpop-ai-text'>{ai.answer}</div>
                  {aiBusy ? (
                    <span
                      className='nvmd-selpop-ai-cursor'
                      aria-hidden='true'
                    />
                  ) : null}
                </>
              ) : (
                <span className='nvmd-selpop-ai-loading'>
                  <LoaderCircle
                    className='nvmd-selpop-ai-spin'
                    aria-hidden='true'
                  />
                  {t('Sel-Ai-Loading')}
                </span>
              )}
            </div>
            <div className='nvmd-selpop-ai-foot'>{t('Sel-Ai-Foot')}</div>
          </div>
        ) : (
          <SelectionResultCard
            result={popup.result}
            sourceText={popup.text}
            placeholder={
              popup.translating ? t('Sel-Trans-Loading') : t('Sel-Ai-No-Result')
            }
            copied={copied}
            cardRef={cardRef}
            className='nvmd-selpop-standalone'
            onPick={(target) => void handlePick(target)}
            onReplace={(target) => void handleReplace(target)}
            footer={
              <div className='nvmd-selpop-foot'>
                <button
                  type='button'
                  className='nvmd-selpop-ai-btn'
                  onClick={handleAskAi}
                >
                  <Sparkles
                    className='nvmd-selpop-ai-btnicon'
                    aria-hidden='true'
                  />
                  <span>{t('Sel-Ai-Ask')}</span>
                </button>
              </div>
            }
          />
        ))}
    </div>
  );
};
