/**
 * 文档符号大纲：不依赖语言服务，用正则从当前文件提取函数 / 类 / 接口 / 变量 / 章节 / 选择器，
 * 供面包屑（当前光标所在符号）与大纲面板跳转。
 */
export type OutlineSymbolKind =
  | 'function'
  | 'class'
  | 'interface'
  | 'type'
  | 'enum'
  | 'variable'
  | 'method'
  | 'section'
  | 'style'
  | 'heading'
  | 'property';

export type OutlineSymbol = {
  name: string;
  kind: OutlineSymbolKind;
  /** 1 起始行号 */
  line: number;
  depth: number;
};

const JS_LIKE = new Set([
  'typescript',
  'javascript',
  'typescriptreact',
  'javascriptreact',
  'vue',
]);

const MAX_SYMBOLS = 400;

type Pattern = { re: RegExp; kind: OutlineSymbolKind; depth?: number };

const JS_PATTERNS: Pattern[] = [
  { re: /^\s*export\s+default\s+class\s+([A-Za-z_$][\w$]*)/, kind: 'class' },
  {
    re: /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/,
    kind: 'class',
  },
  { re: /^\s*(?:export\s+)?interface\s+([A-Za-z_$][\w$]*)/, kind: 'interface' },
  { re: /^\s*(?:export\s+)?type\s+([A-Za-z_$][\w$]*)\s*[<=]/, kind: 'type' },
  {
    re: /^\s*(?:export\s+)?(?:const\s+)?enum\s+([A-Za-z_$][\w$]*)/,
    kind: 'enum',
  },
  {
    re: /^\s*(?:export\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/,
    kind: 'function',
  },
  {
    re: /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/,
    kind: 'function',
  },
  {
    re: /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?function\b/,
    kind: 'function',
  },
  {
    re: /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/,
    kind: 'variable',
  },
  {
    re: /^\s{2,}(?:(?:public|private|protected|static|async|readonly|override|get|set)\s+)*([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*(?::\s*[^{=]+)?\{/,
    kind: 'method',
    depth: 1,
  },
];

const JS_METHOD_BLOCKLIST = new Set([
  'if',
  'for',
  'while',
  'switch',
  'catch',
  'function',
  'return',
  'else',
  'do',
  'try',
  'constructor',
]);

function extractVueSymbols(source: string): {
  symbols: OutlineSymbol[];
  scriptStart: number;
  scriptEnd: number;
} {
  const lines = source.split('\n');
  const symbols: OutlineSymbol[] = [];
  let scriptStart = -1;
  let scriptEnd = -1;
  lines.forEach((line, index) => {
    const lineNo = index + 1;
    if (/^\s*<template\b/.test(line)) {
      symbols.push({
        name: '<template>',
        kind: 'section',
        line: lineNo,
        depth: 0,
      });
    } else if (/^\s*<script\b/.test(line)) {
      scriptStart = index;
      symbols.push({
        name: '<script>',
        kind: 'section',
        line: lineNo,
        depth: 0,
      });
    } else if (/^\s*<style\b/.test(line)) {
      symbols.push({
        name: '<style>',
        kind: 'section',
        line: lineNo,
        depth: 0,
      });
    }
  });
  // script 段：行号偏移后沿用 JS 规则
  if (scriptStart >= 0) {
    for (let i = scriptStart + 1; i < lines.length; i += 1) {
      if (/^\s*<\/script>/.test(lines[i]!)) {
        scriptEnd = i;
        break;
      }
    }
    if (scriptEnd > scriptStart) {
      const body = lines.slice(scriptStart + 1, scriptEnd).join('\n');
      const inner = extractOutlineSymbols('typescript', body);
      for (const symbol of inner) {
        if (symbol.kind === 'variable' && symbol.depth > 0) continue;
        symbols.push({ ...symbol, line: symbol.line + scriptStart + 1 });
      }
    }
  }
  // template / style 里的结构标记（模板里的自定义组件、CSS 选择器）
  for (let i = 0; i < lines.length; i += 1) {
    const lineNo = i + 1;
    if (
      scriptStart >= 0 &&
      scriptEnd > scriptStart &&
      i > scriptStart &&
      i < scriptEnd
    ) {
      continue;
    }
    const line = lines[i]!;
    const styleSelector =
      /^\s*([.#][A-Za-z_][\w-]*|[a-z][\w-]*)\s*(?:,[^{]*)?\{/.exec(line);
    if (styleSelector) {
      symbols.push({
        name: styleSelector[1]!,
        kind: 'style',
        line: lineNo,
        depth: 1,
      });
      continue;
    }
    const component = /^\s*<([A-Z][A-Za-z0-9]*)/.exec(line);
    if (component) {
      symbols.push({
        name: `<${component[1]}>`,
        kind: 'section',
        line: lineNo,
        depth: 1,
      });
    }
  }
  return { symbols, scriptStart, scriptEnd };
}

function extractMarkdownSymbols(lines: string[]): OutlineSymbol[] {
  const symbols: OutlineSymbol[] = [];
  lines.forEach((line, index) => {
    const match = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (!match) return;
    symbols.push({
      name: match[2]!,
      kind: 'heading',
      line: index + 1,
      depth: Math.max(0, match[1]!.length - 1),
    });
  });
  return symbols;
}

function extractCssSymbols(lines: string[]): OutlineSymbol[] {
  const symbols: OutlineSymbol[] = [];
  lines.forEach((line, index) => {
    if (/^\s*@(media|supports|keyframes|font-face)/.test(line)) {
      const match = /^\s*(@[\w-]+(?:\s+[^{\n]+)?)/.exec(line);
      if (match) {
        symbols.push({
          name: match[1]!.trim(),
          kind: 'section',
          line: index + 1,
          depth: 0,
        });
      }
      return;
    }
    const match = /^(\s*)([^\s:{}][^{}]*?)\s*\{\s*$/.exec(line);
    if (match && !match[2]!.includes(';')) {
      symbols.push({
        name: match[2]!.trim(),
        kind: 'style',
        line: index + 1,
        depth: 0,
      });
    }
  });
  return symbols;
}

function extractJsonSymbols(lines: string[]): OutlineSymbol[] {
  const symbols: OutlineSymbol[] = [];
  let depth = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    const keyMatch = /^\s*"([^"]+)"\s*:\s*(.*)$/.exec(line);
    if (keyMatch) {
      const rest = keyMatch[2] ?? '';
      symbols.push({
        name: keyMatch[1]!,
        kind: 'property',
        line: i + 1,
        depth: Math.max(0, Math.min(depth - 1, 4)),
      });
      const opens =
        (rest.match(/[{[]/g)?.length ?? 0) -
        (rest.match(/[}\]]/g)?.length ?? 0);
      depth = Math.max(0, depth + opens);
    } else {
      const opens =
        (line.match(/[{[]/g)?.length ?? 0) -
        (line.match(/[}\]]/g)?.length ?? 0);
      depth = Math.max(0, depth + opens);
    }
  }
  return symbols;
}

export function extractOutlineSymbols(
  language: string,
  source: string,
): OutlineSymbol[] {
  if (!source) return [];
  const lines = source.split('\n');
  let symbols: OutlineSymbol[];
  if (language === 'markdown') {
    symbols = extractMarkdownSymbols(lines);
  } else if (
    language === 'json' ||
    language === 'jsonc' ||
    language === 'json5'
  ) {
    symbols = extractJsonSymbols(lines);
  } else if (language === 'css' || language === 'scss' || language === 'less') {
    symbols = extractCssSymbols(lines);
  } else if (language === 'vue') {
    const result = extractVueSymbols(source);
    symbols = result.symbols;
  } else if (
    JS_LIKE.has(language) ||
    language === 'typescript' ||
    language === 'javascript' ||
    language === 'typescriptreact' ||
    language === 'javascriptreact'
  ) {
    symbols = [];
    lines.forEach((line, index) => {
      for (const pattern of JS_PATTERNS) {
        const match = pattern.re.exec(line);
        if (!match) continue;
        const name = match[1]!;
        if (pattern.kind === 'method' && JS_METHOD_BLOCKLIST.has(name))
          continue;
        symbols.push({
          name,
          kind: pattern.kind,
          line: index + 1,
          depth: pattern.depth ?? 0,
        });
        break;
      }
    });
  } else {
    symbols = [];
  }
  const singles = new Map<number, OutlineSymbol>();
  for (const symbol of symbols) {
    if (singles.has(symbol.line)) {
      const existing = singles.get(symbol.line)!;
      if (existing.kind === 'section') continue;
    }
    singles.set(symbol.line, symbol);
  }
  return Array.from(singles.values())
    .sort((a, b) => a.line - b.line)
    .slice(0, MAX_SYMBOLS);
}

/** 给定光标行号，从大纲里找出包含它的最内层符号链（用于面包屑） */
export function symbolsAtLine(
  symbols: OutlineSymbol[],
  line: number,
): OutlineSymbol[] {
  const chain: OutlineSymbol[] = [];
  for (const symbol of symbols) {
    if (symbol.line > line) break;
    while (chain.length && chain[chain.length - 1]!.depth >= symbol.depth) {
      chain.pop();
    }
    chain.push(symbol);
  }
  return chain;
}
