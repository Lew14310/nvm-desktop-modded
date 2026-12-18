/**
 * Monaco Quick Fix（Ctrl+.）纯逻辑：
 * - 删除未使用的 import（整句或单个 specifier）
 * - 为未解析的标识符补全 import（需传入项目导出符号索引）
 * - 修正 TS「Did you mean 'foo'?」拼写提示
 * 只产出文本编辑计划，由 Monaco provider 应用。
 */
import {
  findExportSymbol,
  relativeImportSpecifier,
  type IdeWorkspaceSymbol,
} from './ide-symbols';

export type QuickFixEdit = {
  startLineNumber: number;
  startColumn: number;
  endLineNumber: number;
  endColumn: number;
  text: string;
};

export type QuickFixDiagnostic = {
  message: string;
  code?: string | number;
  startLineNumber: number;
  startColumn: number;
  endLineNumber: number;
  endColumn: number;
};

export type QuickFixAction = {
  title: string;
  isPreferred?: boolean;
  edits: QuickFixEdit[];
};

export interface QuickFixInput {
  source: string;
  language: string;
  path: string;
  diagnostics: readonly QuickFixDiagnostic[];
  /** 项目内导出符号；为空时跳过缺失 import 修复 */
  symbols?: readonly IdeWorkspaceSymbol[];
}

interface ImportStatement {
  startLine: number;
  endLine: number;
  indent: string;
  clause: string;
  module: string;
  quote: string;
  semicolon: boolean;
  rawLines: string[];
}

const JS_LANGUAGES = new Set([
  'typescript',
  'typescriptreact',
  'javascript',
  'javascriptreact',
  'vue',
]);

function parseImports(lines: readonly string[]): ImportStatement[] {
  const out: ImportStatement[] = [];
  const startRe =
    /^([ \t]*)import\s+(?:type\s+)?([\s\S]*?)\s+from\s+(['"])([^'"]+)\3\s*(;?)\s*$/;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    if (!/^[ \t]*import\s/.test(line)) continue;
    let end = i;
    let combined = line;
    // 多行 import：一直拼到出现 from '...' 为止
    while (
      !/\bfrom\s+['"][^'"]+['"]\s*;?\s*$/.test(combined) &&
      end < lines.length - 1 &&
      end - i < 30
    ) {
      end += 1;
      combined = `${combined} ${(lines[end] ?? '').trim()}`;
    }
    const m = startRe.exec(combined.trimEnd());
    if (!m) continue;
    out.push({
      startLine: i + 1,
      endLine: end + 1,
      indent: m[1] ?? '',
      clause: (m[2] ?? '').trim(),
      quote: m[3] ?? "'",
      module: m[4] ?? '',
      semicolon: Boolean(m[5]),
      rawLines: lines.slice(i, end + 1),
    });
    i = end;
  }
  return out;
}

function parseNamedSpecifiers(clause: string): string[] {
  const m = /\{([\s\S]*?)\}/.exec(clause);
  if (!m) return [];
  return (m[1] ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

function localNameOfSpecifier(spec: string): string {
  const parts = spec.split(/\s+as\s+/);
  return (parts[1] ?? parts[0] ?? '').trim();
}

function defaultLocalName(clause: string): string | null {
  const beforeBrace = clause.split('{')[0] ?? '';
  for (const part of beforeBrace.split(',')) {
    const cleaned = part.trim();
    if (!cleaned || cleaned.startsWith('*') || cleaned.startsWith('type '))
      continue;
    return cleaned;
  }
  return null;
}

function namespaceLocalName(clause: string): string | null {
  const m = /\*\s+as\s+([A-Za-z_$][\w$]*)/.exec(clause);
  return m?.[1] ?? null;
}

function buildClause(
  clause: string,
  remove: { default?: boolean; named?: string; namespace?: boolean },
): string | null {
  const defaultName = remove.default ? null : defaultLocalName(clause);
  const namespace = remove.namespace ? null : namespaceLocalName(clause);
  let named = parseNamedSpecifiers(clause);
  if (remove.named) {
    named = named.filter((spec) => spec !== remove.named);
  }
  if (!defaultName && !namespace && named.length === 0) return null;
  const parts: string[] = [];
  if (defaultName) parts.push(defaultName);
  if (namespace) parts.push(`* as ${namespace}`);
  if (named.length) parts.push(`{ ${named.join(', ')} }`);
  return parts.join(', ');
}

function importStatementText(
  statement: ImportStatement,
  clause: string,
): string {
  return `${statement.indent}import ${clause} from ${statement.quote}${statement.module}${statement.quote}${statement.semicolon ? ';' : ''}`;
}

function removeImportEdit(statement: ImportStatement): QuickFixEdit {
  return {
    startLineNumber: statement.startLine,
    startColumn: 1,
    // 包含整行后的换行，避免留下空行
    endLineNumber: statement.endLine + 1,
    endColumn: 1,
    text: '',
  };
}

function replaceImportEdit(
  statement: ImportStatement,
  clause: string,
): QuickFixEdit {
  return {
    startLineNumber: statement.startLine,
    startColumn: 1,
    endLineNumber: statement.endLine,
    endColumn: (statement.rawLines.at(-1) ?? '').length + 1,
    text: importStatementText(statement, clause),
  };
}

function removeUnusedImportActions(
  source: string,
  diagnostic: QuickFixDiagnostic,
): QuickFixAction[] {
  const msg = diagnostic.message;
  const lines = source.split(/\r?\n/);
  const imports = parseImports(lines);
  if (!imports.length) return [];
  const candidates = imports.filter(
    (stmt) =>
      diagnostic.startLineNumber >= stmt.startLine &&
      diagnostic.startLineNumber <= stmt.endLine,
  );
  const statement = candidates[0];
  if (!statement) return [];
  const actions: QuickFixAction[] = [];

  const allUnused = /all imports in import declaration are unused/i.test(msg);
  const single =
    /'([^']+)' is (?:declared|defined) but (?:its value is )?never (?:read|used)/i.exec(
      msg,
    );
  if (allUnused) {
    actions.push({
      title: `Remove unused import from '${statement.module}'`,
      isPreferred: true,
      edits: [removeImportEdit(statement)],
    });
    return actions;
  }
  if (!single) return [];
  const localName = single[1] ?? '';
  const defaultName = defaultLocalName(statement.clause);
  const namespace = namespaceLocalName(statement.clause);
  if (defaultName === localName) {
    const nextClause = buildClause(statement.clause, { default: true });
    actions.push({
      title: nextClause
        ? `Remove unused import '${localName}'`
        : `Remove unused import from '${statement.module}'`,
      isPreferred: true,
      edits: [
        nextClause
          ? replaceImportEdit(statement, nextClause)
          : removeImportEdit(statement),
      ],
    });
  } else if (namespace === localName) {
    const nextClause = buildClause(statement.clause, { namespace: true });
    actions.push({
      title: nextClause
        ? `Remove unused import '${localName}'`
        : `Remove unused import from '${statement.module}'`,
      isPreferred: true,
      edits: [
        nextClause
          ? replaceImportEdit(statement, nextClause)
          : removeImportEdit(statement),
      ],
    });
  } else {
    const spec = parseNamedSpecifiers(statement.clause).find(
      (item) => localNameOfSpecifier(item) === localName,
    );
    if (!spec) return [];
    const nextClause = buildClause(statement.clause, { named: spec });
    actions.push({
      title: nextClause
        ? `Remove unused import '${localName}'`
        : `Remove unused import from '${statement.module}'`,
      isPreferred: true,
      edits: [
        nextClause
          ? replaceImportEdit(statement, nextClause)
          : removeImportEdit(statement),
      ],
    });
  }
  return actions;
}

/** 找到插入 import 的行号与缩进（1 起始行号表示插在该行之前） */
function importInsertionPoint(
  lines: readonly string[],
  imports: readonly ImportStatement[],
  path: string,
): { line: number; indent: string } {
  const vueScript = lines.findIndex((line) => /^\s*<script\b/i.test(line));
  if (path.toLowerCase().endsWith('.vue') && vueScript >= 0) {
    return { line: vueScript + 2, indent: '  ' };
  }
  if (imports.length) {
    const maxEnd = Math.max(...imports.map((item) => item.endLine));
    const indent = imports[0]?.indent ?? '';
    return { line: maxEnd + 1, indent };
  }
  let line = 1;
  // 跳过 shebang 与 'use client' / 'use strict' 指令
  while (
    line <= lines.length &&
    /^(?:#!|['"]use (?:client|server|strict)['"];?)/.test(
      (lines[line - 1] ?? '').trim(),
    )
  ) {
    line += 1;
  }
  return { line, indent: '' };
}

function missingImportActions(
  source: string,
  path: string,
  diagnostic: QuickFixDiagnostic,
  symbols: readonly IdeWorkspaceSymbol[] | undefined,
): QuickFixAction[] {
  if (!symbols?.length) return [];
  const msg = diagnostic.message;
  const nameMatch =
    /Cannot find name '([A-Za-z_$][\w$]*)'/.exec(msg) ??
    /Cannot find name "([A-Za-z_$][\w$]*)"/.exec(msg);
  const name =
    nameMatch?.[1] ??
    /has no exported member ['"]([A-Za-z_$][\w$]*)['"]/.exec(msg)?.[1] ??
    '';
  if (!name) return [];
  const target = findExportSymbol(symbols, name, path);
  if (!target || target.path === path) return [];
  const spec = relativeImportSpecifier(path, target.path);
  const lines = source.split(/\r?\n/);
  const imports = parseImports(lines);
  // 已经 import 过同名标识符就不重复添加
  if (
    imports.some(
      (stmt) =>
        stmt.module === spec ||
        stmt.module.replace(/\.vue$/, '') === spec.replace(/\.vue$/, ''),
    )
  ) {
    return [];
  }
  const point = importInsertionPoint(lines, imports, path);
  const importLine = `${point.indent}import { ${name} } from '${spec}';`;
  return [
    {
      title: `Import '${name}' from '${spec}'`,
      isPreferred: true,
      edits: [
        {
          startLineNumber: point.line,
          startColumn: 1,
          endLineNumber: point.line,
          endColumn: 1,
          text: `${importLine}\n`,
        },
      ],
    },
  ];
}

function typoFixActions(
  source: string,
  diagnostic: QuickFixDiagnostic,
): QuickFixAction[] {
  const suggestion = /Did you mean ['"]([^'"]+)['"]\?/.exec(
    diagnostic.message,
  )?.[1];
  if (!suggestion) return [];
  const lines = source.split(/\r?\n/);
  const line = lines[diagnostic.startLineNumber - 1] ?? '';
  let startColumn = diagnostic.startColumn;
  let endColumn = diagnostic.endColumn;
  const token = line.slice(
    startColumn - 1,
    Math.max(startColumn - 1, endColumn - 1),
  );
  const wordMatch = /^[A-Za-z_$][\w$]*/.exec(token);
  if (!wordMatch) {
    // 范围可能只框了部分，按位置向外找完整标识符
    const before = /[A-Za-z_$][\w$]*$/.exec(line.slice(0, startColumn - 1));
    const after = /^[A-Za-z_$][\w$]*/.exec(line.slice(startColumn - 1));
    if (!before && !after) return [];
    startColumn -= before?.[0]?.length ?? 0;
    endColumn =
      startColumn + (before?.[0]?.length ?? 0) + (after?.[0]?.length ?? 0);
  } else {
    endColumn = startColumn + wordMatch[0].length;
  }
  return [
    {
      title: `Change to '${suggestion}'`,
      isPreferred: true,
      edits: [
        {
          startLineNumber: diagnostic.startLineNumber,
          startColumn,
          endLineNumber: diagnostic.startLineNumber,
          endColumn,
          text: suggestion,
        },
      ],
    },
  ];
}

/** 根据光标周边诊断计算可用的快速修复动作 */
export function computeQuickFixActions(input: QuickFixInput): QuickFixAction[] {
  const { source, path, diagnostics, language } = input;
  if (!JS_LANGUAGES.has(language)) return [];
  const actions: QuickFixAction[] = [];
  const seen = new Set<string>();
  for (const diagnostic of diagnostics) {
    const batch = [
      ...removeUnusedImportActions(source, diagnostic),
      ...missingImportActions(source, path, diagnostic, input.symbols),
      ...typoFixActions(source, diagnostic),
    ];
    for (const action of batch) {
      if (seen.has(action.title)) continue;
      seen.add(action.title);
      actions.push(action);
    }
  }
  return actions;
}
