/**
 * 网页 IDE 工作区上下文：给不持有 React 状态的 Monaco 能力模块（路径补全 / Git Blame）
 * 提供当前工作区根目录与「model → 磁盘路径」映射。
 */
import type * as MonacoNs from 'monaco-editor';

import type { IdeWorkspaceSymbol } from './ide-symbols';

let workspaceRoot = '';
type SymbolsProvider = () =>
  | Promise<readonly IdeWorkspaceSymbol[]>
  | readonly IdeWorkspaceSymbol[];
let symbolsProvider: SymbolsProvider | null = null;

/** 工作区提供全局符号索引（Quick Fix 补全缺失 import 用） */
export function setIdeSymbolsProvider(provider: SymbolsProvider | null) {
  symbolsProvider = provider;
}

export async function getIdeWorkspaceSymbols(): Promise<
  readonly IdeWorkspaceSymbol[]
> {
  if (!symbolsProvider) return [];
  try {
    const list = await symbolsProvider();
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
const modelPaths = new WeakMap<object, string>();
type FileOpener = (path: string) => void | Promise<void>;
let fileOpener: FileOpener | null = null;

/** 工作区打开指定磁盘文件（相对路径 import 点击跳转用） */
export function setIdeFileOpener(opener: FileOpener | null) {
  fileOpener = opener;
}

export function openIdeFile(path: string) {
  return fileOpener?.(path);
}

export function setIdeWorkspaceRoot(root: string) {
  workspaceRoot = root;
}

export function getIdeWorkspaceRoot(): string {
  return workspaceRoot;
}

/** 打开 / 重命名文件时登记 model 对应的真实磁盘路径，避免 URI.fsPath 改写盘符大小写 */
export function registerIdeModelPath(
  model: MonacoNs.editor.ITextModel,
  path: string,
) {
  modelPaths.set(model, path);
}

export function unregisterIdeModelPath(model: MonacoNs.editor.ITextModel) {
  modelPaths.delete(model);
}

function isWindowsPath(path: string) {
  return /^[A-Za-z]:/.test(path) || path.includes('\\');
}

/** 把 Monaco file URI 还原成磁盘路径（保底用；正常走 registerIdeModelPath） */
export function pathFromUri(uri: MonacoNs.Uri): string {
  const raw = uri.path || '';
  let path = raw;
  if (/^\/[A-Za-z]:\//.test(path) || /^\/[A-Za-z]:$/.test(path)) {
    path = path.slice(1);
  }
  try {
    path = decodeURIComponent(path);
  } catch {
    // 非法转义保留原样
  }
  const windows =
    isWindowsPath(path) ||
    (typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent));
  if (windows) return path.replace(/\//g, '\\');
  return path;
}

export function ideModelPath(
  model: MonacoNs.editor.ITextModel | null,
): string | null {
  if (!model) return null;
  const known = modelPaths.get(model);
  if (known) return known;
  const uri = model.uri;
  if (!uri || uri.scheme !== 'file') return null;
  return pathFromUri(uri) || null;
}
