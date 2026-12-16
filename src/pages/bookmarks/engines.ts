/**
 * 顶部搜索用的引擎列表。它属于本机偏好，不必进 Rust 那套配置文件，
 * 直接放 localStorage，换设备不影响收藏夹本身。
 */
export interface SearchEngine {
  id: string;
  name: string;
  /** `%s` 会被关键词替换；没有占位符时自动补 `?q=` */
  url: string;
  /** 可选图标地址，留空用纯色 + 名称首字 */
  icon: string;
  color: string;
}

const LIST_KEY = 'nvmd.bookmarks.engines';
const ACTIVE_KEY = 'nvmd.bookmarks.engine';

export const DEFAULT_ENGINES: SearchEngine[] = [
  {
    id: 'baidu',
    name: '百度',
    url: 'https://www.baidu.com/s?wd=%s',
    icon: '',
    color: '#2563eb',
  },
  {
    id: 'google',
    name: 'Google',
    url: 'https://www.google.com/search?q=%s',
    icon: '',
    color: '#ea4335',
  },
  {
    id: 'bing',
    name: 'Bing',
    url: 'https://www.bing.com/search?q=%s',
    icon: '',
    color: '#0ea5e9',
  },
  {
    id: 'search',
    name: '搜索',
    url: 'https://www.sogou.com/web?query=%s',
    icon: '',
    color: '#f97316',
  },
];

export function loadEngines(): SearchEngine[] {
  try {
    const raw = localStorage.getItem(LIST_KEY);
    if (!raw) return DEFAULT_ENGINES;
    const parsed = JSON.parse(raw) as SearchEngine[];
    if (!Array.isArray(parsed) || !parsed.length) return DEFAULT_ENGINES;
    return parsed.filter((item) => item?.id && item?.url);
  } catch {
    return DEFAULT_ENGINES;
  }
}

export function saveEngines(list: SearchEngine[]) {
  localStorage.setItem(LIST_KEY, JSON.stringify(list));
}

export function loadEngineId(fallback: string) {
  // 旧版默认是内置的「搜索」(搜狗)；升级后默认统一走百度，用户手动选过的引擎照旧
  const stored = localStorage.getItem(ACTIVE_KEY);
  if (stored && stored !== 'search') return stored;
  return fallback;
}

export function saveEngineId(id: string) {
  localStorage.setItem(ACTIVE_KEY, id);
}

/** 关键词为空时返回引擎主页，避免拼出 `?q=` 的空搜索 */
export function searchUrl(engine: SearchEngine, keyword: string) {
  const word = keyword.trim();
  if (!word) return engine.url.replace(/%s.*$/, '');
  const encoded = encodeURIComponent(word);
  if (engine.url.includes('%s')) return engine.url.replace(/%s/g, encoded);
  return `${engine.url}${engine.url.includes('?') ? '&' : '?'}q=${encoded}`;
}

export function looksLikeUrl(text: string) {
  const value = text.trim();
  return (
    /^https?:\/\//i.test(value) || /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(value)
  );
}

export function withScheme(text: string) {
  const value = text.trim();
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}
