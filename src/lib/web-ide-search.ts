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

const WORD_CHAR = '[A-Za-z0-9_$]';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildPattern(
  query: string,
  options: ReplaceOptions,
  flags: string,
): RegExp {
  const body = escapeRegExp(query);
  const source = options.wholeWord
    ? `(?<!${WORD_CHAR})${body}(?!${WORD_CHAR})`
    : body;
  return new RegExp(source, flags);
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
  const pattern = buildPattern(
    query,
    options,
    options.caseSensitive ? 'g' : 'gi',
  );
  let count = 0;
  // 用函数替换，避免 replacement 里的 $& / $1 被当成捕获组展开
  const next = text.replace(pattern, () => {
    count += 1;
    return replacement;
  });
  return { text: next, count };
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
  const pattern = buildPattern(
    query,
    options,
    options.caseSensitive ? '' : 'i',
  );
  let replaced = false;
  const nextLine = raw.replace(pattern, () => {
    replaced = true;
    return replacement;
  });
  if (!replaced) return { text, count: 0 };
  lines[index] = nextLine;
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
  const pattern = buildPattern(
    query,
    options,
    options.caseSensitive ? 'g' : 'gi',
  );
  return text.match(pattern)?.length ?? 0;
}
