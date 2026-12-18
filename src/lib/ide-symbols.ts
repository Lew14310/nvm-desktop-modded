/**
 * 项目符号索引与导入路径工具：供 Ctrl+T 全局符号搜索、Quick Fix 缺失 import 修复复用。
 * 纯函数，不依赖 Monaco / 文件系统。
 */

export type IdeSymbolKind =
  | 'function'
  | 'class'
  | 'variable'
  | 'interface'
  | 'type'
  | 'enum'
  | 'method'
  | 'component';

export interface IdeWorkspaceSymbol {
  name: string;
  kind: IdeSymbolKind;
  /** 绝对路径 */
  path: string;
  /** 1 起始行号 */
  line: number;
  /** 是否显式 export（缺失 import 修复优先选导出的符号） */
  exported: boolean;
  /** 容器名（Vue 文件 / 类等），可选 */
  container?: string;
}

const JS_EXTENSIONS = [
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
];

function symbolKindFor(keyword: string): IdeSymbolKind {
  switch (keyword) {
    case 'function':
      return 'function';
    case 'class':
      return 'class';
    case 'interface':
      return 'interface';
    case 'type':
      return 'type';
    case 'enum':
      return 'enum';
    default:
      return 'variable';
  }
}

function normalizeKeyword(raw: string): string {
  if (raw === 'const' || raw === 'let' || raw === 'var') return 'variable';
  return raw;
}

/**
 * 从一份源码里提取顶层符号（函数 / 类 / 变量 / 接口 / 类型 / 枚举及 export 列表）。
 * 按行扫描，避免为大文件构建 AST；只认行首（允许空白与修饰符）的声明。
 */
export function extractWorkspaceSymbols(
  source: string,
  path: string,
): IdeWorkspaceSymbol[] {
  const symbols: IdeWorkspaceSymbol[] = [];
  const lines = source.split(/\r?\n/);
  const seen = new Set<string>();
  const push = (
    name: string,
    kind: IdeSymbolKind,
    line: number,
    exported: boolean,
  ) => {
    if (!name || seen.has(`${line}:${name}`)) return;
    seen.add(`${line}:${name}`);
    symbols.push({ name, kind, path, line, exported });
  };

  const declaration =
    /^(?:export\s+(?:default\s+)?)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(function\*?|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][\w$]*)/;
  const exportList = /^export\s+(?:type\s+)?\{([^}]*)\}/;
  let inBlockComment = false;

  for (let index = 0; index < lines.length; index += 1) {
    let line = lines[index] ?? '';
    const trimmed = line.trim();
    if (inBlockComment) {
      if (trimmed.includes('*/')) inBlockComment = false;
      continue;
    }
    if (trimmed.startsWith('/*')) {
      if (!trimmed.includes('*/')) inBlockComment = true;
      continue;
    }
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('*'))
      continue;
    // 只接受行首（无缩进）的顶层声明，类方法 / 函数体内部缩进内容自然被跳过
    if (/^\s/.test(line)) continue;
    const exported = /^export\s/.test(trimmed);
    const decl = declaration.exec(trimmed);
    if (decl) {
      let keyword = decl[1] ?? '';
      keyword = keyword.startsWith('function') ? 'function' : keyword;
      push(
        decl[2] ?? '',
        symbolKindFor(normalizeKeyword(keyword)),
        index + 1,
        exported,
      );
      // `export default function Foo` / `export function Foo` 默认导出名也可视作 exported
      continue;
    }
    const list = exportList.exec(trimmed);
    if (list) {
      const body = list[1] ?? '';
      for (const part of body.split(',')) {
        const cleaned = part.trim().replace(/^type\s+/, '');
        if (!cleaned) continue;
        const m = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(
          cleaned,
        );
        if (m) {
          push(m[2] || m[1] || '', 'variable', index + 1, true);
        }
      }
    }
  }
  return symbols;
}

/** 前端已读到的文件列表（path + content）批量提取并排序 */
export function indexWorkspaceSymbols(
  files: readonly { path: string; content: string }[],
): IdeWorkspaceSymbol[] {
  const out: IdeWorkspaceSymbol[] = [];
  for (const file of files) {
    out.push(...extractWorkspaceSymbols(file.content, file.path));
  }
  return out;
}

/** Ctrl+T 全局符号搜索评分（导出符号与小写完整匹配优先） */
export function scoreWorkspaceSymbol(
  symbol: IdeWorkspaceSymbol,
  query: string,
): number {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const name = symbol.name.toLowerCase();
  if (name === q) return 100 + (symbol.exported ? 10 : 0);
  if (name.startsWith(q)) return 80 + (symbol.exported ? 5 : 0);
  if (name.includes(q)) return 60 + (symbol.exported ? 3 : 0);
  if (symbol.container?.toLowerCase().includes(q)) return 30;
  if (symbol.path.toLowerCase().includes(q)) return 10;
  return -1;
}

export function searchWorkspaceSymbols(
  symbols: readonly IdeWorkspaceSymbol[],
  query: string,
  limit = 120,
): IdeWorkspaceSymbol[] {
  const q = query.trim();
  if (!q) return symbols.slice(0, limit);
  const ranked = symbols
    .map((symbol) => ({ symbol, score: scoreWorkspaceSymbol(symbol, q) }))
    .filter((item) => item.score >= 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.symbol.name.length - b.symbol.name.length ||
        a.symbol.path.localeCompare(b.symbol.path) ||
        a.symbol.line - b.symbol.line,
    );
  return ranked.slice(0, limit).map((item) => item.symbol);
}

function normalizeSlashes(value: string): string {
  return value.replace(/\\/g, '/');
}

function posixDirname(path: string): string {
  const normalized = normalizeSlashes(path);
  const index = normalized.lastIndexOf('/');
  if (index < 0) return '';
  if (index === 0) return '/';
  return normalized.slice(0, index);
}

function stripImportExtension(spec: string): string {
  // 去掉 .ts/.tsx 等扩展名与结尾 /index（保留 .vue 也可省略，交给打包器/TS 解析）
  let out = spec.replace(/\.(?:[cm]?[tj]sx?)$/i, '');
  out = out.replace(/\/index$/i, '');
  return out;
}

/** 生成 from 语句里的相对 import 路径（posix 分隔、以 ./ 或 ../ 开头） */
export function relativeImportSpecifier(
  fromPath: string,
  targetPath: string,
): string {
  const fromDir = posixDirname(normalizeSlashes(fromPath));
  const target = normalizeSlashes(targetPath);
  const fromParts = fromDir.split('/').filter(Boolean);
  const targetParts = target.split('/').filter(Boolean);
  // Windows 盘符前缀保持相同盘
  if (/^[A-Za-z]:$/.test(fromParts[0] ?? '')) {
    if (
      (fromParts[0] ?? '').toLowerCase() !==
      (targetParts[0] ?? '').toLowerCase()
    ) {
      return target;
    }
  }
  let common = 0;
  while (
    common < fromParts.length &&
    common < targetParts.length &&
    fromParts[common] === targetParts[common]
  ) {
    common += 1;
  }
  const ups = fromParts.length - common;
  const rest = targetParts.slice(common).join('/');
  let rel = `${'../'.repeat(Math.max(0, ups))}${rest}`;
  if (!rel.startsWith('.')) rel = `./${rel}`;
  return stripImportExtension(rel);
}

/** 为缺失的标识符找最合适的导出符号（同目录 / 路径更短优先） */
export function findExportSymbol(
  symbols: readonly IdeWorkspaceSymbol[],
  name: string,
  fromPath?: string,
): IdeWorkspaceSymbol | null {
  const candidates = symbols.filter(
    (symbol) => symbol.name === name && symbol.exported,
  );
  if (!candidates.length) return null;
  if (candidates.length === 1 || !fromPath) return candidates[0] ?? null;
  const fromDir = posixDirname(normalizeSlashes(fromPath));
  return (
    [...candidates].sort((a, b) => {
      const score = (symbol: IdeWorkspaceSymbol) => {
        const spec = relativeImportSpecifier(fromPath, symbol.path);
        const sameDir = posixDirname(normalizeSlashes(symbol.path)) === fromDir;
        return (
          (sameDir ? 0 : 100) +
          Math.abs(spec.split('../').length - 1) * 10 +
          spec.length
        );
      };
      return score(a) - score(b) || a.path.localeCompare(b.path);
    })[0] ?? null
  );
}

/** 判断一个扩展名是否属于可被 import 修复的脚本/组件文件 */
export function isScriptLikePath(path: string): boolean {
  const lower = path.toLowerCase();
  return (
    lower.endsWith('.vue') || JS_EXTENSIONS.some((ext) => lower.endsWith(ext))
  );
}
