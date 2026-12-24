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
import {
  ArrowUp,
  GripHorizontal,
  LoaderCircle,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { MarkdownView } from '@/components/markdown-view';
import { SelectionResultCard } from '@/components/selection-result-card';
import { translateSelectionWithEngine } from '@/lib/bergamot-engine';
import {
  buildLocalLlmMessages,
  getLlmModelStatus,
  LOCAL_LLM_PARAMS,
  localLlmFetch,
  type LlmChatMessage,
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

type AiTurn = { role: 'user' | 'assistant'; content: string };

type AiState = {
  phase: AiPhase;
  answer: string;
  error: string;
  /** 本地大模型还没导入（不是请求出错） */
  unavailable: boolean;
  /** 已完成的对话（首轮回答 + 追问与回复），当前流式内容仍在 answer 里 */
  thread: AiTurn[];
};

const EMPTY_AI: AiState = {
  phase: 'idle',
  answer: '',
  error: '',
  unavailable: false,
  thread: [],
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
  messages: ReadonlyArray<LlmChatMessage>,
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
      messages: buildLocalLlmMessages(messages),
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
  const [followUp, setFollowUp] = useState('');
  const dictRef = useRef<ZhEnDictionary | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const answerRef = useRef<HTMLDivElement>(null);
  const pendulumRef = useRef<HTMLDivElement>(null);
  const faceRef = useRef<HTMLDivElement>(null);
  const aliveRef = useRef(true);
  const activeIdRef = useRef(0);
  const pinnedRef = useRef(false);
  const aiAbortRef = useRef<AbortController | null>(null);
  const historyRef = useRef<LlmChatMessage[]>([]);
  const hideTimerRef = useRef<number | null>(null);
  const aiBusy = ai.phase === 'loading' || ai.phase === 'streaming';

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
      historyRef.current = [];
      setFollowUp('');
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

  // 对话区始终跟到最底下：流式输出、发出追问、切换新会话都不再停在顶部
  useEffect(() => {
    const el = answerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [ai.thread, ai.answer, ai.phase, ai.unavailable]);

  // 挂绳物理：真实单摆（弹簧 + 阻尼），打开时从窗口顶部被拉下并带着初速度摆动；
  // 抓住挂带或金属夹扣甩出去，松手后按角速度惯性回弹，能量耗尽自然停稳。
  useEffect(() => {
    if (!popup?.pinned) return;
    const node = pendulumRef.current;
    const face = faceRef.current;
    const stage = cardRef.current;
    if (!node || !stage) return;
    if (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const MAX_ANGLE = 0.72;
    const SPRING = 32;
    const DAMPING = 1.5;
    const state = {
      angle: -0.14,
      velocity: 2.6,
      dragging: false,
      pointerId: -1,
      lastAngle: -0.14,
      lastAt: 0,
      raf: 0,
    };

    const paint = () => {
      node.style.transform = `rotate(${state.angle.toFixed(4)}rad)`;
      if (face) {
        const tilt = Math.max(-9, Math.min(9, -state.velocity * 1.3));
        const turn = state.angle * 26;
        face.style.transform = `perspective(900px) rotateY(${turn.toFixed(2)}deg) rotateX(${tilt.toFixed(2)}deg)`;
      }
    };

    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000));
      last = now;
      if (!state.dragging) {
        const accel = -SPRING * state.angle - DAMPING * state.velocity;
        state.velocity += accel * dt;
        state.angle += state.velocity * dt;
        if (
          Math.abs(state.angle) < 0.0012 &&
          Math.abs(state.velocity) < 0.004
        ) {
          state.angle = 0;
          state.velocity = 0;
          node.style.transform = '';
          if (face) face.style.transform = '';
          state.raf = 0;
          return;
        }
        paint();
      }
      state.raf = requestAnimationFrame(tick);
    };

    const wake = () => {
      if (state.raf) return;
      last = performance.now();
      state.raf = requestAnimationFrame(tick);
    };

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const target = event.target as HTMLElement | null;
      if (!target) return;
      // 输入框、按钮、正文选区、标题栏（窗口拖动）都保留原行为，其余卡面可抓住甩动
      if (
        target.closest(
          'input, textarea, button, a, form, .nvmd-selpop-ai-drag, .nvmd-selpop-ai-answer, .nvmd-selpop-ai-question',
        )
      ) {
        return;
      }
      state.dragging = true;
      state.pointerId = event.pointerId;
      state.lastAngle = state.angle;
      state.lastAt = performance.now();
      state.velocity = 0;
      node.classList.add('is-dragging');
      node.setPointerCapture(event.pointerId);
      event.preventDefault();
      wake();
    };

    const onMove = (event: PointerEvent) => {
      if (!state.dragging || event.pointerId !== state.pointerId) return;
      const rect = stage.getBoundingClientRect();
      const dx = event.clientX - (rect.left + rect.width / 2);
      const dy = Math.max(52, event.clientY - rect.top);
      const raw = Math.atan2(dx, dy);
      const next = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, raw));
      const now = performance.now();
      const dt = Math.max(0.008, (now - state.lastAt) / 1000);
      const instant = (next - state.lastAngle) / dt;
      state.velocity = state.velocity * 0.55 + instant * 0.45;
      state.angle = next;
      state.lastAngle = next;
      state.lastAt = now;
      paint();
    };

    const onUp = (event: PointerEvent) => {
      if (event.pointerId !== state.pointerId) return;
      state.dragging = false;
      state.pointerId = -1;
      state.velocity = Math.max(-14, Math.min(14, state.velocity));
      node.classList.remove('is-dragging');
      if (node.hasPointerCapture(event.pointerId)) {
        node.releasePointerCapture(event.pointerId);
      }
      wake();
    };

    node.addEventListener('pointerdown', onDown);
    node.addEventListener('pointermove', onMove);
    node.addEventListener('pointerup', onUp);
    node.addEventListener('pointercancel', onUp);
    paint();
    wake();

    return () => {
      if (state.raf) cancelAnimationFrame(state.raf);
      node.removeEventListener('pointerdown', onDown);
      node.removeEventListener('pointermove', onMove);
      node.removeEventListener('pointerup', onUp);
      node.removeEventListener('pointercancel', onUp);
      node.classList.remove('is-dragging');
    };
  }, [popup?.pinned]);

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

  /** 发起一轮本地 AI 请求：流式更新当前回答，完成后落入会话记录 */
  const runAi = (request: LlmChatMessage[], controller: AbortController) => {
    setAi((prev) => ({
      ...prev,
      phase: 'loading',
      answer: '',
      error: '',
      unavailable: false,
    }));
    let answer = '';
    void streamLocalAi(request, controller.signal, (next) => {
      answer = next;
      if (!aliveRef.current || aiAbortRef.current !== controller) return;
      setAi((prev) => ({ ...prev, phase: 'streaming', answer: next }));
    })
      .then((outcome) => {
        if (!aliveRef.current || aiAbortRef.current !== controller) return;
        aiAbortRef.current = null;
        if (outcome === 'unavailable') {
          setAi((prev) => ({
            ...prev,
            phase: 'error',
            answer: '',
            error: '',
            unavailable: true,
          }));
          return;
        }
        if (!answer) {
          setAi((prev) => ({
            ...prev,
            phase: 'error',
            answer: '',
            error: t('Sel-Ai-Empty'),
          }));
          return;
        }
        historyRef.current = [
          ...request,
          { role: 'assistant', content: answer },
        ];
        setAi((prev) => ({
          ...prev,
          phase: 'done',
          answer: '',
          thread: [...prev.thread, { role: 'assistant', content: answer }],
        }));
      })
      .catch((err: unknown) => {
        if (!aliveRef.current || aiAbortRef.current !== controller) return;
        aiAbortRef.current = null;
        if (err instanceof Error && err.name === 'AbortError') {
          setAi((prev) => ({ ...prev, phase: 'done', answer: '' }));
          return;
        }
        const message = err instanceof Error ? err.message : String(err);
        setAi((prev) => ({
          ...prev,
          phase: 'error',
          answer: '',
          error: message,
        }));
      });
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
    historyRef.current = [
      { role: 'user', content: buildSelectionPrompt(text) },
    ];
    setFollowUp('');
    setPopup((prev) => (prev ? { ...prev, pinned: true } : prev));
    setAi({ ...EMPTY_AI, phase: 'loading' });
    runAi(historyRef.current, controller);
  };

  /** 输入框获得焦点时把键盘焦点交给小窗，才能继续打字追问 */
  const focusComposer = () => {
    if (!pinnedRef.current) return;
    void invoke('selection_popup_focus')
      .then(() => inputRef.current?.focus())
      .catch(() => {});
  };

  /** 回答说完后继续追问：带上前面完整会话作为上下文 */
  const sendFollowUp = () => {
    const question = followUp.trim();
    if (!question || aiBusy || ai.unavailable || !pinnedRef.current) return;
    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;
    const request: LlmChatMessage[] = [
      ...historyRef.current,
      { role: 'user', content: question },
    ];
    setFollowUp('');
    setAi((prev) => ({
      ...prev,
      thread: [...prev.thread, { role: 'user', content: question }],
    }));
    runAi(request, controller);
  };

  const handleCloseAi = () => {
    pinnedRef.current = false;
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    historyRef.current = [];
    setFollowUp('');
    activeIdRef.current = 0;
    setAi(EMPTY_AI);
    setPopup(null);
    setCopied(null);
    armDrag(false);
    hideWindow();
  };

  return (
    <div className='nvmd-popup-root'>
      {popup &&
        (popup.pinned ? (
          <div ref={cardRef} className='nvmd-selpop-lanyard'>
            <div className='nvmd-selpop-lanyard-drop'>
              <div ref={pendulumRef} className='nvmd-selpop-lanyard-pendulum'>
                <div
                  className='nvmd-selpop-lanyard-strap'
                  title={t('Sel-Ai-Swing')}
                >
                  <span className='nvmd-selpop-lanyard-band is-left' />
                  <span className='nvmd-selpop-lanyard-band is-right' />
                </div>
                <span
                  className='nvmd-selpop-lanyard-clip'
                  title={t('Sel-Ai-Swing')}
                />
                <div
                  ref={faceRef}
                  className='nvmd-selpop nvmd-selpop-ai nvmd-selpop-lanyard-card'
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
                      <Sparkles
                        className='nvmd-selpop-ai-icon'
                        aria-hidden='true'
                      />
                      <span className='nvmd-selpop-ai-title'>
                        {t('Sel-Ai-Ask')}
                      </span>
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
                      <X
                        className='nvmd-selpop-ai-closeicon'
                        aria-hidden='true'
                      />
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
                  <div ref={answerRef} className='nvmd-selpop-ai-answer'>
                    {ai.unavailable ? (
                      <div className='nvmd-selpop-ai-error'>
                        <strong>{t('Llm-Not-Installed')}</strong>
                        <span>{t('Llm-Not-Installed-Hint')}</span>
                      </div>
                    ) : (
                      <>
                        {ai.thread.map((turn, index) => (
                          <div
                            key={`${turn.role}-${index}`}
                            className={`nvmd-selpop-ai-turn is-${turn.role}`}
                          >
                            {turn.role === 'assistant' ? (
                              <MarkdownView
                                content={turn.content}
                                className='nvmd-ai-md'
                              />
                            ) : (
                              turn.content
                            )}
                          </div>
                        ))}
                        {ai.phase === 'error' ? (
                          <div className='nvmd-selpop-ai-error'>
                            {t('Llm-Error-Detail', {
                              error: ai.error || t('Llm-Error'),
                            })}
                          </div>
                        ) : null}
                        {ai.answer ? (
                          <div className='nvmd-selpop-ai-turn is-assistant'>
                            <MarkdownView
                              content={ai.answer}
                              className='nvmd-ai-md'
                              streaming={
                                aiBusy
                                  ? {
                                      hasNextChunk: true,
                                      incompleteMarkdown: 'complete',
                                      enableAnimation: false,
                                    }
                                  : false
                              }
                            />
                            {aiBusy ? (
                              <span
                                className='nvmd-selpop-ai-cursor'
                                aria-hidden='true'
                              />
                            ) : null}
                          </div>
                        ) : aiBusy ? (
                          <span className='nvmd-selpop-ai-loading'>
                            <LoaderCircle
                              className='nvmd-selpop-ai-spin'
                              aria-hidden='true'
                            />
                            {t('Sel-Ai-Loading')}
                          </span>
                        ) : null}
                      </>
                    )}
                  </div>
                  {!ai.unavailable && (
                    <form
                      className='nvmd-selpop-ai-compose'
                      onSubmit={(event) => {
                        event.preventDefault();
                        sendFollowUp();
                      }}
                    >
                      <input
                        ref={inputRef}
                        className='nvmd-selpop-ai-input'
                        value={followUp}
                        placeholder={t('Sel-Ai-Follow-Placeholder')}
                        aria-label={t('Sel-Ai-Follow-Placeholder')}
                        autoComplete='off'
                        spellCheck={false}
                        disabled={aiBusy}
                        onChange={(event) => setFollowUp(event.target.value)}
                        onPointerDown={focusComposer}
                        onFocus={focusComposer}
                      />
                      <button
                        type='submit'
                        className='nvmd-selpop-ai-send'
                        title={t('Sel-Ai-Send')}
                        aria-label={t('Sel-Ai-Send')}
                        disabled={aiBusy || !followUp.trim()}
                      >
                        <ArrowUp
                          className='nvmd-selpop-ai-sendicon'
                          aria-hidden='true'
                        />
                      </button>
                    </form>
                  )}
                </div>
              </div>
            </div>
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
