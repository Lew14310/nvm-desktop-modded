/**
 * 系统级划词翻译小窗（独立透明窗口 /selection-popup）。
 * Windows 端全局钩子在别的软件里选中词后，通过 `nvmd-selection-text` 事件把
 * 选中的文字与屏幕坐标传进来；这里复用离线词典算出结果，量好卡片尺寸后
 * 交给 Rust 把窗口无焦点地摆到光标旁边。点击条目由 Rust 写剪贴板，避免
 * 非激活窗口调 navigator.clipboard 被拒绝。
 */
import { invoke } from '@tauri-apps/api/core';
import { listen, type Event } from '@tauri-apps/api/event';
import { useEffect, useRef, useState } from 'react';

import { SelectionResultCard } from '@/components/selection-result-card';
import { translateSelectionWithEngine } from '@/lib/bergamot-engine';
import {
  canEngineSelection,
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
const POPUP_PAD = 8;

type SelectionPayload = { id: number; text: string; x: number; y: number };
type PopupState = SelectionTranslation & { id: number; x: number; y: number };

const hideWindow = () => {
  void invoke('selection_popup_hide').catch(() => {});
};

export const Component: React.FC = () => {
  const [popup, setPopup] = useState<PopupState | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const dictRef = useRef<ZhEnDictionary | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const aliveRef = useRef(true);
  const activeIdRef = useRef(0);
  const hideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    aliveRef.current = true;
    const clearHideTimer = () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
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
        const id = Number(payload.id) || 0;
        activeIdRef.current = id;
        clearHideTimer();
        setCopied(null);

        const apply = (dict: ZhEnDictionary) => {
          if (!aliveRef.current || id !== activeIdRef.current) return;
          const quick = translateSelection(dict, payload.text);
          const setResult = (result: SelectionTranslation | null) => {
            if (!aliveRef.current || id !== activeIdRef.current) return;
            if (!result) {
              setPopup(null);
              hideWindow();
              return;
            }
            setPopup({ ...result, id, x: payload.x, y: payload.y });
          };
          if (
            quick?.words.length ||
            (quick && !canEngineSelection(payload.text))
          ) {
            setResult(quick);
            return;
          }
          // 先摆出词典直译保底；神经引擎译完后原位更新成通顺整句
          if (quick) setResult(quick);
          void translateSelectionWithEngine(dict, payload.text)
            .then((result) => {
              if (!aliveRef.current || id !== activeIdRef.current) return;
              if (result && (result.sentence?.engine || !quick)) {
                setResult(result);
              } else if (!result && !quick) {
                setResult(null);
              }
            })
            .catch(() => {
              /* 引擎异常时保留词典直译结果 */
            });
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
            /* 词库失败则保持隐藏 */
          });
      },
    );

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      clearHideTimer();
      setPopup(null);
      setCopied(null);
      hideWindow();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      aliveRef.current = false;
      clearHideTimer();
      window.removeEventListener('keydown', onKeyDown);
      offDictChange();
      void off.then((unlisten) => unlisten());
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

  return (
    <div className='nvmd-popup-root'>
      {popup && (
        <SelectionResultCard
          result={popup}
          copied={copied}
          cardRef={cardRef}
          className='nvmd-selpop-standalone'
          onPick={(target) => void handlePick(target)}
          onReplace={(target) => void handleReplace(target)}
        />
      )}
    </div>
  );
};
