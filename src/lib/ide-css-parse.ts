/**
 * CSS / SCSS / Less 行内补全上下文解析（纯函数，不依赖 Monaco）。
 * 判断光标前文本是属性名、属性值还是 !important 位置，并给出替换起点。
 */
export const CSS_GLOBAL_VALUES = [
  'inherit',
  'initial',
  'unset',
  'revert',
  'revert-layer',
] as const;

export type CssCompletionContext =
  | { kind: 'property'; start: number; partial: string }
  | {
      kind: 'value';
      property: string;
      wordStart: number;
      partial: string;
      inFunction: boolean;
    }
  | { kind: 'important'; start: number; partial: string; property: string };

const DECLARATION = /^(\s*)(-{0,2}[A-Za-z_$][\w$-]*)\s*:\s*([\s\S]*)$/;
const PROPERTY_TOKEN = /^(\s*)([\w$-]*)$/;

/** 统计未闭合的圆括号（忽略引号内的括号） */
function parenBalance(text: string): number {
  let balance = 0;
  let quote = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '(') {
      balance++;
    } else if (ch === ')') {
      balance = Math.max(0, balance - 1);
    }
  }
  return balance;
}

/**
 * 从样式块起点扫到光标处的花括号层级（跳过字符串与注释）。
 * 层级 > 0 才认为处于规则块内部，可以补全属性 / 值。
 */
export function cssBraceDepth(text: string): number {
  let depth = 0;
  let quote = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      if (end < 0) break;
      i = end + 1;
      continue;
    }
    if (ch === '/' && text[i + 1] === '/') {
      const end = text.indexOf('\n', i + 2);
      if (end < 0) break;
      i = end;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') depth = Math.max(0, depth - 1);
  }
  return depth;
}

/**
 * 解析当前行光标前的文本。
 * @param before 当前行光标前的文本（不含光标处）
 * @param inBlock 光标是否位于 { } 规则块内部
 */
export function parseCssCompletion(
  before: string,
  inBlock: boolean,
): CssCompletionContext | null {
  if (!inBlock) return null;

  // 当前声明片段：同一行最近一个 ; { } 之后的部分
  let segStart = 0;
  for (let i = before.length - 1; i >= 0; i--) {
    const ch = before[i];
    if (ch === ';' || ch === '{' || ch === '}') {
      segStart = i + 1;
      break;
    }
  }
  const segment = before.slice(segStart);
  const trimmed = segment.trimStart();
  if (!trimmed) {
    return { kind: 'property', start: before.length, partial: '' };
  }
  if (
    trimmed.startsWith('@') ||
    trimmed.startsWith('$') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/*') ||
    trimmed.startsWith('*')
  ) {
    return null;
  }

  const decl = DECLARATION.exec(segment);
  if (decl) {
    const property = decl[2]!;
    const valueText = decl[3]!;
    if (property.startsWith('$')) return null;

    // 正在输入 !important（含无空格紧贴值的 red!）
    const bang = /(![\w-]*)$/.exec(valueText);
    if (bang) {
      const typed = bang[1]!;
      if (typed === '!important') return null;
      return {
        kind: 'important',
        start: before.length - typed.length,
        partial: typed,
        property,
      };
    }
    if (/!important\b/i.test(valueText)) return null;

    const balance = parenBalance(valueText);
    // 值后已有空白：提示追加 !important
    if (balance <= 0 && valueText.trim() && /\s$/.test(valueText)) {
      return { kind: 'important', start: -1, partial: '', property };
    }
    const token = /[\w-]*$/.exec(valueText)?.[0] ?? '';
    return {
      kind: 'value',
      property,
      wordStart: before.length - token.length,
      partial: token,
      inFunction: balance > 0,
    };
  }

  const prop = PROPERTY_TOKEN.exec(segment);
  if (prop) {
    return {
      kind: 'property',
      start: segStart + prop[1]!.length,
      partial: prop[2]!,
    };
  }
  return null;
}
