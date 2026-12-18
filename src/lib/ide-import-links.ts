/**
 * 相对路径 import 链接：鼠标移到 `import X from './foo.vue'` 的路径上时加下划线，
 * 点击直接在当前 IDE 打开目标文件（无需按 Ctrl）。支持 `./`、`../`、`@/`、`~/`，
 * 自动补齐常见扩展名与 `/index.*`，目标必须真实存在于工作区。
 */
import * as monaco from 'monaco-editor';

import { webIdeStat } from '@/services/cmds';

import {
  getIdeWorkspaceRoot,
  ideModelPath,
  openIdeFile,
} from './ide-workspace-context';

export type ImportSpecifierHit = {
  specifier: string;
  /** 字符串内容（不含引号）起止列，1-based，end 为最后一个字符后一列 */
  start: number;
  end: number;
};

const SPECIFIER_PATTERN =
  /(?<![.\w$])(?:from|import|require)\s*\(?\s*(['"])([^'"\n]+)\1/g;

/** 从一行文本与 0-based 光标列里找出鼠标所在的 import/require 路径字符串 */
export function findImportSpecifierAtLine(
  line: string,
  column0: number,
): ImportSpecifierHit | null {
  for (const match of line.matchAll(SPECIFIER_PATTERN)) {
    const quote = match[1]!;
    const specifier = match[2]!;
    const start = (match.index ?? 0) + match[0].indexOf(quote) + 1;
    const end = start + specifier.length;
    if (column0 >= start && column0 <= end) {
      return { specifier, start: start + 1, end: end + 1 };
    }
  }
  return null;
}

export function isLocalImportSpecifier(specifier: string): boolean {
  return (
    specifier.startsWith('./') ||
    specifier.startsWith('../') ||
    specifier.startsWith('@/') ||
    specifier.startsWith('~/')
  );
}

const CANDIDATE_EXTENSIONS = [
  '',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.vue',
  '.mjs',
  '.cjs',
  '.json',
  '.d.ts',
];

function normalizePath(input: string): string {
  const windows = /^[A-Za-z]:/.test(input);
  const unified = input.replace(/\\/g, '/');
  let prefix = '';
  let rest = unified;
  if (/^[A-Za-z]:\//.test(unified)) {
    prefix = unified.slice(0, 2);
    rest = unified.slice(2);
  }
  const parts: string[] = [];
  for (const segment of rest.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') {
      parts.pop();
      continue;
    }
    parts.push(segment);
  }
  const normalized = `${prefix}/${parts.join('/')}`;
  return windows ? normalized.replace(/\//g, '\\') : normalized;
}

function dirnameOf(path: string): string {
  const normalized = path.replace(/\\/g, '/');
  const index = normalized.lastIndexOf('/');
  if (index < 0) return '';
  const dir = normalized.slice(0, index);
  return path.includes('\\') && !path.includes('/')
    ? dir.replace(/\//g, '\\')
    : dir;
}

function withExtCandidates(base: string): string[] {
  const out: string[] = [];
  const add = (value: string) => {
    if (value && !out.includes(value)) out.push(value);
  };
  for (const ext of CANDIDATE_EXTENSIONS) add(ext ? `${base}${ext}` : base);
  const separator = base.includes('\\') && !base.includes('/') ? '\\' : '/';
  const trimmedBase = base.replace(/[\\/]+$/, '');
  for (const index of [
    'index.ts',
    'index.tsx',
    'index.js',
    'index.jsx',
    'index.vue',
  ]) {
    add(`${trimmedBase}${separator}${index}`);
  }
  // TS ESM 习惯：`./foo.js` 实际文件是 foo.ts / foo.tsx
  const esm = /\.(?:mjs|cjs|js)$/.exec(base);
  if (esm) {
    const stem = base.slice(0, esm.index);
    for (const ext of ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']) {
      add(`${stem}${ext}`);
    }
  }
  return out;
}

/** 依次尝试的磁盘候选路径（纯函数，便于单测） */
export function importResolutionCandidates(
  specifier: string,
  modelPath: string,
  root: string,
): string[] {
  if (!isLocalImportSpecifier(specifier) || !modelPath || !root) return [];
  const candidates: string[] = [];
  const add = (base: string) => {
    for (const candidate of withExtCandidates(base)) {
      if (!candidates.includes(candidate)) candidates.push(candidate);
    }
  };
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    add(
      normalizePath(`${dirnameOf(modelPath).replace(/\\/g, '/')}/${specifier}`),
    );
    return candidates;
  }
  const rest = specifier.slice(2);
  const rootTrimmed = root.replace(/[\\/]+$/, '');
  // Vue 项目 @ -> src，Next 等项目 @ -> 根目录：都试一次
  add(normalizePath(`${rootTrimmed}/src/${rest}`));
  add(normalizePath(`${rootTrimmed}/${rest}`));
  return candidates;
}

type ResolveCacheEntry = { at: number; path: string | null };
const resolveCache = new Map<string, ResolveCacheEntry>();
const RESOLVE_TTL_MS = 8_000;

export async function resolveImportTarget(
  modelPath: string,
  root: string,
  specifier: string,
): Promise<string | null> {
  if (!isLocalImportSpecifier(specifier)) return null;
  const key = `${root}|${modelPath}|${specifier}`;
  const cached = resolveCache.get(key);
  if (cached && Date.now() - cached.at < RESOLVE_TTL_MS) return cached.path;
  let found: string | null = null;
  for (const candidate of importResolutionCandidates(
    specifier,
    modelPath,
    root,
  )) {
    try {
      const stat = await webIdeStat(candidate);
      if (stat && !stat.isDir) {
        found = candidate;
        break;
      }
    } catch {
      // 不存在继续试下一个
    }
  }
  resolveCache.set(key, { at: Date.now(), path: found });
  if (resolveCache.size > 200) {
    const oldest = resolveCache.keys().next().value;
    if (oldest) resolveCache.delete(oldest);
  }
  return found;
}

type HoveredLink = {
  path: string;
  line: number;
  start: number;
  end: number;
};

/** 给编辑器挂上 import 路径悬停下划线 + 点击跳转 */
export function attachIdeImportLinks(
  editor: monaco.editor.IStandaloneCodeEditor,
): monaco.IDisposable {
  const decorations = editor.createDecorationsCollection([]);
  let hovered: HoveredLink | null = null;
  let activeKey = '';
  let sequence = 0;
  let moveTimer: ReturnType<typeof setTimeout> | null = null;
  let pending: { line: number; column: number } | null = null;

  const clear = () => {
    decorations.clear();
    hovered = null;
    activeKey = '';
  };

  const applyHover = (line: number, column: number) => {
    const model = editor.getModel();
    if (!model || model.isDisposed()) {
      clear();
      return;
    }
    const hit = findImportSpecifierAtLine(
      model.getLineContent(line),
      column - 1,
    );
    if (!hit || !isLocalImportSpecifier(hit.specifier)) {
      if (activeKey) {
        sequence += 1;
        clear();
      }
      return;
    }
    const key = `${model.uri.toString()}|${line}|${hit.start}|${hit.end}`;
    if (key === activeKey) return;
    activeKey = key;
    hovered = null;
    decorations.clear();
    const filePath = ideModelPath(model);
    const root = getIdeWorkspaceRoot();
    if (!filePath || !root) return;
    const token = ++sequence;
    void resolveImportTarget(filePath, root, hit.specifier).then((target) => {
      if (token !== sequence || !target) return;
      if (editor.getModel() !== model || model.isDisposed()) return;
      decorations.set([
        {
          range: new monaco.Range(line, hit.start, line, hit.end),
          options: {
            inlineClassName: 'nvmd-ide-import-link',
            hoverMessage: { value: target },
          },
        },
      ]);
      hovered = { path: target, line, start: hit.start, end: hit.end };
    });
  };

  const moveSub = editor.onMouseMove((event) => {
    const position = event.target?.position;
    if (!position) {
      if (activeKey) {
        sequence += 1;
        clear();
      }
      return;
    }
    pending = { line: position.lineNumber, column: position.column };
    if (moveTimer) return;
    moveTimer = setTimeout(() => {
      moveTimer = null;
      if (pending) applyHover(pending.line, pending.column);
    }, 40);
  });

  const downSub = editor.onMouseDown((event) => {
    if (!event.event.leftButton) return;
    if (event.event.ctrlKey || event.event.metaKey || event.event.altKey)
      return;
    const link = hovered;
    if (!link) return;
    const position = event.target?.position;
    if (
      !position ||
      position.lineNumber !== link.line ||
      position.column < link.start ||
      position.column > link.end
    ) {
      return;
    }
    event.event.preventDefault();
    event.event.stopPropagation();
    sequence += 1;
    const target = link.path;
    clear();
    void openIdeFile(target);
  });

  const modelSub = editor.onDidChangeModel(() => {
    sequence += 1;
    clear();
  });
  const leaveSub = editor.onMouseLeave(() => {
    sequence += 1;
    clear();
  });
  const contentSub = editor.onDidChangeModelContent(() => {
    if (!activeKey) return;
    sequence += 1;
    clear();
  });

  return {
    dispose() {
      if (moveTimer) clearTimeout(moveTimer);
      moveTimer = null;
      sequence += 1;
      clear();
      moveSub.dispose();
      downSub.dispose();
      modelSub.dispose();
      leaveSub.dispose();
      contentSub.dispose();
    },
  };
}
