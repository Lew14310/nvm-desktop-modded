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
  /** 中英混用里的英文片段：原样保留、不翻译 */
  preserved?: boolean;
  /** 神经引擎译出的片段译文（中英混用的中文片段） */
  translated?: string;
};

/** 中英混用时的替换拼装片段：translate 存在表示中文片段（可替换），否则原样保留 */
export type SentencePart = {
  text: string;
  translate?: string;
};

export type SentenceTranslation = {
  /** 整句译文（逐词直译或神经引擎译文） */
  text: string;
  segments: TranslationSegment[];
  /** 仅中英混用结果有：保留原英文 / 标点，只替换中文片段 */
  parts?: SentencePart[];
  /** 译文来自 Bergamot 神经引擎（而非词典逐词直译） */
  engine?: boolean;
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
export const MAX_SELECTION_LENGTH = 120;
/** 收藏夹 / 设置翻译输入框的字数上限 */
export const MAX_TEXT_LENGTH = 300;
const IDENTIFIER = /^[A-Za-z][A-Za-z0-9_'$-]*$/;
/** 划词弹窗只对“像自然语言”的句子做整句翻译，避免选代码 / 路径时乱弹 */
const ZH_PROSE =
  /^[\u3400-\u9fff0-9\s，。！？、；：""''‘’《》〈〉（）()·…—\-;,.!?]+$/;
const EN_PROSE = /^[A-Za-z][A-Za-z\s'",.!?;:'’\-–—]*$/;
/** 中英混用：中文之外还夹着英文 / 数字 / 特殊符号；这些非中文内容一律原样保留 */
export function isMixedZhText(value: string): boolean {
  return (
    /[\u3400-\u9fff]/.test(value) &&
    /[^\u3400-\u9fff\s，。！？、；：""''‘’“”《》〈〉（）()·…—]/.test(value)
  );
}

const CJK_RUN = /[\u3400-\u9fff]+/g;
const LATIN_TOKEN = /[A-Za-z][A-Za-z0-9_'-]*/g;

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

/**
 * 按片段拼出整句：
 * - 非中文片段（英文 / 数字 / 特殊符号 / 空白）原样保留
 * - 只对中文片段的译文调用 render；紧贴英文或数字时补一个空格避免粘连
 */
export function renderSentenceParts(
  parts: SentencePart[],
  render: (translate: string) => string,
): string {
  let out = '';
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    if (part.translate === undefined) {
      out += part.text;
      continue;
    }
    const rendered = render(part.translate);
    if (!rendered) {
      out += part.text;
      continue;
    }
    const prevText = parts[index - 1]?.text ?? '';
    const nextText = parts[index + 1]?.text ?? '';
    const needBefore = /[A-Za-z0-9]$/.test(out) && !/\s$/.test(prevText);
    const needAfter = /^[A-Za-z0-9]/.test(nextText) && !/^\s/.test(nextText);
    out += `${needBefore ? ' ' : ''}${rendered}${needAfter ? ' ' : ''}`;
  }
  return out.trim();
}

/**
 * 中英混用：英文、数字、特殊符号原样保留不翻译，只把连续的中文片段按词典直译成英文。
 * 片段顺序、标点、符号、空白全部保持原样，替换时只替换中文片段。
 */
function translateMixedZh(
  dict: ZhEnDictionary,
  raw: string,
): SelectionTranslation | null {
  const text = raw.trim();
  if (!text) return null;
  const parts: SentencePart[] = [];
  const segments: TranslationSegment[] = [];
  let matchedAny = false;

  const pushKeep = (chunk: string) => {
    if (!chunk) return;
    parts.push({ text: chunk });
    for (const token of chunk.match(LATIN_TOKEN) ?? []) {
      segments.push({ source: token, words: [], preserved: true });
    }
  };

  let cursor = 0;
  for (const match of text.matchAll(CJK_RUN)) {
    const run = match[0];
    const index = match.index ?? 0;
    pushKeep(text.slice(cursor, index));
    const runSegments = segmentZh(dict, run);
    const matched = runSegments.filter((segment) => segment.words.length);
    segments.push(...runSegments);
    if (matched.length) {
      matchedAny = true;
      const translated = matched
        .map((segment) => segment.words[0].word)
        .join(' ');
      parts.push({ text: run, translate: translated });
    } else {
      parts.push({ text: run });
    }
    cursor = index + run.length;
  }
  pushKeep(text.slice(cursor));
  if (!matchedAny) return null;

  const translatedText = renderSentenceParts(parts, (value) => value);
  if (!translatedText) return null;
  return {
    direction: 'zh-en',
    source: text,
    words: [],
    sentence: { text: translatedText, segments, parts },
  };
}

function translateZh(
  dict: ZhEnDictionary,
  raw: string,
  allowSentence: boolean,
): SelectionTranslation | null {
  if (isMixedZhText(raw)) {
    if (!allowSentence) return null;
    return translateMixedZh(dict, raw);
  }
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
  if (!text || text.length > MAX_TEXT_LENGTH) return null;
  return detectTranslationDirection(text) === 'zh-en'
    ? translateZh(dict, text, true)
    : translateEn(dict, text, true);
}

/**
 * 是否适合交给神经引擎做整句翻译（划词场景）：
 * 中文 / 中英混用只处理自然语言、非代码；英文只处理自然语言句子 / 单词。
 */
export function canEngineSelection(raw: string): boolean {
  const text = raw.trim().replace(/\s+/g, ' ');
  if (!text || text.length > MAX_SELECTION_LENGTH) return false;
  if (/[\u3400-\u9fff]/.test(text)) {
    return isMixedZhText(text) || ZH_PROSE.test(text);
  }
  return EN_PROSE.test(text);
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
    const allowSentence = isMixedZhText(text) || ZH_PROSE.test(text);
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
