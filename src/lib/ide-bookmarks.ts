/**
 * 编辑器行书签：按文件绝对路径 + 行号保存，持久化到 localStorage。
 * 纯列表操作单独导出，便于单测；外部通过 getIdeBookmarks / subscribeIdeBookmarks 订阅。
 */
export type IdeBookmark = {
  path: string;
  line: number;
  /** 添加时的行内容摘要，方便书签列表辨认 */
  label: string;
};

const STORAGE_KEY = 'nvmd.ide.bookmarks.v1';
const MAX_LABEL = 80;

type Listener = () => void;
const listeners = new Set<Listener>();
let cache: IdeBookmark[] = loadBookmarks();

function normalize(raw: unknown): IdeBookmark[] {
  if (!Array.isArray(raw)) return [];
  const result: IdeBookmark[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const path = typeof record.path === 'string' ? record.path : '';
    const line = typeof record.line === 'number' ? Math.round(record.line) : 0;
    if (!path || line < 1) continue;
    const key = `${path}:${line}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      path,
      line,
      label: typeof record.label === 'string' ? record.label : '',
    });
  }
  return sortBookmarks(result);
}

function loadBookmarks(): IdeBookmark[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return normalize(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

function persist(next: IdeBookmark[]) {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // 隐私模式 / 配额不足时忽略，内存里仍可用
  }
}

export function sortBookmarks(list: IdeBookmark[]): IdeBookmark[] {
  return [...list].sort(
    (a, b) => a.path.localeCompare(b.path) || a.line - b.line,
  );
}

/** 纯函数：切换一条书签，返回新列表与是否新增 */
export function toggleBookmarkInList(
  list: IdeBookmark[],
  bookmark: IdeBookmark,
): { next: IdeBookmark[]; added: boolean; removed: IdeBookmark | null } {
  const index = list.findIndex(
    (item) => item.path === bookmark.path && item.line === bookmark.line,
  );
  if (index >= 0) {
    const removed = list[index]!;
    return {
      next: list.filter((_, i) => i !== index),
      added: false,
      removed,
    };
  }
  return {
    next: sortBookmarks([...list, bookmark]),
    added: true,
    removed: null,
  };
}

export function cleanBookmarkLabel(text: string): string {
  const trimmed = text.trim().replace(/\s+/g, ' ');
  return trimmed.length > MAX_LABEL
    ? `${trimmed.slice(0, MAX_LABEL - 1)}…`
    : trimmed;
}

function commit(next: IdeBookmark[]) {
  cache = sortBookmarks(next);
  persist(cache);
  for (const listener of listeners) listener();
}

export function getIdeBookmarks(): IdeBookmark[] {
  return cache;
}

export function subscribeIdeBookmarks(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function toggleIdeBookmark(
  path: string,
  line: number,
  rawLabel = '',
): boolean {
  const bookmark: IdeBookmark = {
    path,
    line,
    label: cleanBookmarkLabel(rawLabel),
  };
  const result = toggleBookmarkInList(cache, bookmark);
  commit(result.next);
  return result.added;
}

export function removeIdeBookmark(path: string, line: number) {
  if (!cache.some((item) => item.path === path && item.line === line)) return;
  commit(cache.filter((item) => !(item.path === path && item.line === line)));
}

export function clearIdeBookmarks() {
  if (!cache.length) return;
  commit([]);
}
