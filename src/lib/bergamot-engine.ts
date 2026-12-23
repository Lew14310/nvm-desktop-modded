/**
 * Bergamot 本地神经翻译引擎（Firefox 内置翻译同款）：
 * - 模型量化包在「设置 → 翻译」导入为 zip，Rust 解压到数据目录；引擎 wasm/worker 随应用内置
 * - 首次需要整句翻译时才启动 Worker、读取模型，并缓存在当前窗口
 * - 单词 / 短语仍优先查离线词典；整句、中英混用（只译中文）走引擎，失败或未安装自动回退词典直译
 */
import { convertFileSrc } from '@tauri-apps/api/core';

import {
  canEngineSelection,
  detectTranslationDirection,
  isMixedZhText,
  MAX_TEXT_LENGTH,
  renderSentenceParts,
  translateSelection,
  translateText,
  type SelectionTranslation,
  type SentencePart,
  type TranslationSegment,
} from '@/lib/selection-translate';
import type { ZhEnDictionary } from '@/lib/zh-en-dict';
import {
  translationEngineStatus,
} from '@/services/cmds';

const ENGINE_CHANGED_EVENT = 'nvmd-translation-engine-changed';

type EngineDirection = 'enzh' | 'zhen';

type WorkerReply = {
  id: number;
  result?: unknown;
  error?: { message?: string; stack?: string };
};

const CJK_RUN = /[\u3400-\u9fff]+/g;
const LATIN_TOKEN = /[A-Za-z][A-Za-z0-9_'-]*/g;

function emptyStatus(): Nvmd.TranslationEngineStatus {
  return {
    installed: false,
    dir: '',
    bytes: 0,
    archiveBytes: 0,
    importedAt: 0,
    version: '',
    builtAt: '',
    directions: {},
  };
}

function isEngineRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    '__TAURI_INTERNALS__' in window &&
    document.documentElement.dataset.nvmdPreview !== 'true'
  );
}

// ---------------------------- 状态与变更通知 ----------------------------

let statusPromise: Promise<Nvmd.TranslationEngineStatus> | null = null;
let statusSeq = 0;
let statusListening = false;
const changeListeners = new Set<() => void>();

function ensureEngineListener(): void {
  if (statusListening || !isEngineRuntime()) return;
  statusListening = true;
  void import('@tauri-apps/api/event')
    .then(({ listen }) =>
      listen(ENGINE_CHANGED_EVENT, () => {
        refreshTranslationEngine();
      }),
    )
    .catch(() => {
      statusListening = false;
    });
}

/** 读取 Bergamot 模型状态（带缓存；force 强制向后端重查） */
export function getTranslationEngineStatus(
  force = false,
): Promise<Nvmd.TranslationEngineStatus> {
  if (!isEngineRuntime()) return Promise.resolve(emptyStatus());
  ensureEngineListener();
  if (!statusPromise || force) {
    const seq = ++statusSeq;
    statusPromise = translationEngineStatus()
      .then((status) =>
        status && typeof status.installed === 'boolean'
          ? status
          : emptyStatus(),
      )
      .catch((err: unknown) => {
        if (seq === statusSeq) statusPromise = null;
        throw err;
      });
  }
  return statusPromise;
}

/** 导入 / 移除模型后立即生效：停掉当前 Worker、清状态缓存并通知订阅者 */
export function refreshTranslationEngine(): void {
  resetWorker();
  statusPromise = null;
  statusSeq += 1;
  changeListeners.forEach((listener) => listener());
}

/** 订阅模型变化（导入 / 移除后触发；设置页自身已直接拿到返回值） */
export function subscribeTranslationEngineChange(
  listener: () => void,
): () => void {
  changeListeners.add(listener);
  ensureEngineListener();
  return () => {
    changeListeners.delete(listener);
  };
}

// ---------------------------- Worker 与模型加载 ----------------------------

const pending = new Map<
  number,
  { resolve: (value: unknown) => void; reject: (error: Error) => void }
>();
let worker: Worker | null = null;
let workerReady: Promise<void> | null = null;
let serial = 0;
let activeDir = '';
const modelPromises = new Map<EngineDirection, Promise<void>>();

function rejectAllPending(error: Error): void {
  pending.forEach(({ reject }) => reject(error));
  pending.clear();
}

function resetWorker(): void {
  const current = worker;
  worker = null;
  workerReady = null;
  activeDir = '';
  modelPromises.clear();
  if (current) current.terminate();
  if (pending.size) rejectAllPending(new Error('翻译引擎已重置'));
}

function postToWorker<T>(
  target: Worker,
  name: string,
  args: unknown[],
  transfer: Transferable[] = [],
): Promise<T> {
  const id = ++serial;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, {
      resolve: (value) => resolve(value as T),
      reject,
    });
    target.postMessage({ id, name, args }, transfer);
  });
}

function ensureWorkerStarted(): Promise<void> {
  if (worker && workerReady) return workerReady;
  const base = import.meta.env.BASE_URL || '/';
  const url = `${base.endsWith('/') ? base : `${base}/`}bergamot/worker/translator-worker.js`;
  const instance = new Worker(url);
  worker = instance;
  modelPromises.clear();
  instance.onmessage = (event: MessageEvent) => {
    const data = event.data as WorkerReply | null;
    if (!data || typeof data.id !== 'number') return;
    const item = pending.get(data.id);
    if (!item) return;
    pending.delete(data.id);
    if (data.error) {
      const error = new Error(data.error.message || 'Bergamot worker error');
      if (data.error.stack) error.stack = data.error.stack;
      item.reject(error);
      return;
    }
    item.resolve(data.result);
  };
  instance.onerror = (event: ErrorEvent) => {
    const error = new Error(event.message || 'Bergamot worker failed');
    rejectAllPending(error);
    if (worker === instance) {
      worker = null;
      workerReady = null;
      activeDir = '';
      modelPromises.clear();
    }
    instance.terminate();
  };
  const ready = postToWorker<void>(instance, 'initialize', [
    { cacheSize: 0 },
  ]);
  workerReady = ready.catch((err: unknown) => {
    if (worker === instance) resetWorker();
    throw err;
  });
  return workerReady;
}

async function fetchModelFile(path: string): Promise<ArrayBuffer> {
  const response = await fetch(convertFileSrc(path), { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`模型文件读取失败（${response.status}）`);
  }
  return response.arrayBuffer();
}

function vocabPathsOf(
  files: Nvmd.TranslationEngineFileMap,
  direction: EngineDirection,
): string[] {
  if (direction === 'enzh') {
    return [files.srcvocab, files.trgvocab].filter((item): item is string =>
      Boolean(item),
    );
  }
  return files.vocab ? [files.vocab] : [];
}

function ensureModel(
  direction: EngineDirection,
  status: Nvmd.TranslationEngineStatus,
): Promise<void> {
  if (activeDir !== status.dir) {
    resetWorker();
    activeDir = status.dir;
  }
  const existing = modelPromises.get(direction);
  if (existing) return existing;
  const files = status.directions[direction];
  const promise = (async () => {
    if (!files) throw new Error(`未找到 ${direction} 翻译模型`);
    const vocabs = vocabPathsOf(files, direction);
    if (
      (direction === 'enzh' && vocabs.length < 2) ||
      (direction === 'zhen' && vocabs.length < 1)
    ) {
      throw new Error(`${direction} 模型词表不完整`);
    }
    await ensureWorkerStarted();
    const target = worker;
    if (!target) throw new Error('翻译引擎未启动');
    const [model, shortlist, ...vocabBuffers] = await Promise.all([
      fetchModelFile(files.model),
      fetchModelFile(files.lex),
      ...vocabs.map((path) => fetchModelFile(path)),
    ]);
    const pair =
      direction === 'enzh'
        ? { from: 'en', to: 'zh' }
        : { from: 'zh', to: 'en' };
    await postToWorker(
      target,
      'loadTranslationModel',
      [pair, { model, shortlist, vocabs: vocabBuffers }],
      [model, shortlist, ...vocabBuffers],
    );
  })();
  modelPromises.set(direction, promise);
  promise.catch(() => {
    if (modelPromises.get(direction) === promise) {
      modelPromises.delete(direction);
    }
  });
  return promise;
}

/** 调 Bergamot 引擎批量翻译（自动装载所需方向模型） */
async function engineTranslate(
  direction: EngineDirection,
  texts: string[],
): Promise<string[]> {
  if (!texts.length) return [];
  const status = await getTranslationEngineStatus();
  if (!status.installed || !status.directions[direction]) {
    throw new Error('翻译引擎未安装');
  }
  await ensureModel(direction, status);
  const target = worker;
  if (!target) throw new Error('翻译引擎未启动');
  const pair =
    direction === 'enzh'
      ? { from: 'en', to: 'zh' }
      : { from: 'zh', to: 'en' };
  const results = await postToWorker<
    Array<{ target?: { text?: string } } | null>
  >(target, 'translate', [
    {
      models: [pair],
      texts: texts.map((text) => ({
        text,
        html: false,
        qualityScores: false,
      })),
    },
  ]);
  return results.map((item) => String(item?.target?.text ?? '').trim());
}

async function engineInstalled(): Promise<boolean> {
  try {
    const status = await getTranslationEngineStatus();
    return Boolean(status.installed);
  } catch {
    return false;
  }
}

// ---------------------------- 路由：词典优先，整句交给引擎 ----------------------------

async function translatePureText(
  direction: 'zh-en' | 'en-zh',
  text: string,
): Promise<SelectionTranslation | null> {
  const key: EngineDirection = direction === 'zh-en' ? 'zhen' : 'enzh';
  const [translated] = await engineTranslate(key, [text]);
  if (!translated) return null;
  return {
    direction,
    source: text,
    words: [],
    sentence: { text: translated, segments: [], engine: true },
  };
}

/**
 * 中英混用：只把连续中文片段交给引擎，英文 / 数字 / 符号原样保留，
 * 拼接方式与词典直译一致（替换时也只替换中文片段）。
 */
async function translateMixedViaEngine(
  text: string,
): Promise<SelectionTranslation | null> {
  const runs = Array.from(text.matchAll(CJK_RUN), (match) => match[0]);
  if (!runs.length) return null;
  const translatedRuns = await engineTranslate('zhen', runs);
  if (
    translatedRuns.length !== runs.length ||
    translatedRuns.some((item) => !item)
  ) {
    return null;
  }
  const parts: SentencePart[] = [];
  const segments: TranslationSegment[] = [];
  const pushKeep = (chunk: string) => {
    if (!chunk) return;
    parts.push({ text: chunk });
    for (const token of chunk.match(LATIN_TOKEN) ?? []) {
      segments.push({ source: token, words: [], preserved: true });
    }
  };
  let cursor = 0;
  let runIndex = 0;
  for (const match of text.matchAll(CJK_RUN)) {
    const run = match[0];
    const index = match.index ?? 0;
    pushKeep(text.slice(cursor, index));
    const translated = translatedRuns[runIndex] ?? '';
    runIndex += 1;
    if (!translated) return null;
    parts.push({ text: run, translate: translated });
    segments.push({ source: run, words: [], translated });
    cursor = index + run.length;
  }
  pushKeep(text.slice(cursor));
  const sentenceText = renderSentenceParts(parts, (value) => value);
  if (!sentenceText) return null;
  return {
    direction: 'zh-en',
    source: text,
    words: [],
    sentence: { text: sentenceText, segments, parts, engine: true },
  };
}

async function translateEngineOnly(
  text: string,
  mode: 'selection' | 'text',
): Promise<SelectionTranslation | null> {
  const direction = detectTranslationDirection(text);
  if (direction === 'zh-en') {
    if (isMixedZhText(text)) return translateMixedViaEngine(text);
    return translatePureText('zh-en', text);
  }
  if (mode === 'selection' && !/[A-Za-z]/.test(text)) return null;
  return translatePureText('en-zh', text);
}

/**
 * 划词翻译（系统小窗 / 应用内弹窗）：
 * 词典命中的单词 / 短语直接返回；整句走 Bergamot 引擎，失败或未安装退回词典直译。
 */
export async function translateSelectionWithEngine(
  dict: ZhEnDictionary,
  raw: string,
): Promise<SelectionTranslation | null> {
  const quick = translateSelection(dict, raw);
  if (quick?.words.length) return quick;
  if (!canEngineSelection(raw)) return quick;
  if (!(await engineInstalled())) return quick;
  const text = raw.trim().replace(/\s+/g, ' ');
  try {
    return (await translateEngineOnly(text, 'selection')) ?? quick;
  } catch {
    return quick;
  }
}

/**
 * 书签页 / 输入框翻译：自动识别方向，整句交给引擎，未安装或失败回退词典直译。
 */
export async function translateTextWithEngine(
  dict: ZhEnDictionary,
  raw: string,
): Promise<SelectionTranslation | null> {
  const quick = translateText(dict, raw);
  if (quick?.words.length) return quick;
  const text = raw.trim().replace(/\s+/g, ' ');
  if (!text || text.length > MAX_TEXT_LENGTH) return quick;
  if (!(await engineInstalled())) return quick;
  try {
    return (await translateEngineOnly(text, 'text')) ?? quick;
  } catch {
    return quick;
  }
}
