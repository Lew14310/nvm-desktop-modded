/**
 * 全局选中翻译弹窗：在任何页面选中中文词 / 英文单词（含输入框与 IDE 编辑器）后，
 * 在选区旁弹出小卡片列出词典结果，点击任一条即复制。
 * 词库来自离线 zh-en-dict，不联网；与书签页翻译卡片共用同一份数据。
 */
import { Copy } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import {
  formatTranslationInline,
  selectionCopyText,
  subscribeSelectionTranslation,
  translateSelection,
  type SelectionAnchor,
  type SelectionTranslation,
} from '@/lib/selection-translate';
import {
  loadZhEnDictionary,
  type ZhEnDictionary,
  type ZhEnWord,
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
      const result = translateSelection(dict, text);
      setPopup((prev) => {
        if (!result) return prev ? null : prev;
        return { ...result, anchor };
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

  const handlePick = async (word: ZhEnWord) => {
    const text = selectionCopyText(popup.direction, word);
    const ok = await copyText(text);
    hide();
    if (!ok) return;
    const preview = text.length > 28 ? `${text.slice(0, 28)}…` : text;
    toast.success(t('Sel-Trans-Copied', { text: preview }));
  };

  return (
    <div
      ref={popupRef}
      className='nvmd-selpop'
      data-direction={popup.direction}
      role='dialog'
      aria-label={t('Sel-Trans-Label')}
      style={popupStyle(popup)}
      onMouseDown={(event) => event.preventDefault()}
    >
      <div className='nvmd-selpop-head'>
        <span className='nvmd-selpop-dir'>
          {popup.direction === 'zh-en'
            ? t('Sel-Trans-ZhEn')
            : t('Sel-Trans-EnZh')}
        </span>
        <span className='nvmd-selpop-source' title={popup.source}>
          {popup.source}
        </span>
        <span className='nvmd-selpop-hint'>{t('Sel-Trans-Copy')}</span>
      </div>
      <div className='nvmd-selpop-list'>
        {popup.words.map((word, index) => (
          <button
            key={`${word.word}-${index}`}
            type='button'
            className='nvmd-selpop-item'
            title={t('Sel-Trans-Copy')}
            onClick={() => void handlePick(word)}
          >
            <span className='nvmd-selpop-body'>
              <span className='nvmd-selpop-toprow'>
                <span className='nvmd-selpop-word'>{word.word}</span>
                {word.phonetic && (
                  <span className='nvmd-selpop-phonetic'>
                    /{word.phonetic}/
                  </span>
                )}
              </span>
              <span className='nvmd-selpop-def'>
                {formatTranslationInline(word.translation)}
              </span>
            </span>
            <Copy className='nvmd-selpop-copy' aria-hidden='true' />
          </button>
        ))}
      </div>
    </div>
  );
};
