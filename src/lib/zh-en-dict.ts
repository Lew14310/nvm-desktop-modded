/**
 * 离线「中 → 英」单词词典。
 *
 * 数据来自 public/zh-en-dict.json（由 scripts/build-zh-en-dict.mjs 从 ECDICT 裁剪生成，
 * ECDICT 采用 MIT 协议），首次使用时懒加载一次并常驻内存；查找走预生成的反向索引，
 * 不联网、不依赖分词库。
 */
export type ZhEnWord = {
  word: string;
  phonetic: string;
  /** 英文词对应的中文释义，多行用 \n 分隔 */
  translation: string;
};

export type ZhEnDictionary = {
  lookup: (term: string) => ZhEnWord[];
  /** 按英文单词（不区分大小写）查词条，取义用它自带的中文释义 */
  lookupEn: (word: string) => ZhEnWord[];
  suggest: (term: string, limit?: number) => string[];
  size: { words: number; terms: number };
};

type RawZhEn = {
  v?: unknown;
  w?: unknown;
  z?: unknown;
};

const DICT_URL = '/zh-en-dict.json';

/** 首页示例词：都是常见开发用词，点一下就出结果 */
export const ZH_EN_EXAMPLES = ['缓存', '路由', '校验', '省份', '弹窗'];

/** 去掉空白与常见标点，避免粘贴带空格/句号的词查不到 */
export function normalizeZhEnQuery(value: string): string {
  return value.replace(/[\s，。！？、；：,.!?;:]+/g, '').trim();
}

/** 解析词典数据并构建索引（单独导出便于纯函数自检） */
export function buildZhEnDictionary(raw: unknown): ZhEnDictionary {
  if (!raw || typeof raw !== 'object') {
    throw new Error('invalid zh-en dictionary');
  }
  const data = raw as RawZhEn;
  if (!Array.isArray(data.w) || !data.z || typeof data.z !== 'object') {
    throw new Error('invalid zh-en dictionary shape');
  }
  const words: ZhEnWord[] = data.w.map((item) => {
    if (!Array.isArray(item))
      return { word: '', phonetic: '', translation: '' };
    return {
      word: typeof item[0] === 'string' ? item[0] : '',
      phonetic: typeof item[1] === 'string' ? item[1] : '',
      translation: typeof item[2] === 'string' ? item[2] : '',
    };
  });
  const index = new Map<string, number[]>();
  for (const [term, ids] of Object.entries(data.z as Record<string, unknown>)) {
    if (!Array.isArray(ids)) continue;
    const valid = ids.filter(
      (id): id is number =>
        typeof id === 'number' &&
        Number.isInteger(id) &&
        id >= 0 &&
        id < words.length &&
        Boolean(words[id]?.word),
    );
    if (valid.length) index.set(term, valid);
  }

  const lookup = (term: string): ZhEnWord[] => {
    const key = normalizeZhEnQuery(term);
    if (!key) return [];
    const ids = index.get(key);
    if (!ids) return [];
    return ids.map((id) => words[id]);
  };

  const enIndex = new Map<string, ZhEnWord>();
  for (const word of words) {
    if (!word.word) continue;
    const key = word.word.toLowerCase();
    if (!enIndex.has(key)) enIndex.set(key, word);
  }

  const lookupEn = (word: string): ZhEnWord[] => {
    const key = word.trim().toLowerCase();
    if (!key) return [];
    const hit = enIndex.get(key);
    return hit ? [hit] : [];
  };

  const suggest = (term: string, limit = 6): string[] => {
    const key = normalizeZhEnQuery(term);
    if (!key) return [];
    const contains: string[] = [];
    const segments: string[] = [];
    for (const candidate of index.keys()) {
      if (candidate.includes(key)) contains.push(candidate);
      else if (key.includes(candidate) && candidate.length >= 2) {
        segments.push(candidate);
      }
    }
    const score = (candidate: string) =>
      (candidate.startsWith(key) ? 0 : 100) + candidate.length;
    contains.sort(
      (a, b) => score(a) - score(b) || a.localeCompare(b, 'zh-Hans-CN'),
    );
    segments.sort(
      (a, b) => b.length - a.length || a.localeCompare(b, 'zh-Hans-CN'),
    );
    return [...new Set([...contains, ...segments])].slice(0, limit);
  };

  return {
    lookup,
    lookupEn,
    suggest,
    size: { words: words.length, terms: index.size },
  };
}

let cached: ZhEnDictionary | null = null;
let pending: Promise<ZhEnDictionary> | null = null;

/** 首次调用时拉取静态词典；失败会清空缓存，下次可重试 */
export function loadZhEnDictionary(): Promise<ZhEnDictionary> {
  if (cached) return Promise.resolve(cached);
  if (!pending) {
    pending = fetch(DICT_URL, { cache: 'force-cache' })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`dictionary request failed: ${response.status}`);
        }
        return response.json() as Promise<unknown>;
      })
      .then((raw) => {
        const dict = buildZhEnDictionary(raw);
        cached = dict;
        return dict;
      })
      .finally(() => {
        pending = null;
      });
  }
  return pending;
}

/** 仅供自检脚本重置模块缓存 */
export function resetZhEnDictionaryCache(): void {
  cached = null;
  pending = null;
}
