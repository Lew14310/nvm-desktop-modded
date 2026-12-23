/**
 * 全局选中翻译弹窗：在任何页面选中中文词 / 英文单词（含输入框与 IDE 编辑器）后，
 * 在选区旁弹出小卡片列出词典结果，点击任一条即复制。
 * 词库来自离线 zh-en-dict，不联网；与书签页翻译卡片共用同一份数据。
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { SelectionResultCard } from '@/components/selection-result-card';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { translateSelectionWithEngine } from '@/lib/bergamot-engine';
import {
  canEngineSelection,
  subscribeSelectionTranslation,
  translateSelection,
  type SelectionAnchor,
  type SelectionTranslation,
} from '@/lib/selection-translate';
import {
  loadZhEnDictionary,
  subscribeZhEnDictionaryChange,
  type ZhEnDictionary,
} from '@/lib/zh-en-dict';

const POPUP_WIDTH = 288;
const POPUP_GAP = 8;
const VIEWPORT_PAD = 8;
const ESTIMATED_HEIGHT = 200;

type PopupState = SelectionTranslation & { anchor: SelectionAnchor };

const inMonaco = (target: EventTarget | null): boolean =>
  target instanceof Element && Boolean(target.closest('.monaco-editor'));

/** 算出弹窗的 fixed 定位：默认贴选区下方，底部放不下就翻到上方，并夹在视口内 */
function popupStyle(popup: PopupState): CSSProperties {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(POPUP_WIDTH, Math.max(160, vw - VIEWPORT_PAD * 2));
  const left = Math.min(
    Math.max(VIEWPORT_PAD, popup.anchor.x - width / 2),
    Math.max(VIEWPORT_PAD, vw - width - VIEWPORT_PAD),
  );
  const below = popup.anchor.bottom + POPUP_GAP;
  const spaceBelow = vh - below;
  const placeAbove =
    spaceBelow < ESTIMATED_HEIGHT &&
    popup.anchor.top > ESTIMATED_HEIGHT + POPUP_GAP;
  return placeAbove
    ? {
        left,
        bottom: Math.max(VIEWPORT_PAD, vh - popup.anchor.top + POPUP_GAP),
      }
    : { left, top: Math.max(VIEWPORT_PAD, below) };
}

export const SelectionTranslator: React.FC = () => {
  const { t } = useTranslation();
  const [popup, setPopup] = useState<PopupState | null>(null);
  const [, copyText] = useCopyToClipboard();
  const popupRef = useRef<HTMLDivElement>(null);
  const dictRef = useRef<ZhEnDictionary | null>(null);
  const requestIdRef = useRef(0);

  const hide = useCallback(() => {
    requestIdRef.current += 1;
    setPopup((prev) => (prev ? null : prev));
  }, []);

  const show = useCallback((text: string, anchor: SelectionAnchor) => {
    const id = ++requestIdRef.current;
    const apply = (dict: ZhEnDictionary) => {
      if (id !== requestIdRef.current) return;
      const quick = translateSelection(dict, text);
      const setResult = (result: SelectionTranslation | null) => {
        if (id !== requestIdRef.current) return;
        setPopup((prev) => {
          if (!result) return prev ? null : prev;
          return { ...result, anchor };
        });
      };
      if (quick?.words.length || (quick && !canEngineSelection(text))) {
        setResult(quick);
        return;
      }
      // 先展示词典直译保底，神经引擎译完（如已导入模型）再替换成通顺整句
      if (quick) setResult(quick);
      void translateSelectionWithEngine(dict, text)
        .then((result) => {
          if (id !== requestIdRef.current) return;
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
    const cached = dictRef.current;
    if (cached) {
      apply(cached);
      return;
    }
    setPopup((prev) => (prev ? null : prev));
    void loadZhEnDictionary()
      .then((dict) => {
        dictRef.current = dict;
        apply(dict);
      })
      .catch(() => {
        /* 词库加载失败：静默不弹，不打扰正常操作 */
      });
  }, []);

  // 导入 / 移除完整词库后，下次选中重新加载新词库
  useEffect(
    () =>
      subscribeZhEnDictionaryChange(() => {
        dictRef.current = null;
      }),
    [],
  );

  // IDE 编辑器（Monaco）选区不是浏览器 DOM 选区，走事件通道进来
  useEffect(
    () =>
      subscribeSelectionTranslation((request) => {
        if (!request) {
          hide();
          return;
        }
        show(request.text, request.anchor);
      }),
    [hide, show],
  );

  // 普通页面：监听鼠标松开 / 键盘选区结束，读取 DOM 选区或输入框选区
  useEffect(() => {
    const insidePopup = (target: EventTarget | null) =>
      target instanceof Node && Boolean(popupRef.current?.contains(target));

    const readSelection = (
      event?: MouseEvent,
    ): { text: string; anchor: SelectionAnchor } | null => {
      const selection = window.getSelection();
      if (
        selection &&
        !selection.isCollapsed &&
        selection.rangeCount &&
        !(
          selection.anchorNode &&
          popupRef.current?.contains(selection.anchorNode)
        )
      ) {
        const text = selection.toString();
        if (text.trim()) {
          const rect = selection.getRangeAt(0).getBoundingClientRect();
          if (rect.width || rect.height) {
            return {
              text,
              anchor: {
                x: rect.left + rect.width / 2,
                top: rect.top,
                bottom: rect.bottom,
              },
            };
          }
          if (event) {
            return {
              text,
              anchor: {
                x: event.clientX,
                top: event.clientY,
                bottom: event.clientY,
              },
            };
          }
        }
      }
      const active = document.activeElement;
      if (
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement
      ) {
        const start = active.selectionStart ?? 0;
        const end = active.selectionEnd ?? 0;
        if (end > start) {
          const rect = active.getBoundingClientRect();
          const anchor = event
            ? {
                x: event.clientX,
                top: event.clientY,
                bottom: event.clientY,
              }
            : {
                x: rect.left + rect.width / 2,
                top: rect.bottom,
                bottom: rect.bottom,
              };
          return { text: active.value.slice(start, end), anchor };
        }
      }
      return null;
    };

    const handleMouseDown = (event: MouseEvent) => {
      if (insidePopup(event.target)) return;
      hide();
    };

    const handleMouseUp = (event: MouseEvent) => {
      if (insidePopup(event.target) || inMonaco(event.target)) return;
      const found = readSelection(event);
      if (found) show(found.text, found.anchor);
      else hide();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hide();
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'Escape') return;
      if (insidePopup(event.target) || inMonaco(event.target)) return;
      const found = readSelection();
      if (found) show(found.text, found.anchor);
      else hide();
    };

    const handleScroll = (event: Event) => {
      if (
        event.target instanceof Node &&
        popupRef.current?.contains(event.target)
      ) {
        return;
      }
      hide();
    };

    const handleDismiss = () => hide();

    document.addEventListener('mousedown', handleMouseDown, true);
    document.addEventListener('mouseup', handleMouseUp);
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('keyup', handleKeyUp);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleDismiss);
    window.addEventListener('blur', handleDismiss);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown, true);
      document.removeEventListener('mouseup', handleMouseUp);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleDismiss);
      window.removeEventListener('blur', handleDismiss);
    };
  }, [hide, show]);

  if (!popup) return null;

  const handlePick = async (text: string) => {
    const ok = await copyText(text);
    hide();
    if (!ok) return;
    const preview = text.length > 28 ? `${text.slice(0, 28)}…` : text;
    toast.success(t('Sel-Trans-Copied', { text: preview }));
  };

  /** 把译文写回当前可编辑选区（输入框 / 文本域 / contenteditable） */
  const replaceInPage = (text: string): boolean => {
    const active = document.activeElement;
    if (
      active instanceof HTMLInputElement ||
      active instanceof HTMLTextAreaElement
    ) {
      const start = active.selectionStart ?? 0;
      const end = active.selectionEnd ?? 0;
      if (end > start) {
        const next =
          active.value.slice(0, start) + text + active.value.slice(end);
        const proto =
          active instanceof HTMLTextAreaElement
            ? HTMLTextAreaElement.prototype
            : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter) setter.call(active, next);
        else active.value = next;
        const caret = start + text.length;
        try {
          active.setSelectionRange(caret, caret);
        } catch {
          /* 部分输入类型不支持选区 */
        }
        active.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      }
    }
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && selection.rangeCount) {
      const range = selection.getRangeAt(0);
      const node = range.commonAncestorContainer;
      const element =
        node.nodeType === Node.ELEMENT_NODE
          ? (node as Element)
          : node.parentElement;
      if (
        element?.closest(
          '[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"]',
        )
      ) {
        let ok = false;
        try {
          ok = document.execCommand('insertText', false, text);
        } catch {
          ok = false;
        }
        if (!ok) {
          range.deleteContents();
          range.insertNode(document.createTextNode(text));
          range.collapse(false);
          selection.removeAllRanges();
          selection.addRange(range);
        }
        return true;
      }
    }
    return false;
  };

  const handleReplace = async (text: string) => {
    const replaced = replaceInPage(text);
    hide();
    if (replaced) {
      toast.success(t('Sel-Trans-Replaced'));
      return;
    }
    // 选区所在位置不可输入：退回复制，避免用户点了没反应
    const ok = await copyText(text);
    if (ok) toast.success(t('Sel-Trans-Replace-Fallback'));
  };

  return (
    <SelectionResultCard
      result={popup}
      cardRef={popupRef}
      className='nvmd-selpop-floating'
      style={popupStyle(popup)}
      onPick={(target) => void handlePick(target)}
      onReplace={(target) => void handleReplace(target)}
      onMouseDown={(event) => event.preventDefault()}
    />
  );
};
