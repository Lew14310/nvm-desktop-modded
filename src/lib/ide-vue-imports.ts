/**
 * Vue `<script>` 导入语句分析（纯字符串，不依赖 Monaco）：
 * - 解析 import 语句与绑定（default / namespace / named、含 `type` 修饰）
 * - 找出未在脚本 / 模板 / 样式中使用的导入并给出删除编辑
 * - 计算新增 import 的插入位置、相对模块路径
 */

export type VueImportBindingKind = 'default' | 'namespace' | 'named';

export type VueImportBinding = {
  /** 本地标识符名 */
  name: string;
  /** 从模块导入的名字（default 为 'default'，namespace 为 '*'） */
  imported: string;
  kind: VueImportBindingKind;
  /** 原始说明符文本（如 `foo as bar`、`type Foo`），删除其他绑定后重建语句时保留 */
  raw: string;
};

export type VueImportClause = {
  typePrefix: string;
  defaultName?: string;
  namespaceName?: string;
  named: { imported: string; local: string; raw: string }[];
};

export type VueImport = {
  /** 整条语句在脚本块内的起止偏移（不含尾随换行） */
  start: number;
  end: number;
  source: string;
  bindings: VueImportBinding[];
  sideEffect: boolean;
  /** 子句（`import` 与 `from` 之间）的起止偏移与解析结果 */
  clauseStart: number;
  clauseEnd: number;
  clause: VueImportClause | null;
};

export type TextEditRange = { start: number; end: number; newText: string };

export type ImportFix = {
  names: string[];
  edit: TextEditRange;
  /** 所属 import 语句范围（用于判断光标是否落在该导入上） */
  statement: { start: number; end: number };
};

function isIdentPart(ch: string | undefined): boolean {
  return !!ch && /[A-Za-z0-9_$]/.test(ch);
}

function skipTrivia(text: string, index: number): number {
  let i = index;
  while (i < text.length) {
    const ch = text[i]!;
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      i += 1;
      continue;
    }
    if (ch === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) {
        i += 1;
      }
      i = Math.min(text.length, i + 2);
      continue;
    }
    break;
  }
  return i;
}

/** import 语句结束位置（`;` 之后或感知引号 / 花括号跨行后的换行处） */
function findImportStatementEnd(text: string, start: number): number {
  let i = start;
  let braceDepth = 0;
  let quote: string | null = null;
  let sawQuote = false;
  while (i < text.length) {
    const ch = text[i]!;
    const next = text[i + 1];
    if (quote) {
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '/') {
      if (braceDepth === 0 && sawQuote) return i;
      while (i < text.length && text[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) {
        i += 1;
      }
      i = Math.min(text.length, i + 2);
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      sawQuote = true;
      i += 1;
      continue;
    }
    if (ch === '{') {
      braceDepth += 1;
      i += 1;
      continue;
    }
    if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
      i += 1;
      continue;
    }
    if (ch === ';' && braceDepth === 0) return i + 1;
    if (ch === '\n' && braceDepth === 0 && sawQuote) return i;
    i += 1;
  }
  return text.length;
}

function parseClauseText(clauseText: string): VueImportClause | null {
  let rest = clauseText.trim();
  if (!rest) return null;
  let typePrefix = '';
  if (/^type\s+/.test(rest)) {
    typePrefix = 'type ';
    rest = rest.slice(5).trim();
  }
  const clause: VueImportClause = { typePrefix, named: [] };
  if (!rest) return null;
  const nsOnly = /^\*\s+as\s+([A-Za-z_$][\w$]*)$/.exec(rest);
  if (nsOnly) {
    clause.namespaceName = nsOnly[1];
    return clause;
  }
  const braceStart = rest.indexOf('{');
  if (braceStart >= 0) {
    const braceEnd = rest.lastIndexOf('}');
    if (braceEnd < braceStart) return null;
    const head = rest.slice(0, braceStart).trim().replace(/,\s*$/, '').trim();
    if (head) {
      const ns = /^\*\s+as\s+([A-Za-z_$][\w$]*)$/.exec(head);
      if (ns) {
        clause.namespaceName = ns[1];
      } else {
        const def = /^([A-Za-z_$][\w$]*)$/.exec(head);
        if (!def) return null;
        clause.defaultName = def[1];
      }
    }
    const inside = rest.slice(braceStart + 1, braceEnd);
    for (const rawSpec of inside.split(',')) {
      const spec = rawSpec.trim();
      if (!spec) continue;
      let body = spec;
      if (/^type\s+/.test(body)) body = body.replace(/^type\s+/, '').trim();
      const asMatch = /^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/.exec(
        body,
      );
      if (asMatch) {
        clause.named.push({
          imported: asMatch[1]!,
          local: asMatch[2]!,
          raw: spec,
        });
        continue;
      }
      const plain = /^([A-Za-z_$][\w$]*)$/.exec(body);
      if (plain) {
        clause.named.push({ imported: plain[1]!, local: plain[1]!, raw: spec });
        continue;
      }
      return null;
    }
    return clause;
  }
  const combo = /^([A-Za-z_$][\w$]*)\s*,\s*\*\s+as\s+([A-Za-z_$][\w$]*)$/.exec(
    rest,
  );
  if (combo) {
    clause.defaultName = combo[1];
    clause.namespaceName = combo[2];
    return clause;
  }
  const defaultOnly = /^([A-Za-z_$][\w$]*)$/.exec(rest);
  if (defaultOnly) {
    clause.defaultName = defaultOnly[1];
    return clause;
  }
  return null;
}

function bindingsOf(clause: VueImportClause): VueImportBinding[] {
  const bindings: VueImportBinding[] = [];
  if (clause.defaultName) {
    bindings.push({
      name: clause.defaultName,
      imported: 'default',
      kind: 'default',
      raw: clause.defaultName,
    });
  }
  if (clause.namespaceName) {
    bindings.push({
      name: clause.namespaceName,
      imported: '*',
      kind: 'namespace',
      raw: `* as ${clause.namespaceName}`,
    });
  }
  for (const item of clause.named) {
    bindings.push({
      name: item.local,
      imported: item.imported,
      kind: 'named',
      raw: item.raw,
    });
  }
  return bindings;
}

function parseImportAt(text: string, start: number): VueImport | null {
  const end = findImportStatementEnd(text, start);
  let trimmedEnd = end;
  while (trimmedEnd > start && /\s/.test(text[trimmedEnd - 1]!))
    trimmedEnd -= 1;
  const raw = text.slice(start, trimmedEnd);
  const side = /^import\s*(['"])([^'"\n]+)\1\s*;?$/.exec(raw);
  if (side) {
    return {
      start,
      end: trimmedEnd,
      source: side[2]!,
      bindings: [],
      sideEffect: true,
      clauseStart: start,
      clauseEnd: start,
      clause: null,
    };
  }
  const fromMatch = /(?:^|\s)from\s*(['"])([^'"\n]+)\1\s*;?\s*$/.exec(raw);
  if (!fromMatch) return null;
  const source = fromMatch[2]!;
  const fromIndex = start + fromMatch.index + fromMatch[0].indexOf('from');
  const clauseStart = skipTrivia(text, start + 'import'.length);
  let clauseEnd = fromIndex;
  while (clauseEnd > clauseStart && /\s/.test(text[clauseEnd - 1]!))
    clauseEnd -= 1;
  const clauseText = text.slice(clauseStart, clauseEnd);
  const clause = parseClauseText(clauseText);
  if (!clause) return null;
  return {
    start,
    end: trimmedEnd,
    source,
    bindings: bindingsOf(clause),
    sideEffect: false,
    clauseStart,
    clauseEnd,
    clause,
  };
}

/** 扫描脚本块里所有静态 import 语句（跳过注释与字符串；忽略动态 import() / import.meta） */
export function parseScriptImports(blockText: string): VueImport[] {
  const imports: VueImport[] = [];
  let i = 0;
  while (i < blockText.length) {
    const ch = blockText[i]!;
    if (ch === '/' && blockText[i + 1] === '/') {
      while (i < blockText.length && blockText[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && blockText[i + 1] === '*') {
      i += 2;
      while (
        i < blockText.length &&
        !(blockText[i] === '*' && blockText[i + 1] === '/')
      ) {
        i += 1;
      }
      i = Math.min(blockText.length, i + 2);
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      i += 1;
      while (i < blockText.length) {
        const cur = blockText[i]!;
        if (cur === '\\') {
          i += 2;
          continue;
        }
        if (cur === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    if (
      ch === 'i' &&
      blockText.startsWith('import', i) &&
      !isIdentPart(blockText[i - 1]) &&
      !isIdentPart(blockText[i + 6])
    ) {
      const parsed = parseImportAt(blockText, i);
      if (parsed) {
        imports.push(parsed);
        i = Math.max(parsed.end, i + 1);
        if (blockText[i] === '\n') i += 1;
        continue;
      }
    }
    i += 1;
  }
  return imports;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWordUsage(text: string, name: string): boolean {
  const pattern = new RegExp(
    `(^|[^A-Za-z0-9_$])${escapeRegExp(name)}(?![A-Za-z0-9_$])`,
  );
  return pattern.test(text);
}

/** 去掉 import 语句（保留换行和字符偏移）后的全文，用于判断标识符是否被使用 */
function maskImportStatements(
  sfcText: string,
  blockStart: number,
  imports: VueImport[],
): string {
  const chars = sfcText.split('');
  for (const item of imports) {
    const from = blockStart + item.start;
    const to = blockStart + item.end;
    for (let i = from; i < to && i < chars.length; i += 1) {
      if (chars[i] !== '\n' && chars[i] !== '\r') chars[i] = ' ';
    }
  }
  return chars.join('');
}

function statementRemovalEdit(
  blockText: string,
  start: number,
  end: number,
): TextEditRange {
  let lineStart = blockText.lastIndexOf('\n', start - 1) + 1;
  if (blockText.slice(lineStart, start).trim() !== '') lineStart = start;
  let lineEnd = blockText.indexOf('\n', end);
  if (lineEnd < 0) lineEnd = blockText.length;
  else lineEnd += 1;
  return { start: lineStart, end: lineEnd, newText: '' };
}

function rebuildClause(
  clause: VueImportClause,
  keep: VueImportBinding[],
): string {
  const parts: string[] = [];
  if (
    clause.defaultName &&
    keep.some(
      (item) => item.kind === 'default' && item.name === clause.defaultName,
    )
  ) {
    parts.push(clause.defaultName);
  }
  if (
    clause.namespaceName &&
    keep.some(
      (item) => item.kind === 'namespace' && item.name === clause.namespaceName,
    )
  ) {
    parts.push(`* as ${clause.namespaceName}`);
  }
  const named = clause.named.filter((item) =>
    keep.some(
      (binding) =>
        binding.kind === 'named' &&
        binding.imported === item.imported &&
        binding.name === item.local,
    ),
  );
  if (named.length)
    parts.push(`{ ${named.map((item) => item.raw).join(', ')} }`);
  return `${clause.typePrefix}${parts.join(', ')}`.trim();
}

/**
 * 找出脚本里未使用的导入绑定：每个 import 语句合并成一条编辑（删整行或删子句里的绑定）。
 * 标识符在模板 / 样式 / 脚本其它地方出现都算使用（组件名在模板里 `<Foo />` 也算）。
 */
export function findUnusedImportFixes(
  sfcText: string,
  blockStart: number,
  blockText: string,
): ImportFix[] {
  const imports = parseScriptImports(blockText);
  if (!imports.length) return [];
  const masked = maskImportStatements(sfcText, blockStart, imports);
  const fixes: ImportFix[] = [];
  for (const item of imports) {
    if (!item.bindings.length || !item.clause) continue;
    const unused = item.bindings.filter(
      (binding) => !hasWordUsage(masked, binding.name),
    );
    if (!unused.length) continue;
    if (unused.length === item.bindings.length) {
      fixes.push({
        names: unused.map((binding) => binding.name),
        edit: statementRemovalEdit(blockText, item.start, item.end),
        statement: { start: item.start, end: item.end },
      });
      continue;
    }
    const keep = item.bindings.filter((binding) => !unused.includes(binding));
    const clause = rebuildClause(item.clause, keep);
    if (!clause) continue;
    fixes.push({
      names: unused.map((binding) => binding.name),
      edit: { start: item.clauseStart, end: item.clauseEnd, newText: clause },
      statement: { start: item.start, end: item.end },
    });
  }
  return fixes;
}

/** 把多条互不重叠的编辑合成一条整块替换（用于「移除全部未使用的导入」） */
export function combineBlockEdits(
  blockText: string,
  edits: TextEditRange[],
): TextEditRange | null {
  if (!edits.length) return null;
  const sorted = [...edits].sort((a, b) => b.start - a.start);
  let text = blockText;
  for (const edit of sorted) {
    text = text.slice(0, edit.start) + edit.newText + text.slice(edit.end);
  }
  if (text === blockText) return null;
  return { start: 0, end: blockText.length, newText: text };
}

/** 新增 `import { name } from 'specifier';` 的编辑位置：已有导入跟最后一条之后，否则插到脚本块开头 */
export function buildAddImportEdit(
  blockText: string,
  imports: VueImport[],
  name: string,
  specifier: string,
): TextEditRange {
  const statement = `import { ${name} } from '${specifier}';`;
  if (imports.length) {
    const last = imports.reduce((latest, item) =>
      item.end > latest.end ? item : latest,
    );
    const lineStart = blockText.lastIndexOf('\n', last.start - 1) + 1;
    const prefix = blockText.slice(lineStart, last.start);
    const indent = /^[ \t]*$/.test(prefix) ? prefix : '';
    return {
      start: last.end,
      end: last.end,
      newText: `\n${indent}${statement}`,
    };
  }
  const newline = blockText.indexOf('\n');
  if (newline >= 0) {
    return {
      start: newline + 1,
      end: newline + 1,
      newText: `${statement}\n`,
    };
  }
  return {
    start: blockText.length,
    end: blockText.length,
    newText: `\n${statement}`,
  };
}

const STRIP_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'];

function splitPath(path: string): string[] {
  return path
    .replace(/\\/g, '/')
    .replace(/\/+$/, '')
    .split('/')
    .filter((segment, index) => segment.length > 0 || index === 0);
}

/** 从 fromFile 所在目录指向 toFile 的相对模块路径（去掉 .ts/.js 后缀与 /index；保留 .vue） */
export function relativeImportSpecifier(
  fromFile: string,
  toFile: string,
): string {
  const fromParts = splitPath(fromFile);
  const toParts = splitPath(toFile);
  const fromDir = fromParts.slice(0, -1);
  const toName = toParts[toParts.length - 1] ?? '';
  const toDir = toParts.slice(0, -1);
  let common = 0;
  while (
    common < fromDir.length &&
    common < toDir.length &&
    fromDir[common]!.toLowerCase() === toDir[common]!.toLowerCase()
  ) {
    common += 1;
  }
  const ups = fromDir.length - common;
  let segments = [
    ...Array.from({ length: ups }, () => '..'),
    ...toDir.slice(common),
    toName,
  ];
  let specifier = segments.join('/');
  if (ups === 0) specifier = `./${specifier}`;
  for (const ext of STRIP_EXTENSIONS) {
    if (specifier.toLowerCase().endsWith(ext)) {
      specifier = specifier.slice(0, -ext.length);
      break;
    }
  }
  if (specifier.endsWith('/index')) {
    specifier = specifier.slice(0, -'/index'.length);
  }
  if (specifier === '.' || specifier === './') return '.';
  segments = specifier.split('/');
  return specifier;
}

const EXPORT_DECL = (name: string) =>
  new RegExp(
    `\\bexport\\s+(?:declare\\s+)?(?:default\\s+)?(?:async\\s+)?(?:const|let|var|function\\s*\\*?|class|interface|type|enum)\\s+${escapeRegExp(name)}(?![A-Za-z0-9_$])`,
  );

const EXPORT_LIST = /\bexport\s*\{([^}]*)\}/g;

/** 判断源码里是否具名导出 name */
export function exportsNamed(source: string, name: string): boolean {
  if (EXPORT_DECL(name).test(source)) return true;
  EXPORT_LIST.lastIndex = 0;
  let match: RegExpExecArray | null = EXPORT_LIST.exec(source);
  const word = new RegExp(
    `(^|[^A-Za-z0-9_$])${escapeRegExp(name)}(?![A-Za-z0-9_$])`,
  );
  while (match) {
    for (const raw of (match[1] ?? '').split(',')) {
      const spec = raw.trim().replace(/^type\s+/, '');
      if (!spec) continue;
      const asMatch = /^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/.exec(
        spec,
      );
      const exported = asMatch ? asMatch[2]! : spec;
      if (word.test(exported)) return true;
    }
    match = EXPORT_LIST.exec(source);
  }
  return false;
}

/** 判断源码里是否有 default 导出 */
export function hasDefaultExport(source: string): boolean {
  return /\bexport\s+default\b/.test(source);
}
