/**
 * 工作区会话与最近文件：每个项目根目录单独记录
 * - 打开中的标签页、当前激活文件、展开的目录（刷新 / 重启后恢复）
 * - 最近打开过的文件（命令面板空查询时优先展示）
 */
export type IdeSession = {
  tabs: string[];
  active: string | null;
  expanded: string[];
};

export const IDE_SESSION_KEY = 'nvmd.ide.sessions.v1';
export const IDE_RECENT_KEY = 'nvmd.ide.recent-files.v1';
const MAX_TABS = 30;
const MAX_RECENT = 20;
const MAX_ROOT_ENTRIES = 40;

function readMap(key: string): Record<string, unknown> {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      return {};
    return parsed as Record<string, unknown>;
  } catch {
    return {};
  }
}

function writeMap(key: string, map: Record<string, unknown>) {
  try {
    const keys = Object.keys(map);
    // 只保留最近写入的一批项目，避免无限增长
    for (const stale of keys.slice(
      0,
      Math.max(0, keys.length - MAX_ROOT_ENTRIES),
    )) {
      if (stale !== keys[keys.length - 1]) delete map[stale];
    }
    window.localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // 隐私模式写不进去时忽略
  }
}

function uniqueStrings(value: unknown, max: number): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'string' || !item || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
    if (out.length >= max) break;
  }
  return out;
}

export function normalizeSession(raw: unknown): IdeSession {
  const source =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const tabs = uniqueStrings(source.tabs, MAX_TABS);
  const active =
    typeof source.active === 'string' && tabs.includes(source.active)
      ? source.active
      : (tabs[0] ?? null);
  return {
    tabs,
    active,
    expanded: uniqueStrings(source.expanded, 120),
  };
}

export function readSession(root: string): IdeSession | null {
  const map = readMap(IDE_SESSION_KEY);
  if (!(root in map)) return null;
  const session = normalizeSession(map[root]);
  return session.tabs.length ? session : null;
}

export function writeSession(root: string, session: IdeSession) {
  const map = readMap(IDE_SESSION_KEY);
  map[root] = {
    tabs: uniqueStrings(session.tabs, MAX_TABS),
    active: session.active,
    expanded: uniqueStrings(session.expanded, 120),
  };
  // 重新插入使其排到最后（保留策略按 Object.keys 顺序）
  const value = map[root];
  delete map[root];
  map[root] = value;
  writeMap(IDE_SESSION_KEY, map);
}

export function clearSession(root: string) {
  const map = readMap(IDE_SESSION_KEY);
  if (!(root in map)) return;
  delete map[root];
  writeMap(IDE_SESSION_KEY, map);
}

export function readRecentFiles(root: string): string[] {
  const map = readMap(IDE_RECENT_KEY);
  return uniqueStrings(map[root], MAX_RECENT);
}

export function pushRecentFile(root: string, path: string) {
  if (!path) return;
  const map = readMap(IDE_RECENT_KEY);
  const next = [
    path,
    ...readRecentFiles(root).filter((item) => item !== path),
  ].slice(0, MAX_RECENT);
  delete map[root];
  map[root] = next;
  writeMap(IDE_RECENT_KEY, map);
}

export function clearRecentFiles(root: string) {
  const map = readMap(IDE_RECENT_KEY);
  if (!(root in map)) return;
  delete map[root];
  writeMap(IDE_RECENT_KEY, map);
}
