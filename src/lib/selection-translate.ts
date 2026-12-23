/**
 * 划词 / 输入框翻译：把中文或英文的单词、短语、句子映射成词典条目或逐词直译。
 * 同时提供跨模块（普通页面 DOM 选区、IDE 编辑器选区）唤醒弹窗的小事件通道。
 * 纯函数与词典加载都复用 zh-en-dict，不联网。
 */
import {
  normalizeZhEnQuery,
  type ZhEnDictionary,
  type ZhEnWord,
} from '@/lib/zh-en-dict';

export type SelectionDirection = 'zh-en' | 'en-zh';

export type TranslationSegment = {
  /** 原文片段（中文词或英文单词） */
  source: string;
  /** 片段命中的词条；未命中为空数组 */
  words: ZhEnWord[];
};

export type SentenceTranslation = {
  /** 逐词直译拼接后的整句译文 */
  text: string;
  segments: TranslationSegment[];
};

export type SelectionTranslation = {
  direction: SelectionDirection;
  /** 规范化后的命中文本（中文词 / 英文词 / 原句） */
  source: string;
  words: ZhEnWord[];
  /** 整句（离线逐词直译）：整句精确命中词典时放在 words 里，不设此字段 */
  sentence?: SentenceTranslation;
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
const MAX_ZH_TERM_LENGTH = 32;
/** 划词直译的字数上限：覆盖常见长句，又不至于拖一大段文字 */
const MAX_SELECTION_LENGTH = 120;
const IDENTIFIER = /^[A-Za-z][A-Za-z0-9_'$-]*$/;
/** 划词弹窗只对“像自然语言”的句子做逐词直译，避免选代码 / 路径时乱弹 */
const ZH_PROSE =
  /^[\u3400-\u9fff0-9\s，。！？、；：""''‘’《》〈〉（）()·…—\-;,.!?]+$/;
const EN_PROSE = /^[A-Za-z][A-Za-z\s'",.!?;:'’\-–—]*$/;

/** 含中文 → 中译英；否则英译中（自动识别输入语言） */
export function detectTranslationDirection(raw: string): SelectionDirection {
  return /[\u3400-\u9fff]/.test(raw) ? 'zh-en' : 'en-zh';
}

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

/** 逐词直译时取释义的首行、去掉词性前缀并截断，避免整句太长 */
function compactGloss(word: ZhEnWord): string {
  const line = cleanTranslationLines(word.translation)[0] ?? '';
  const plain = line
    .replace(
      /^(?:(?:n|v|vt|vi|a|adj|ad|adv|prep|conj|pron|int|interj|num|art|aux|abbr|pl)\.\s*)+/i,
      '',
    )
    .replace(/^\[[^\]]*\]\s*/, '');
  const text = plain || word.word;
  return text.length > 32 ? `${text.slice(0, 32)}…` : text;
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

/** 去掉英文句子首尾标点并压掉多余空格，再去词典里查整句 / 短语 */
function normalizeEnPhrase(raw: string): string {
  return raw
    .replace(/[“”"'‘’]/g, '')
    .trim()
    .replace(/^[\s.,!?;:()[\]]+|[\s.,!?;:()[\]]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 中文按词典词条做最长匹配拆分；查不到的字保留为未命中片段 */
function segmentZh(
  dict: ZhEnDictionary,
  normalized: string,
): TranslationSegment[] {
  const segments: TranslationSegment[] = [];
  let i = 0;
  while (i < normalized.length) {
    let matched = '';
    const maxLen = Math.min(MAX_ZH_TERM_LENGTH, normalized.length - i);
    for (let len = maxLen; len >= 1; len -= 1) {
      const part = normalized.slice(i, i + len);
      if (dict.hasTerm(part)) {
        matched = part;
        break;
      }
    }
    if (matched) {
      segments.push({ source: matched, words: dict.lookup(matched) });
      i += matched.length;
      continue;
    }
    const ch = normalized[i];
    i += 1;
    const last = segments[segments.length - 1];
    if (last && last.words.length === 0) last.source += ch;
    else segments.push({ source: ch, words: [] });
  }
  return segments;
}

function translateZh(
  dict: ZhEnDictionary,
  raw: string,
  allowSentence: boolean,
): SelectionTranslation | null {
  const normalized = normalizeZhEnQuery(raw);
  if (!normalized) return null;
  const direct = dict.lookup(normalized);
  if (direct.length) {
    return { direction: 'zh-en', source: normalized, words: direct };
  }
  if (!allowSentence) return null;
  const segments = segmentZh(dict, normalized);
  const matched = segments.filter((segment) => segment.words.length);
  if (!matched.length) return null;
  const text = matched
    .map((segment) => segment.words[0].word)
    .join(' ')
    .trim();
  if (!text) return null;
  return {
    direction: 'zh-en',
    source: raw.trim(),
    words: [],
    sentence: { text, segments },
  };
}

function translateEn(
  dict: ZhEnDictionary,
  raw: string,
  allowSentence: boolean,
): SelectionTranslation | null {
  const text = raw.trim().replace(/\s+/g, ' ');
  if (!text) return null;
  const phrase = normalizeEnPhrase(text);
  if (!phrase) return null;
  const direct = dict.lookupEn(phrase);
  if (direct.length) {
    return { direction: 'en-zh', source: phrase, words: direct };
  }
  if (!/\s/.test(phrase) && IDENTIFIER.test(phrase)) {
    const parts = splitIdentifier(phrase);
    if (parts.length >= 2) {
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
      if (words.length) {
        return { direction: 'en-zh', source: phrase, words };
      }
    }
  }
  if (!allowSentence) return null;
  const tokens = phrase.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g) ?? [];
  if (tokens.length < 2) return null;
  const segments: TranslationSegment[] = [];
  for (const token of tokens) {
    let words = dict.lookupEn(token);
    if (!words.length) {
      const parts = splitIdentifier(token);
      if (parts.length >= 2) {
        words = parts.flatMap((part) => dict.lookupEn(part));
      }
    }
    segments.push({ source: token, words });
  }
  if (!segments.some((segment) => segment.words.length)) return null;
  const translated = segments
    .map((segment) =>
      segment.words.length ? compactGloss(segment.words[0]) : segment.source,
    )
    .join(' ')
    .trim();
  if (!translated) return null;
  return {
    direction: 'en-zh',
    source: phrase,
    words: [],
    sentence: { text: translated, segments },
  };
}

/**
 * 收藏夹 / 设置里的翻译输入框：中英自动识别，单词、短语、句子都可以译。
 * 整句先查词典（精确短语 / 例句），查不到就离线逐词直译。
 */
export function translateText(
  dict: ZhEnDictionary,
  raw: string,
): SelectionTranslation | null {
  const text = raw.trim().replace(/\s+/g, ' ');
  if (!text || text.length > 300) return null;
  return detectTranslationDirection(text) === 'zh-en'
    ? translateZh(dict, text, true)
    : translateEn(dict, text, true);
}

/**
 * 对选中的文本做一次离线翻译。
 * 单词 / 标识符精确查词；自然语言句子（≤120 字）退化为逐词直译；
 * 代码片段、路径等查不到就返回 null（不弹窗）。
 */
export function translateSelection(
  dict: ZhEnDictionary,
  raw: string,
): SelectionTranslation | null {
  const text = raw.trim().replace(/\s+/g, ' ');
  if (!text || text.length > MAX_SELECTION_LENGTH) return null;
  if (/[\u3400-\u9fff]/.test(text)) {
    const allowSentence = ZH_PROSE.test(text);
    return translateZh(dict, text, allowSentence);
  }
  const direct = translateEn(dict, text, false);
  if (direct) return direct;
  if (!EN_PROSE.test(text)) return null;
  return translateEn(dict, text, true);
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
