/**
 * Vue SFC 的快速修复（Ctrl+. / 灯泡）：
 * 1. 移除未使用的导入（单条 import 或整个文件全部）；
 * 2. 为缺失的标识符补全项目内的导入（在项目里搜同名导出，生成相对路径 import）。
 * 依赖 TS/工程搜索的命令都是用户主动触发（Invoke 或已有 TS 2304 诊断）时才发起，避免灯泡轮询时扫项目。
 */
import i18n from 'i18next';
import * as monaco from 'monaco-editor';

import { webIdeRead, webIdeSearch } from '@/services/cmds';

import {
  buildAddImportEdit,
  combineBlockEdits,
  exportsNamed,
  findUnusedImportFixes,
  hasDefaultExport,
  parseScriptImports,
  relativeImportSpecifier,
  type TextEditRange,
} from './ide-vue-imports';
import { getVueScriptBlock } from './ide-vue-script';
import { getIdeWorkspaceRoot, ideModelPath } from './ide-workspace-context';

let disposable: monaco.IDisposable | null = null;

const CODE_EXTENSIONS = ['.vue', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'];
const SKIP_WORDS = new Set([
  'const',
  'let',
  'var',
  'function',
  'class',
  'interface',
  'type',
  'enum',
  'import',
  'export',
  'from',
  'default',
  'return',
  'if',
  'else',
  'for',
  'while',
  'switch',
  'case',
  'break',
  'continue',
  'new',
  'this',
  'super',
  'typeof',
  'instanceof',
  'void',
  'delete',
  'try',
  'catch',
  'finally',
  'throw',
  'await',
  'async',
  'true',
  'false',
  'null',
  'undefined',
  'number',
  'string',
  'boolean',
  'object',
  'any',
  'unknown',
  'never',
]);

function isCodeFile(path: string): boolean {
  const lower = path.toLowerCase();
  return CODE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function emptyList(): monaco.languages.CodeActionList {
  return { actions: [], dispose() {} };
}

function blockRange(
  model: monaco.editor.ITextModel,
  blockStart: number,
  edit: TextEditRange,
): monaco.Range {
  const from = model.getPositionAt(blockStart + edit.start);
  const to = model.getPositionAt(blockStart + edit.end);
  return new monaco.Range(
    from.lineNumber,
    from.column,
    to.lineNumber,
    to.column,
  );
}

function editAction(
  title: string,
  model: monaco.editor.ITextModel,
  range: monaco.Range,
  text: string,
  isPreferred = false,
): monaco.languages.CodeAction {
  return {
    title,
    kind: 'quickfix',
    isPreferred,
    edit: {
      edits: [
        {
          resource: model.uri,
          versionId: model.getVersionId(),
          textEdit: { range, text },
        },
      ],
    },
  };
}

type ImportCandidate = {
  path: string;
  specifier: string;
  kind: 'named' | 'default';
};

const candidateCache = new Map<string, Promise<ImportCandidate[]>>();

async function findMissingImportCandidates(
  root: string,
  name: string,
  currentPath: string,
): Promise<ImportCandidate[]> {
  if (!root || !currentPath) return [];
  const key = `${root}|${currentPath}|${name}`;
  const cached = candidateCache.get(key);
  if (cached) return cached;
  const task = (async () => {
    const results: ImportCandidate[] = [];
    const seen = new Set<string>();
    const push = (path: string, kind: ImportCandidate['kind']) => {
      if (path === currentPath || seen.has(path)) return;
      const specifier = relativeImportSpecifier(currentPath, path);
      if (!specifier) return;
      seen.add(path);
      results.push({ path, specifier, kind });
    };
    const [contentHits, fileHits] = await Promise.all([
      webIdeSearch(root, name, true).catch(() => []),
      webIdeSearch(root, name, false).catch(() => []),
    ]);
    // 1) 文件名与标识符同名（Vue 组件默认导入、组件同名导出）
    for (const hit of fileHits) {
      if (!isCodeFile(hit.path)) continue;
      const base = (hit.path.split(/[\\/]/).pop() ?? '').replace(
        /\.[^.]+$/,
        '',
      );
      if (base !== name) continue;
      if (hit.path.toLowerCase().endsWith('.vue')) {
        push(hit.path, 'default');
        continue;
      }
      try {
        const text = await webIdeRead(hit.path);
        if (hasDefaultExport(text)) push(hit.path, 'default');
        else if (exportsNamed(text, name)) push(hit.path, 'named');
      } catch {
        // 读不到就跳过该候选
      }
    }
    // 2) 内容里声明了同名具名导出
    const contentPaths: string[] = [];
    for (const hit of contentHits) {
      if (!isCodeFile(hit.path)) continue;
      if (!hit.preview || !/\bexport\b/.test(hit.preview)) continue;
      if (!contentPaths.includes(hit.path)) contentPaths.push(hit.path);
      if (contentPaths.length >= 12) break;
    }
    for (const path of contentPaths) {
      if (seen.has(path)) continue;
      try {
        const text = await webIdeRead(path);
        if (exportsNamed(text, name)) push(path, 'named');
      } catch {
        // 忽略不可读文件
      }
    }
    return results.slice(0, 5);
  })();
  candidateCache.set(key, task);
  if (candidateCache.size > 240) {
    const oldest = candidateCache.keys().next().value;
    if (oldest !== undefined) candidateCache.delete(oldest);
  }
  const list = await task;
  return list;
}

function isDeclaredInScript(blockText: string, name: string): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(
    `\\b(?:const|let|var|function|class|interface|type|enum)\\s+${escaped}(?![A-Za-z0-9_$])`,
  ).test(blockText);
}

function namesFromMarkers(
  context: monaco.languages.CodeActionContext,
): string[] {
  const names: string[] = [];
  for (const marker of context.markers) {
    const match = /Cannot find name '([^']+)'/.exec(marker.message);
    if (match?.[1] && !names.includes(match[1])) names.push(match[1]);
  }
  return names;
}

const provider: monaco.languages.CodeActionProvider = {
  async provideCodeActions(model, range, context) {
    if (model.isDisposed() || model.getLanguageId() !== 'vue') {
      return emptyList();
    }
    // monaco 0.58 的公开 API 没有 CodeActionKind 类，只按字符串 kind 过滤
    if (context.only && !context.only.startsWith('quickfix')) {
      return emptyList();
    }
    const block = getVueScriptBlock(model);
    if (!block) return emptyList();
    const actions: monaco.languages.CodeAction[] = [];
    const value = model.getValue();
    const imports = parseScriptImports(block.text);
    const fixes = findUnusedImportFixes(value, block.start, block.text);
    const selFrom = model.getOffsetAt(range.getStartPosition());
    const selTo = model.getOffsetAt(range.getEndPosition());

    // 1) 光标所在 import 的未使用绑定
    for (const fix of fixes) {
      const stmtFrom = block.start + fix.statement.start;
      const stmtTo = block.start + fix.statement.end;
      if (selTo < stmtFrom || selFrom > stmtTo) continue;
      actions.push(
        editAction(
          i18n.t('WebIde-QuickFix-RemoveImport', {
            name: fix.names.join(', '),
          }),
          model,
          blockRange(model, block.start, fix.edit),
          fix.edit.newText,
          fix.names.length === 1,
        ),
      );
    }
    // 2) 移除全部未使用的导入
    if (fixes.length) {
      const total = fixes.reduce((sum, fix) => sum + fix.names.length, 0);
      const combined = combineBlockEdits(
        block.text,
        fixes.map((fix) => fix.edit),
      );
      if (combined) {
        actions.push(
          editAction(
            i18n.t('WebIde-QuickFix-RemoveAllUnused', { count: total }),
            model,
            blockRange(model, block.start, combined),
            combined.newText,
          ),
        );
      }
    }

    // 3) 为缺失的标识符补全导入（只在用户主动触发或有缺失名称诊断时搜项目）
    const cursorPosition = range.getStartPosition();
    const cursorOffset = model.getOffsetAt(cursorPosition);
    if (
      cursorOffset > block.start &&
      cursorOffset < block.end &&
      !model.isDisposed()
    ) {
      const triggerInvoke =
        context.trigger === monaco.languages.CodeActionTriggerType.Invoke;
      const markerNames = namesFromMarkers(context);
      if (!triggerInvoke && !markerNames.length) {
        return { actions, dispose() {} };
      }
      const names: string[] = [...markerNames];
      const word = model.getWordAtPosition(cursorPosition);
      if (word?.word && !names.includes(word.word)) {
        const wordStartOffset = model.getOffsetAt({
          lineNumber: cursorPosition.lineNumber,
          column: word.startColumn,
        });
        // 属性访问（obj.foo）不当作缺失导入
        if (value[wordStartOffset - 1] !== '.') names.push(word.word);
      }
      const root = getIdeWorkspaceRoot();
      const currentPath = ideModelPath(model) ?? '';
      const importedNames = new Set(
        imports.flatMap((item) => item.bindings.map((binding) => binding.name)),
      );
      for (const rawName of names) {
        const name = rawName.trim();
        if (!name || SKIP_WORDS.has(name)) continue;
        if (!/^[A-Za-z_$][\w$]*$/.test(name)) continue;
        if (importedNames.has(name)) continue;
        if (isDeclaredInScript(block.text, name)) continue;
        const candidates = await findMissingImportCandidates(
          root,
          name,
          currentPath,
        );
        if (model.isDisposed()) return { actions, dispose() {} };
        let first = true;
        for (const candidate of candidates) {
          const edit = buildAddImportEdit(
            block.text,
            imports,
            name,
            candidate.specifier,
          );
          actions.push(
            editAction(
              i18n.t('WebIde-QuickFix-AddImport', {
                name,
                source: candidate.specifier,
              }),
              model,
              blockRange(model, block.start, edit),
              edit.newText,
              first,
            ),
          );
          first = false;
        }
      }
    }
    return { actions, dispose() {} };
  },
};

export function installIdeVueQuickFix() {
  if (disposable) return;
  disposable = monaco.languages.registerCodeActionProvider('vue', provider, {
    providedCodeActionKinds: ['quickfix'],
  });
}

export function uninstallIdeVueQuickFix() {
  disposable?.dispose();
  disposable = null;
  candidateCache.clear();
}
