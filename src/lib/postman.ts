export const HTTP_METHODS = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
] as const;

export type HttpMethod = (typeof HTTP_METHODS)[number];

/** 这些方法才带请求体，其余方法把 Body 面板收起 */
export const BODY_METHODS: HttpMethod[] = ['POST', 'PUT', 'PATCH', 'DELETE'];

export function methodHasBody(method: HttpMethod): boolean {
  return BODY_METHODS.includes(method);
}

export interface KeyValueRow {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
}

/** 行 id 只需要在本次会话内唯一，用自增序号够了，不用 crypto */
let rowSeq = 0;

export function createRow(key = '', value = '', enabled = true): KeyValueRow {
  rowSeq += 1;
  return { id: `row-${rowSeq}`, key, value, enabled };
}

/** 空白行：表格里永远留一行空位，直接敲就行，不用先点「添加」 */
export function blankRow(rows: KeyValueRow[]): KeyValueRow[] {
  const last = rows.at(-1);
  if (last && !last.key && !last.value) return rows;
  return [...rows, createRow()];
}

export function isRowEmpty(row: KeyValueRow): boolean {
  return !row.key.trim() && !row.value.trim();
}

/** 只留真正会发出去的键值对（空 key 一律丢掉） */
export function activePairs(rows: KeyValueRow[]): [string, string][] {
  return rows
    .filter((row) => row.enabled && row.key.trim())
    .map((row) => [row.key.trim(), row.value]);
}

const safeDecode = (value: string): string => {
  try {
    return decodeURIComponent(value.replaceAll('+', ' '));
  } catch {
    return value;
  }
};

export interface UrlParts {
  /** 问号之前的部分，可能不含协议 */
  base: string;
  params: [string, string][];
  hash: string;
}

/** 拆 `path?query#hash`；缺协议也照拆，协议留到发送时再补 */
export function splitUrl(raw: string): UrlParts {
  const text = raw.trim();
  const hashAt = text.indexOf('#');
  const hash = hashAt >= 0 ? text.slice(hashAt) : '';
  const withoutHash = hashAt >= 0 ? text.slice(0, hashAt) : text;

  const queryAt = withoutHash.indexOf('?');
  const base = queryAt >= 0 ? withoutHash.slice(0, queryAt) : withoutHash;
  const query = queryAt >= 0 ? withoutHash.slice(queryAt + 1) : '';

  const params: [string, string][] = [];
  for (const piece of query.split('&')) {
    if (!piece) continue;
    const eqAt = piece.indexOf('=');
    const key = eqAt >= 0 ? piece.slice(0, eqAt) : piece;
    const value = eqAt >= 0 ? piece.slice(eqAt + 1) : '';
    params.push([safeDecode(key), safeDecode(value)]);
  }

  return { base, params, hash };
}

/** 把表格里的参数写回 URL，顺带把参数值编码好 */
export function buildUrl(base: string, rows: KeyValueRow[], hash = ''): string {
  const pairs = rows
    .filter((row) => row.enabled && row.key.trim())
    .map(
      (row) =>
        `${encodeURIComponent(row.key.trim())}=${encodeURIComponent(row.value)}`,
    );
  const trimmed = base.trim();
  if (!pairs.length) return `${trimmed}${hash}`;
  const glue = trimmed.includes('?') ? '&' : '?';
  return `${trimmed}${glue}${pairs.join('&')}${hash}`;
}

/** 表格 → JSON 对象文本（同名 key 保留最后一个，够用了） */
export function paramsToJson(rows: KeyValueRow[]): string {
  const object: Record<string, string> = {};
  for (const row of rows) {
    if (!row.key.trim()) continue;
    object[row.key.trim()] = row.value;
  }
  return JSON.stringify(object, null, 2);
}

export interface JsonRowsResult {
  rows: KeyValueRow[];
  error: string | null;
}

/** JSON 对象文本 → 表格行；只认「一层对象」，值和 key 都按字符串处理 */
export function paramsFromJson(text: string): JsonRowsResult {
  const trimmed = text.trim();
  if (!trimmed) return { rows: [], error: null };

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { rows: [], error: 'Post-Err-Json' };
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { rows: [], error: 'Post-Err-JsonObject' };
  }

  const rows = Object.entries(parsed as Record<string, unknown>).map(
    ([key, value]) =>
      createRow(key, typeof value === 'string' ? value : JSON.stringify(value)),
  );
  return { rows: blankRow(rows), error: null };
}

/** 能美化就美化，不能就原样返回 —— 别因为不是 JSON 就把用户的内容弄丢 */
export function prettyJson(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return text;
  try {
    return JSON.stringify(JSON.parse(trimmed), null, 2);
  } catch {
    return text;
  }
}

export function isJsonText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || !/^[[{]/.test(trimmed)) return false;
  try {
    JSON.parse(trimmed);
    return true;
  } catch {
    return false;
  }
}

export type HeaderSort = 'none' | 'asc' | 'desc';

export const HEADER_SORTS: { id: HeaderSort; label: string }[] = [
  { id: 'none', label: 'Post-Sort-None' },
  { id: 'asc', label: 'Post-Sort-Asc' },
  { id: 'desc', label: 'Post-Sort-Desc' },
];

/** 响应头排序：只排一次、不改变原顺序的选项叫「原始」 */
export function sortHeaders(
  headers: [string, string][],
  mode: HeaderSort,
): [string, string][] {
  if (mode === 'none') return headers;
  const direction = mode === 'asc' ? 1 : -1;
  return [...headers].sort(
    (left, right) => left[0].localeCompare(right[0]) * direction,
  );
}

export function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size < 0) return '—';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(2)} MB`;
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export type StatusTone = 'info' | 'success' | 'redirect' | 'client' | 'server';

export function statusTone(status: number): StatusTone {
  if (status >= 500) return 'server';
  if (status >= 400) return 'client';
  if (status >= 300) return 'redirect';
  if (status >= 200) return 'success';
  return 'info';
}

/** 状态码等级 → 徽标配色（Red = 出错方向，与项目主题一致） */
export const STATUS_TONE_CLASS: Record<StatusTone, string> = {
  info: 'bg-sky-500/12 text-sky-700 dark:text-sky-300',
  success:
    'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/12 dark:text-emerald-300',
  redirect: 'bg-sky-500/12 text-sky-700 dark:text-sky-300',
  client:
    'bg-amber-500/14 text-amber-700 dark:bg-amber-400/14 dark:text-amber-300',
  server: 'bg-destructive/12 text-destructive',
};

/** 响应体按 content-type 给个标签，纯文本也能看出服务端回了什么 */
export function bodyKind(contentType: string, body: string): string {
  const lower = contentType.toLowerCase();
  if (lower.includes('json')) return 'JSON';
  if (lower.includes('html')) return 'HTML';
  if (lower.includes('xml')) return 'XML';
  if (lower.includes('javascript')) return 'JS';
  if (lower.includes('image/')) return 'IMG';
  if (lower.includes('text/')) return 'TEXT';
  return isJsonText(body) ? 'JSON' : 'TEXT';
}

/** 从响应头里找 content-type，找不到给空串 */
export function headerValue(headers: [string, string][], name: string): string {
  const target = name.toLowerCase();
  const found = headers.find(([key]) => key.toLowerCase() === target);
  return found ? found[1] : '';
}

export interface RequestPreview {
  method: HttpMethod;
  url: string;
  headers: [string, string][];
  body: string;
}

/**
 * 补协议：用户基本不会敲 http://，但 Rust 那边只收带协议的地址。
 * 顺手把 URL 里的查询串按「表格里的勾选项」重建一次，避免两处不一致。
 */
export function resolveUrl(raw: string, rows: KeyValueRow[]): string {
  const parts = splitUrl(raw);
  let base = parts.base;
  if (!base) return '';
  if (!/^[a-zA-Z][\w+.-]*:\/\//.test(base)) base = `http://${base}`;
  return buildUrl(base, rows, parts.hash);
}
