/**
 * 代码注释头基础信息（用户名 / 邮箱 / 附加信息）：划词小窗点「生成注释」时
 * 拼进提示词写入注释头，在「设置 → 代码注释」里填写。
 * 键加入 appearance-prefs 同步通道，浏览器预览与桌面端实时一致。
 */
export const COMMENT_PREFS_KEY = 'nvmd-comment-prefs-v1';
export const COMMENT_PREFS_CHANGE_EVENT = 'nvmd-comment-prefs-change';

export type CommentPrefs = {
  author: string;
  email: string;
  extra: string;
};

export const EMPTY_COMMENT_PREFS: CommentPrefs = {
  author: '',
  email: '',
  extra: '',
};

export const MAX_COMMENT_FIELD_CHARS = 200;

const clean = (value: unknown) =>
  typeof value === 'string' ? value.slice(0, MAX_COMMENT_FIELD_CHARS) : '';

/** 宽松解析：脏数据回退为空，不让一条坏记录卡住设置页或划词小窗 */
export function parseCommentPrefs(raw: string | null): CommentPrefs {
  if (!raw) return EMPTY_COMMENT_PREFS;
  try {
    const data = JSON.parse(raw) as Record<string, unknown>;
    return {
      author: clean(data.author),
      email: clean(data.email),
      extra: clean(data.extra),
    };
  } catch {
    return EMPTY_COMMENT_PREFS;
  }
}

export function loadCommentPrefs(): CommentPrefs {
  return parseCommentPrefs(localStorage.getItem(COMMENT_PREFS_KEY));
}

/** 写入设置；内容未变化时跳过，避免同步回环与多余推送 */
export function saveCommentPrefs(prefs: CommentPrefs) {
  const next: CommentPrefs = {
    author: clean(prefs.author),
    email: clean(prefs.email),
    extra: clean(prefs.extra),
  };
  const serialized = JSON.stringify(next);
  if (localStorage.getItem(COMMENT_PREFS_KEY) === serialized) return;
  localStorage.setItem(COMMENT_PREFS_KEY, serialized);
}
