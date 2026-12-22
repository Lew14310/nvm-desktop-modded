/**
 * 选中词翻译：把选中的中文词 / 英文标识符映射成词典条目，
 * 并提供跨模块（普通页面 DOM 选区、IDE 编辑器选区）唤醒弹窗的小事件通道。
 * 纯函数与词典加载都复用 zh-en-dict，不联网。
 */
import {
  normalizeZhEnQuery,
  type ZhEnDictionary,
  type ZhEnWord,
} from '@/lib/zh-en-dict';

export type SelectionDirection = 'zh-en' | 'en-zh';

export type SelectionTranslation = {
  direction: SelectionDirection;
  /** 规范化后的命中文本（中文词或英文词） */
  source: string;
  words: ZhEnWord[];
};

/** 弹窗锚点：选区在视口中的位置（x 为水平中心，top/bottom 为上下边） */
export type SelectionAnchor = {
  x: number;
  top: number;
  bottom: number;
};

export type SelectionRequest = {
  text: string;
  anchor: SelectionAnchor;
};

const REQUEST_EVENT = 'nvmd:selection-translate';
const HAN_TERM = /^[\u4e00-\u9fff]{1,12}$/;
const IDENTIFIER = /^[A-Za-z][A-Za-z0-9_'$-]*$/;

/** 把 camelCase / snake_case / kebab-case 标识符拆成可查词的片段 */
export function splitIdentifier(value: string): string[] {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z]+/)
    .filter((part) => part.length >= 2);
}

/** 翻译词条里的中文释义，去掉字面 \n、[计] 标签与空行 */
export function cleanTranslationLines(translation: string): string[] {
  return translation
    .replace(/\\n/g, '\n')
    .split('\n')
    .map((line) => line.trim().replace(/^\[计\]\s*/, ''))
    .filter(Boolean);
}

export function formatTranslationInline(translation: string): string {
  return cleanTranslationLines(translation).join(' / ');
}

/** 点击某条结果时要复制的文字：中→英复制英文词，英→中复制中文释义 */
export function selectionCopyText(
  direction: SelectionDirection,
  word: ZhEnWord,
): string {
  return direction === 'zh-en'
    ? word.word
    : cleanTranslationLines(word.translation).join('\n');
}

/**
 * 对选中的文本做一次离线查词；不是单词/词库里没有就返回 null（不弹窗）。
 * 英文标识符查不到时按 camelCase 片段拆开逐个查，如 getProvinceList。
 */
export function translateSelection(
  dict: ZhEnDictionary,
  raw: string,
): SelectionTranslation | null {
  const text = raw.trim();
  if (!text || text.length > 48) return null;
  if (/[\u4e00-\u9fff]/.test(text)) {
    const normalized = normalizeZhEnQuery(text);
    if (!HAN_TERM.test(normalized)) return null;
    const words = dict.lookup(normalized);
    return words.length
      ? { direction: 'zh-en', source: normalized, words }
      : null;
  }
  if (!IDENTIFIER.test(text)) return null;
  const direct = dict.lookupEn(text);
  if (direct.length) return { direction: 'en-zh', source: text, words: direct };
  const parts = splitIdentifier(text);
  if (parts.length < 2) return null;
  const seen = new Set<string>();
  const words: ZhEnWord[] = [];
  for (const part of parts) {
    for (const word of dict.lookupEn(part)) {
      const key = word.word.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      words.push(word);
    }
  }
  return words.length ? { direction: 'en-zh', source: text, words } : null;
}

export function requestSelectionTranslation(request: SelectionRequest): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<SelectionRequest>(REQUEST_EVENT, { detail: request }),
  );
}

export function clearSelectionTranslation(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(REQUEST_EVENT));
}

export function subscribeSelectionTranslation(
  listener: (request: SelectionRequest | null) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<SelectionRequest | undefined>).detail;
    listener(
      detail && typeof detail.text === 'string' && detail.anchor
        ? detail
        : null,
    );
  };
  window.addEventListener(REQUEST_EVENT, handler);
  return () => window.removeEventListener(REQUEST_EVENT, handler);
}
