/**
 * Path Intellisense：在 import / require / src / href / url() 等字符串里补全相对路径与 @/ 别名路径。
 * 触发时只读当前目录一层（webIdeList），结果限工作区内，不会越出项目根目录。
 */
import * as monaco from 'monaco-editor';

import { webIdeList, type WebIdeEntry } from '@/services/cmds';

import {
  disposeIdeProviderSlot,
  trackIdeProviderSlot,
} from './ide-provider-registry';
import { getIdeWorkspaceRoot, ideModelPath } from './ide-workspace-context';

const LANGUAGES = [
  'javascript',
  'typescript',
  'javascriptreact',
  'typescriptreact',
  'vue',
  'html',
  'css',
  'scss',
  'less',
  'json',
  'jsonc',
];

const PATH_COMPLETION_SLOT = 'completion:path';
const disposables: monaco.IDisposable[] = [];
const dirCache = new Map<string, { at: number; entries: WebIdeEntry[] }>();
const MAX_SUGGESTIONS = 80;

type StringContext = {
  /** 字符串内容在行内的起始下标（0-based），不在字符串里返回 -1 */
  start: number;
  beforeQuote: string;
};

function findStringContext(line: string, cursor: number): StringContext {
  let quote = '';
  let start = -1;
  for (let i = 0; i < cursor; i += 1) {
    const ch = line[i];
    if (quote) {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === quote) {
        quote = '';
        start = -1;
      }
    } else if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      start = i + 1;
    }
  }
  if (!quote || start < 0) return { start: -1, beforeQuote: '' };
  return { start, beforeQuote: line.slice(0, start - 1) };
}

function isPathContext(beforeQuote: string): boolean {
  const trimmed = beforeQuote.trimEnd();
  if (/(?:\bfrom|\bimport)\s*$/.test(trimmed)) return true;
  if (/\brequire\s*\(\s*$/.test(trimmed)) return true;
  if (/\b(?:src|href|poster|data|action|srcset)\s*=\s*$/.test(trimmed)) {
    return true;
  }
  if (/\b(?:url|image-set|@import|@use|@forward)\s*\(?\s*$/.test(trimmed)) {
    return true;
  }
  return false;
}

/** 归一化成 `/` 分隔的绝对路径；越出根目录的 `..` 会被抵消 */
function normalize(input: string): { path: string; windows: boolean } {
  const windows = /^[A-Za-z]:/.test(input) || input.includes('\\');
  let value = input.replace(/\\/g, '/');
  let prefix = '';
  if (/^[A-Za-z]:\//.test(value)) {
    prefix = `${value.slice(0, 2).toUpperCase()}/`;
    value = value.slice(3);
  } else if (value.startsWith('//')) {
    prefix = '//';
    value = value.slice(2);
  } else if (value.startsWith('/')) {
    prefix = '/';
    value = value.slice(1);
  }
  const parts: string[] = [];
  for (const segment of value.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') {
      parts.pop();
      continue;
    }
    parts.push(segment);
  }
  return { path: `${prefix}${parts.join('/')}`, windows };
}

function toPlatform(path: string, windows: boolean): string {
  return windows ? path.replace(/\//g, '\\') : path;
}

function isInsideRoot(root: string, target: string): boolean {
  return target === root || target.startsWith(`${root}/`);
}

function samePathKey(a: string, b: string): boolean {
  const left = a.replace(/\\/g, '/').replace(/\/+$/, '');
  const right = b.replace(/\\/g, '/').replace(/\/+$/, '');
  return (
    left === right ||
    (left.toLowerCase() === right.toLowerCase() && /^[A-Za-z]:\//.test(left))
  );
}

async function listDirectory(dir: string): Promise<WebIdeEntry[]> {
  const keys = Array.from(dirCache.keys());
  const existing = keys.find((key) => samePathKey(key, dir));
  if (existing) {
    const hit = dirCache.get(existing);
    if (hit && Date.now() - hit.at < 4000) return hit.entries;
  }
  try {
    const entries = await webIdeList(dir);
    dirCache.delete(existing ?? dir);
    dirCache.set(dir, { at: Date.now(), entries });
    if (dirCache.size > 60) {
      const oldest = dirCache.keys().next().value;
      if (oldest) dirCache.delete(oldest);
    }
    return entries;
  } catch {
    return [];
  }
}

async function providePathCompletion(
  model: monaco.editor.ITextModel,
  position: monaco.Position,
): Promise<monaco.languages.CompletionList> {
  const empty: monaco.languages.CompletionList = { suggestions: [] };
  const line = model.getLineContent(position.lineNumber);
  const cursor = position.column - 1;
  const ctx = findStringContext(line, cursor);
  if (ctx.start < 0) return empty;
  const typedRaw = line.slice(ctx.start, cursor);
  if (typedRaw.includes('\n')) return empty;
  const typed = typedRaw.replace(/\\/g, '/');
  const pathLike =
    typed.includes('/') ||
    typed.startsWith('.') ||
    typed.startsWith('@') ||
    typed.startsWith('~');
  if (!pathLike && !isPathContext(ctx.beforeQuote)) return empty;

  const filePath = ideModelPath(model);
  const rootRaw = getIdeWorkspaceRoot();
  if (!filePath || !rootRaw) return empty;
  const root = normalize(rootRaw);
  const current = normalize(filePath);
  const currentDir = current.path.slice(0, current.path.lastIndexOf('/'));
  if (!isInsideRoot(root.path, current.path)) return empty;

  const slashIndex = typed.lastIndexOf('/');
  const dirTyped = slashIndex >= 0 ? typed.slice(0, slashIndex + 1) : '';
  const base = slashIndex >= 0 ? typed.slice(slashIndex + 1) : typed;

  let dirAbs: string;
  if (/^(?:@|~|~@)\//.test(dirTyped)) {
    dirAbs = normalize(
      `${root.path}/src/${dirTyped.slice(dirTyped.indexOf('/') + 1)}`,
    ).path;
  } else if (dirTyped.startsWith('/')) {
    dirAbs = normalize(`${root.path}/${dirTyped.slice(1)}`).path;
  } else if (dirTyped.startsWith('./') || dirTyped.startsWith('../')) {
    dirAbs = normalize(`${currentDir}/${dirTyped}`).path;
  } else if (dirTyped) {
    dirAbs = normalize(`${currentDir}/${dirTyped}`).path;
  } else {
    dirAbs = currentDir;
  }
  if (!isInsideRoot(root.path, dirAbs)) return empty;

  const entries = await listDirectory(toPlatform(dirAbs, root.windows));
  const lowerBase = base.toLowerCase();
  const matched = entries
    .filter((entry) => entry.name.toLowerCase().startsWith(lowerBase))
    .sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name);
    })
    .slice(0, MAX_SUGGESTIONS);

  const startColumn = Math.max(1, position.column - base.length);
  const range = new monaco.Range(
    position.lineNumber,
    startColumn,
    position.lineNumber,
    position.column,
  );
  const suggestions: monaco.languages.CompletionItem[] = matched.map(
    (entry) => {
      const suffix = entry.isDir ? '/' : '';
      return {
        label: {
          label: `${entry.name}${suffix}`,
          description: entry.isDir ? 'folder' : 'file',
        },
        kind: entry.isDir
          ? monaco.languages.CompletionItemKind.Folder
          : monaco.languages.CompletionItemKind.File,
        insertText: `${entry.name}${suffix}`,
        filterText: `${entry.name}${suffix}`,
        sortText: `${entry.isDir ? '0' : '1'}_${entry.name.toLowerCase()}`,
        range,
      };
    },
  );
  return { suggestions };
}

export function installIdePathCompletion() {
  if (disposables.length) return;
  for (const language of LANGUAGES) {
    disposables.push(
      monaco.languages.registerCompletionItemProvider(language, {
        triggerCharacters: ['/', '.', '@', '~', "'", '"', '`', '\\'],
        provideCompletionItems(model, position) {
          return providePathCompletion(model, position);
        },
      }),
    );
  }
  trackIdeProviderSlot(PATH_COMPLETION_SLOT, disposables);
}

export function uninstallIdePathCompletion() {
  disposeIdeProviderSlot(PATH_COMPLETION_SLOT);
  disposables.length = 0;
}
