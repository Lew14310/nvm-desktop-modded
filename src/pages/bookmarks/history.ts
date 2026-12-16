/** 搜索历史：只记最近搜过的关键词，存本地，不上传 */
import { HISTORY_CHANGE_EVENT, HISTORY_KEY } from '@/lib/appearance-prefs';

export { HISTORY_CHANGE_EVENT, HISTORY_KEY };
export const HISTORY_LIMIT = 12;

export const loadHistory = (): string[] => {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list
      .filter(
        (item): item is string =>
          typeof item === 'string' && item.trim().length > 0,
      )
      .slice(0, HISTORY_LIMIT);
  } catch {
    return [];
  }
};

export const saveHistory = (list: string[]) => {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  } catch {
    // 本地存储不可用时只在本次会话里保留
  }
};

export const rememberHistory = (list: string[], keyword: string) =>
  [keyword, ...list.filter((item) => item !== keyword)].slice(0, HISTORY_LIMIT);
