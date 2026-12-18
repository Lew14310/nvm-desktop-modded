/**
 * import 补全的上下文解析与包导出名提取（纯字符串逻辑，不依赖 Monaco / Tauri）：
 * - findNamedImportContext：光标是否在 `import { ... } from 'pkg'` 的大括号里；
 * - findModuleSpecifierContext：光标是否在 `from '...' / import '...' / require('...')` 的字符串里；
 * - parsePackageDependencies：读取 package.json 的依赖声明；
 * - parsePackageExports：顺着 .d.ts 的 export * / export { ... } 导出图提取包的顶层导出名。
 */

export type PackageDependency = {
  name: string;
  version: string;
  dev: boolean;
};

export type NamedImportContext = {
  packageName: string;
  /** 当前正在输入的名字范围（用于替换补全范围） */
  wordStart: number;
  wordEnd: number;
  /** 大括号里已经写过的名字（补全时过滤掉，避免重复） */
  existing: Set<string>;
};

export type SpecifierContext = {
  /** 光标前已经输入的包名片段 */
  typed: string;
  contentStart: number;
};

export type PackageExport = {
  name: string;
  kind: 'function' | 'value' | 'type';
};

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const WORD_CHAR = /[\w$]/;

function isWordChar(char: string | undefined): boolean {
  return char !== undefined && WORD_CHAR.test(char);
}

/**
 * 光标在 `import { | } from 'vant'` 的命名导入大括号内时返回包名与当前词范围。
 * 支持跨行、`import type {`、默认导入 + 命名导入（`import Vue, { ... }`）。
 */
export function findNamedImportContext(
  text: string,
  offset: number,
): NamedImportContext | null {
  const openRe = /\bimport\s+(?:type\s+)?(?:[A-Za-z_$][\w$]*\s*,\s*)?\{/g;
  let brace = -1;
  let match: RegExpExecArray | null = openRe.exec(text);
  while (match) {
    const index = match.index + match[0].length - 1;
    if (index >= offset) break;
    // 大括号在光标前已经闭合 → 不是当前这个 import
    brace = text.slice(index + 1, offset).includes('}') ? -1 : index;
    match = openRe.exec(text);
  }
  if (brace < 0) return null;

  const rest = text.slice(offset);
  const closeRel = rest.indexOf('}');
  const close = closeRel >= 0 && closeRel <= 400 ? offset + closeRel : -1;
  const after = close >= 0 ? text.slice(close + 1) : rest;
  const from = /^\s*from\s*(['"])([^'"]+)\1/.exec(after);
  if (!from) return null;
  const packageName = (from[2] ?? '').trim();
  if (!packageName) return null;

  let wordStart = offset;
  while (wordStart > brace + 1 && isWordChar(text[wordStart - 1])) {
    wordStart -= 1;
  }
  let wordEnd = offset;
  while (
    wordEnd < text.length &&
    (close < 0 || wordEnd < close) &&
    isWordChar(text[wordEnd])
  ) {
    wordEnd += 1;
  }

  const contentEnd = close >= 0 ? close : offset;
  const content = text.slice(brace + 1, contentEnd);
  const relStart = Math.max(0, wordStart - (brace + 1));
  const relEnd = Math.max(
    relStart,
    Math.min(wordEnd, contentEnd) - (brace + 1),
  );
  const withoutCurrent = content.slice(0, relStart) + content.slice(relEnd);
  const existing = new Set<string>();
  for (const raw of withoutCurrent.split(',')) {
    const item = raw.trim().replace(/^type\s+/, '');
    if (!item) continue;
    const parsed = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(
      item,
    );
    if (!parsed) continue;
    existing.add(parsed[2] ?? parsed[1] ?? '');
  }
  existing.delete('');
  return { packageName, wordStart, wordEnd, existing };
}

/**
 * 光标在 import / export from / require 的模块路径字符串里时返回已输入片段。
 * 相对路径与 @/ / ~ 别名留给 Path Intellisense 处理，这里只负责裸包名。
 */
export function findModuleSpecifierContext(
  text: string,
  offset: number,
): SpecifierContext | null {
  const lineStart = text.lastIndexOf('\n', offset - 1) + 1;
  let quote = '';
  let start = -1;
  for (let i = lineStart; i < offset; i += 1) {
    const char = text[i];
    if (!quote) {
      if (char === "'" || char === '"' || char === '`') {
        quote = char;
        start = i + 1;
      }
    } else if (char === '\\') {
      i += 1;
    } else if (char === quote) {
      quote = '';
      start = -1;
    }
  }
  if (!quote || start < 0) return null;

  const before = text.slice(lineStart, start - 1).trimEnd();
  if (before.includes('//')) return null;
  const isModulePrefix =
    /(?:\bfrom|\bimport)\s*$/.test(before) ||
    /(?:\brequire|\bimport)\s*\(\s*$/.test(before);
  if (!isModulePrefix) return null;

  const typed = text.slice(start, offset);
  // 相对路径 / 绝对路径 / 别名交给路径补全；'#' 是 package imports
  if (
    /^(?:\.\.?\/|\/|~\/|@\/)/.test(typed) ||
    typed.startsWith('#') ||
    (/^[A-Za-z_$]/.test(typed) && typed.includes('/'))
  ) {
    return null;
  }
  // 作用域包只允许一个 '/'（@scope/pkg）
  if (typed.startsWith('@') && typed.split('/').length > 2) return null;
  return { typed, contentStart: start };
}

/** 解析 package.json 里的依赖声明：dependencies 优先，devDependencies 排在后面 */
export function parsePackageDependencies(text: string): PackageDependency[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }
  if (!parsed || typeof parsed !== 'object') return [];
  const manifest = parsed as Record<string, unknown>;
  const result = new Map<string, PackageDependency>();
  const addSection = (key: string, dev: boolean) => {
    const section = manifest[key];
    if (!section || typeof section !== 'object') return;
    for (const [name, version] of Object.entries(
      section as Record<string, unknown>,
    )) {
      if (!name || result.has(name)) continue;
      result.set(name, {
        name,
        version: typeof version === 'string' ? version : '',
        dev,
      });
    }
  };
  addSection('dependencies', false);
  addSection('peerDependencies', false);
  addSection('optionalDependencies', false);
  addSection('devDependencies', true);
  return [...result.values()].sort((a, b) => {
    if (a.dev !== b.dev) return a.dev ? 1 : -1;
    return a.name.localeCompare(b.name);
  });
}

function normalizePosix(path: string): string {
  const parts: string[] = [];
  for (const part of path.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return parts.join('/');
}

function resolveRelativeFile(
  fromPath: string,
  specifier: string,
  files: Map<string, string>,
): string | null {
  if (!specifier.startsWith('.')) return null;
  const dir = fromPath.includes('/')
    ? fromPath.slice(0, fromPath.lastIndexOf('/'))
    : '';
  const base = normalizePosix(`${dir}/${specifier}`);
  const candidates = [
    base,
    `${base}.d.ts`,
    `${base}.d.mts`,
    `${base}.d.cts`,
    `${base}/index.d.ts`,
    `${base}/index.d.mts`,
  ];
  for (const [ext, repl] of [
    ['.js', '.d.ts'],
    ['.mjs', '.d.mts'],
    ['.cjs', '.d.cts'],
  ] as const) {
    if (!base.endsWith(ext)) continue;
    const stem = base.slice(0, -ext.length);
    candidates.push(`${stem}${repl}`);
    if (repl !== '.d.ts') candidates.push(`${stem}.d.ts`);
  }
  for (const candidate of candidates) {
    if (files.has(candidate)) return candidate;
  }
  return null;
}

function inferExportKind(name: string): PackageExport['kind'] {
  return /^(?:show|close|set|reset|use|get|is|format|parse|create|to|on|off|add|remove|install|mount)/.test(
    name,
  )
    ? 'function'
    : 'value';
}

/**
 * 从一个包的类型声明文件集合里按导出图解析顶层导出名：
 * 只沿 `export * from` 递归，`export { ... }` 直接收集名字，不把内部工具函数的导出混进来。
 */
export function parsePackageExports(
  files: { path: string; content: string }[],
  entryPath: string,
): PackageExport[] {
  const byPath = new Map<string, string>();
  for (const file of files) {
    if (!file || typeof file.path !== 'string') continue;
    if (typeof file.content !== 'string') continue;
    byPath.set(normalizePosix(file.path), file.content);
  }
  if (!byPath.size) return [];

  const normalizedEntry = normalizePosix(entryPath || '');
  const entryCandidates: string[] = [];
  if (normalizedEntry) {
    if (/\.d\.[cm]?ts$/.test(normalizedEntry)) {
      entryCandidates.push(normalizedEntry);
    } else {
      entryCandidates.push(
        normalizedEntry,
        `${normalizedEntry}.d.ts`,
        `${normalizedEntry}/index.d.ts`,
      );
    }
  }
  entryCandidates.push('index.d.ts', 'index.d.mts');
  const start = entryCandidates.find((candidate) => byPath.has(candidate));
  if (!start) return [];

  const names = new Map<string, PackageExport['kind']>();
  const addName = (rawName: string, rawKind: PackageExport['kind']) => {
    const name = rawName.trim();
    if (!name || name === 'default' || !IDENTIFIER.test(name)) return;
    const prev = names.get(name);
    if (!prev || (prev === 'type' && rawKind !== 'type')) {
      names.set(name, rawKind);
    }
  };
  const addExportList = (list: string, forceType: boolean) => {
    for (const rawPart of list.split(',')) {
      let part = rawPart.trim();
      if (!part) continue;
      let kind: PackageExport['kind'] = forceType ? 'type' : 'value';
      if (/^type\s+/.test(part)) {
        kind = 'type';
        part = part.replace(/^type\s+/, '');
      }
      const match = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(
        part,
      );
      if (!match) continue;
      const name = match[2] ?? match[1] ?? '';
      addName(name, kind === 'value' ? inferExportKind(name) : kind);
    }
  };

  const visited = new Set<string>();
  const queue: string[] = [start];
  const MAX_FILES = 600;
  while (queue.length && visited.size < MAX_FILES) {
    const rel = queue.pop();
    if (!rel || visited.has(rel)) continue;
    visited.add(rel);
    const raw = byPath.get(rel);
    if (!raw) continue;
    const text = raw
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');

    for (const match of text.matchAll(
      /export\s+\*\s+from\s*['"]([^'"]+)['"]/g,
    )) {
      const target = resolveRelativeFile(rel, match[1] ?? '', byPath);
      if (target && !visited.has(target)) queue.push(target);
    }
    for (const match of text.matchAll(
      /export\s+\*\s+as\s+([A-Za-z_$][\w$]*)\s+from\s*['"][^'"]+['"]/g,
    )) {
      addName(match[1] ?? '', 'value');
    }
    for (const match of text.matchAll(
      /export\s+(type\s+)?\{([^}]*)\}\s*from\s*['"][^'"]+['"]/g,
    )) {
      addExportList(match[2] ?? '', Boolean(match[1]));
    }
    for (const match of text.matchAll(
      /export\s+(type\s+)?\{([^}]*)\}(?!\s*from)/g,
    )) {
      addExportList(match[2] ?? '', Boolean(match[1]));
    }
    for (const match of text.matchAll(
      /export\s+(?:declare\s+)?(function|class|const|let|var|enum)\s+([A-Za-z_$][\w$]*)/g,
    )) {
      const keyword = match[1] ?? '';
      const name = match[2] ?? '';
      addName(
        name,
        keyword === 'function'
          ? 'function'
          : keyword === 'class' || keyword === 'enum'
            ? 'value'
            : inferExportKind(name),
      );
    }
    for (const match of text.matchAll(
      /export\s+(?:declare\s+)?(?:interface|type)\s+([A-Za-z_$][\w$]*)/g,
    )) {
      addName(match[1] ?? '', 'type');
    }
  }

  const rank: Record<PackageExport['kind'], number> = {
    function: 0,
    value: 1,
    type: 2,
  };
  return [...names.entries()]
    .map(([name, kind]) => ({ name, kind }))
    .sort(
      (a, b) => rank[a.kind] - rank[b.kind] || a.name.localeCompare(b.name),
    );
}
