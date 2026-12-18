/**
 * 跨文件符号重命名 / 引用查找的纯文本工具：
 * - 跳过注释与字符串里的同名文本，避免误改
 * - 只匹配完整标识符（\w / $ 边界）
 */

export interface IdeIdentifierOccurrence {
  /** 1 起始行号 */
  line: number;
  /** 1 起始列号 */
  column: number;
  /** 1 起始偏移（整份文本） */
  start: number;
  /** 结束偏移（不含） */
  end: number;
}

export function isIdentifierName(value: string): boolean {
  return /^[A-Za-z_$][\w$]*$/.test(value);
}

function isIdentChar(ch: string | undefined): boolean {
  return ch !== undefined && /[\w$]/.test(ch);
}

/**
 * 扫描源码：跳过单行/块注释、单双引号字符串与模板字符串（含 `${}` 简单层级），
 * 收集完整的 name 标识符出现位置。
 */
export function findIdentifierOccurrences(
  source: string,
  name: string,
): IdeIdentifierOccurrence[] {
  if (!name || !isIdentifierName(name)) return [];
  const out: IdeIdentifierOccurrence[] = [];
  const len = source.length;
  let line = 1;
  let lineStart = 0;
  let i = 0;
  // 'code' | 'line-comment' | 'block-comment' | 'single' | 'double' | 'template'
  let state:
    | 'code'
    | 'line-comment'
    | 'block-comment'
    | 'single'
    | 'double'
    | 'template' = 'code';
  // 模板字符串里 ${ ... } 嵌套的代码层级；回到 0 时恢复模板字符串状态
  let templateDepth = 0;
  let templateBraceDepth = 0;

  const push = (
    start: number,
    end: number,
    startLine: number,
    column: number,
  ) => {
    out.push({ line: startLine, column, start, end });
  };

  while (i < len) {
    const ch = source[i]!;
    const next = source[i + 1];
    if (ch === '\n') {
      line += 1;
      lineStart = i + 1;
      if (
        state === 'line-comment' ||
        state === 'single' ||
        state === 'double' ||
        state === 'template'
      ) {
        // 字符串未闭合按语法错误处理：结束当前状态继续扫
        if (state !== 'template') state = 'code';
        else state = 'code';
      }
      i += 1;
      continue;
    }
    if (state === 'line-comment') {
      i += 1;
      continue;
    }
    if (state === 'block-comment') {
      if (ch === '*' && next === '/') {
        state = 'code';
        i += 2;
      } else {
        i += 1;
      }
      continue;
    }
    if (state === 'single' || state === 'double' || state === 'template') {
      const quote = state === 'single' ? "'" : state === 'double' ? '"' : '`';
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (state === 'template' && ch === '$' && next === '{') {
        state = 'code';
        templateDepth += 1;
        templateBraceDepth = 0;
        i += 2;
        continue;
      }
      if (ch === quote) {
        state = 'code';
        i += 1;
        continue;
      }
      i += 1;
      continue;
    }
    // code 状态
    if (ch === '/' && next === '/') {
      state = 'line-comment';
      i += 2;
      continue;
    }
    if (ch === '/' && next === '*') {
      state = 'block-comment';
      i += 2;
      continue;
    }
    if (ch === "'") {
      state = 'single';
      i += 1;
      continue;
    }
    if (ch === '"') {
      state = 'double';
      i += 1;
      continue;
    }
    if (ch === '`') {
      state = 'template';
      i += 1;
      continue;
    }
    if (templateDepth > 0) {
      if (ch === '{') {
        templateBraceDepth += 1;
        i += 1;
        continue;
      }
      if (ch === '}') {
        if (templateBraceDepth === 0) {
          templateDepth -= 1;
          state = 'template';
        } else {
          templateBraceDepth -= 1;
        }
        i += 1;
        continue;
      }
    }
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (isIdentChar(ch)) {
      let end = i + 1;
      while (end < len && isIdentChar(source[end])) end += 1;
      if (end - i === name.length && source.slice(i, end) === name) {
        push(i, end, line, i - lineStart + 1);
      }
      i = end;
      continue;
    }
    i += 1;
  }
  return out;
}

/** 按出现位置倒序应用替换，避免偏移失效 */
export function renameIdentifierInSource(
  source: string,
  from: string,
  to: string,
): { text: string; count: number } {
  if (!isIdentifierName(from) || !isIdentifierName(to) || from === to) {
    return { text: source, count: 0 };
  }
  const occurrences = findIdentifierOccurrences(source, from);
  if (!occurrences.length) return { text: source, count: 0 };
  let text = source;
  for (let index = occurrences.length - 1; index >= 0; index -= 1) {
    const item = occurrences[index]!;
    text = `${text.slice(0, item.start)}${to}${text.slice(item.end)}`;
  }
  return { text, count: occurrences.length };
}
