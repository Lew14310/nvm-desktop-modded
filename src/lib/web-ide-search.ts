/**
 * 搜索面板的文本替换：纯字符串逻辑（不碰文件系统 / Monaco），便于单测。
 * 匹配口径与后端 `web_ide_search` 一致：按字面量匹配（不是正则），
 * 默认不区分大小写、不要求整词；可开启区分大小写与全词匹配。
 */

export type ReplaceOptions = {
  /** 区分大小写；默认 false（与搜索一致） */
  caseSensitive?: boolean;
  /** 全词匹配：匹配两侧不能紧邻字母 / 数字 / 下划线 / $；默认 false */
  wholeWord?: boolean;
};

const WORD_CHAR_RE = /[A-Za-z0-9_$]/;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && WORD_CHAR_RE.test(ch);
}

/**
 * 找出文本里全部匹配区间（不重叠，自左向右）。
 * 全词边界在匹配结果上手动判断，避免 `(?<!…)` lookbehind（旧 WebView 不支持会直接 SyntaxError）。
 */
function findMatchRanges(
  text: string,
  query: string,
  options: ReplaceOptions,
): { start: number; end: number }[] {
  if (!query) return [];
  const pattern = new RegExp(
    escapeRegExp(query),
    options.caseSensitive ? 'g' : 'gi',
  );
  const ranges: { start: number; end: number }[] = [];
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (
      options.wholeWord &&
      (isWordChar(text[start - 1]) || isWordChar(text[end]))
    ) {
      continue;
    }
    ranges.push({ start, end });
  }
  return ranges;
}

/**
 * @description: 把整段文本里所有匹配 query 的位置替换为 replacement，返回新文本与替换次数
 */
export function replaceAllMatches(
  text: string,
  query: string,
  replacement: string,
  options: ReplaceOptions = {},
): { text: string; count: number } {
  if (!query) return { text, count: 0 };
  const ranges = findMatchRanges(text, query, options);
  if (!ranges.length) return { text, count: 0 };
  let next = '';
  let last = 0;
  for (const range of ranges) {
    next += text.slice(last, range.start) + replacement;
    last = range.end;
  }
  next += text.slice(last);
  return { text: next, count: ranges.length };
}

/**
 * @description: 只替换指定行（1 起始）里第一处匹配，用于单条命中上的「替换」按钮
 */
export function replaceFirstInLine(
  text: string,
  line: number,
  query: string,
  replacement: string,
  options: ReplaceOptions = {},
): { text: string; count: number } {
  if (!query || line < 1) return { text, count: 0 };
  const lines = text.split('\n');
  const index = line - 1;
  if (index >= lines.length) return { text, count: 0 };
  const raw = lines[index]!;
  const [range] = findMatchRanges(raw, query, options);
  if (!range) return { text, count: 0 };
  lines[index] = raw.slice(0, range.start) + replacement + raw.slice(range.end);
  return { text: lines.join('\n'), count: 1 };
}

/**
 * @description: 统计某段文本里出现多少次匹配（默认不区分大小写按字面量）
 */
export function countMatches(
  text: string,
  query: string,
  options: ReplaceOptions = {},
): number {
  if (!query) return 0;
  return findMatchRanges(text, query, options).length;
}
