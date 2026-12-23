/**
 * 离线中英词典（内置小词库 + 可选外部完整大词库）。
 *
 * - 内置词库：public/zh-en-dict.json（由 scripts/build-zh-en-dict.mjs 从 ECDICT 裁剪生成）
 * - 完整词库：用户在「设置 → 翻译」导入外部压缩包后解压到数据目录，由 Rust 命令
 *   `translation_pack_status` 返回路径，经 Tauri 资源协议读取
 *
 * ECDICT 采用 MIT 协议；词库只读不联网。首次使用时懒加载一次并常驻内存。
 */
import { convertFileSrc, invoke } from '@tauri-apps/api/core';

export type ZhEnWord = {
  word: string;
  phonetic: string;
  /** 英文词对应的中文释义，多行用 \n 分隔 */
  translation: string;
};

export type ZhEnSource = 'bundled' | 'pack';

export type ZhEnDictionary = {
  lookup: (term: string) => ZhEnWord[];
  /** 按英文单词（不区分大小写）查词条，取义用它自带的中文释义 */
  lookupEn: (word: string) => ZhEnWord[];
  /** 是否存在这个中文词条（整句断词用） */
  hasTerm: (term: string) => boolean;
  suggest: (term: string, limit?: number) => string[];
  size: { words: number; terms: number };
  /** 当前加载的是内置小词库还是导入的完整词库 */
  source: ZhEnSource;
};

type RawZhEn = {
  v?: unknown;
  w?: unknown;
  z?: unknown;
};

type PackStatus = {
  installed?: boolean;
  path?: string;
};

const DICT_URL = '/zh-en-dict.json';
const PACK_CHANGED_EVENT = 'nvmd-translation-pack-changed';

/** 收藏夹翻译卡片里的示例：中英各放几个，体现自动识别方向 */
export const ZH_EN_EXAMPLES = ['缓存', '路由', '省份', 'hello', 'hello world'];

/** 去掉空白与常见标点 / 引号，避免粘贴带空格、句号、引号的词查不到 */
export function normalizeZhEnQuery(value: string): string {
  return value
    .replace(/[\s，。！？、；：,.!?;:""''‘’“”《》〈〉（）()]+/g, '')
    .trim();
}

/** 解析词典数据并构建索引（单独导出便于纯函数自检） */
export function buildZhEnDictionary(
  raw: unknown,
  source: ZhEnSource = 'bundled',
): ZhEnDictionary {
  if (!raw || typeof raw !== 'object') {
    throw new Error('invalid zh-en dictionary');
  }
  const data = raw as RawZhEn;
  if (!Array.isArray(data.w) || !data.z || typeof data.z !== 'object') {
    throw new Error('invalid zh-en dictionary shape');
  }
  const rawWords = data.w as unknown[];

  // 不预先给全部词条建对象（完整词库 76 万条），查到时再生成为轻量对象
  const readWord = (index: number): ZhEnWord | null => {
    const item = rawWords[index];
    if (!Array.isArray(item) || typeof item[0] !== 'string' || !item[0]) {
      return null;
    }
    return {
      word: item[0],
      phonetic: typeof item[1] === 'string' ? item[1] : '',
      translation: typeof item[2] === 'string' ? item[2] : '',
    };
  };
  const hasWord = (index: number): boolean => {
    const item = rawWords[index];
    return (
      Array.isArray(item) && typeof item[0] === 'string' && item[0].length > 0
    );
  };

  const index = new Map<string, number[]>();
  for (const [term, ids] of Object.entries(data.z as Record<string, unknown>)) {
    if (!Array.isArray(ids)) continue;
    const valid = ids.filter(
      (id): id is number =>
        typeof id === 'number' &&
        Number.isInteger(id) &&
        id >= 0 &&
        id < rawWords.length &&
        hasWord(id),
    );
    if (valid.length) index.set(term, valid);
  }

  const lookup = (term: string): ZhEnWord[] => {
    const key = normalizeZhEnQuery(term);
    if (!key) return [];
    const ids = index.get(key);
    if (!ids) return [];
    const result: ZhEnWord[] = [];
    for (const id of ids) {
      const word = readWord(id);
      if (word) result.push(word);
    }
    return result;
  };

  const enIndex = new Map<string, number>();
  for (let i = 0; i < rawWords.length; i += 1) {
    const item = rawWords[i];
    if (!Array.isArray(item) || typeof item[0] !== 'string' || !item[0]) {
      continue;
    }
    const key = item[0].toLowerCase();
    if (!enIndex.has(key)) enIndex.set(key, i);
  }

  const lookupEn = (word: string): ZhEnWord[] => {
    const key = word.trim().toLowerCase();
    if (!key) return [];
    const hit = enIndex.get(key);
    if (hit === undefined) return [];
    const entry = readWord(hit);
    return entry ? [entry] : [];
  };

  const hasTerm = (term: string): boolean => {
    const key = normalizeZhEnQuery(term);
    return Boolean(key) && index.has(key);
  };

  const suggest = (term: string, limit = 6): string[] => {
    const key = normalizeZhEnQuery(term);
    if (!key) return [];
    const contains: string[] = [];
    const segments: string[] = [];
    for (const candidate of index.keys()) {
      if (candidate.includes(key)) {
        contains.push(candidate);
        // 完整词库有 50 万+ 词条：命中的候选够多就停，避免每次按键遍历/排序太久
        if (contains.length >= 800) break;
      } else if (key.includes(candidate) && candidate.length >= 2) {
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
    hasTerm,
    suggest,
    size: { words: rawWords.length, terms: index.size },
    source,
  };
}

let cached: ZhEnDictionary | null = null;
let pending: Promise<ZhEnDictionary> | null = null;
let generation = 0;

/** 已导入完整词库就走数据目录里的解压文件，否则用安装包内置小词库 */
async function resolveDictionaryFile(): Promise<{
  url: string;
  source: ZhEnSource;
}> {
  try {
    const status = await invoke<PackStatus>('translation_pack_status');
    if (status?.installed && status.path) {
      return { url: convertFileSrc(status.path), source: 'pack' };
    }
  } catch {
    // 浏览器纯静态预览 / 旧版后端：退回内置词库
  }
  return { url: DICT_URL, source: 'bundled' };
}

/** 首次调用时拉取词库并建索引；失败会清空缓存，下次可重试 */
export function loadZhEnDictionary(): Promise<ZhEnDictionary> {
  if (cached) return Promise.resolve(cached);
  if (!pending) {
    const currentGeneration = generation;
    pending = (async () => {
      const { url, source } = await resolveDictionaryFile();
      const response = await fetch(url, {
        cache: source === 'pack' ? 'no-store' : 'force-cache',
      });
      if (!response.ok) {
        throw new Error(`dictionary request failed: ${response.status}`);
      }
      const raw = (await response.json()) as unknown;
      const dict = buildZhEnDictionary(raw, source);
      if (currentGeneration === generation) cached = dict;
      return dict;
    })().finally(() => {
      if (currentGeneration === generation) pending = null;
    });
  }
  return pending;
}

const changeListeners = new Set<() => void>();
let packListening = false;

/** 监听后端「词库已更换」事件，清掉内存缓存并通知订阅组件 */
function ensurePackListener() {
  if (packListening || typeof window === 'undefined') return;
  if (
    !('__TAURI_INTERNALS__' in window) ||
    document.documentElement.dataset.nvmdPreview === 'true'
  ) {
    return;
  }
  packListening = true;
  void import('@tauri-apps/api/event')
    .then(({ listen }) =>
      listen(PACK_CHANGED_EVENT, () => {
        resetZhEnDictionaryCache();
        changeListeners.forEach((listener) => listener());
      }),
    )
    .catch(() => {
      packListening = false;
    });
}

/** 订阅词库变化（导入 / 移除完整词库后重新加载） */
export function subscribeZhEnDictionaryChange(
  listener: () => void,
): () => void {
  changeListeners.add(listener);
  ensurePackListener();
  return () => {
    changeListeners.delete(listener);
  };
}

/** 重置模块缓存（供导入 / 移除词库与自检脚本使用） */
export function resetZhEnDictionaryCache(): void {
  generation += 1;
  cached = null;
  pending = null;
}

/** 当前窗口导入 / 移除词库后立即生效（其它窗口靠后端事件通知） */
export function refreshZhEnDictionary(): void {
  resetZhEnDictionaryCache();
  changeListeners.forEach((listener) => listener());
}
