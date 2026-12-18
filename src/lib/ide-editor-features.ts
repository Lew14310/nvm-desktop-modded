/**
 * 编辑器装饰类能力注册表（Error Lens / Better Comments / Indent Rainbow / Git Blame / Auto Close Tag）。
 * 工作区创建编辑器时调用 attachIdeEditorFeatures；插件面板切换开关时调用 refreshIdeEditorFeature。
 */

import type * as MonacoNs from 'monaco-editor';

import { autoTagFeature } from './ide-auto-tag';
import { betterCommentsFeature } from './ide-better-comments';
import { errorLensFeature } from './ide-error-lens';
import { gitBlameFeature } from './ide-git-blame';
import { indentRainbowFeature } from './ide-indent-rainbow';
import { readPluginPrefs, type IdePluginId } from './ide-plugins';

type CodeEditor = MonacoNs.editor.IStandaloneCodeEditor;

export type IdeEditorFeatureContext = {
  /** 工作区根目录可能随路由切换变化，取实时值 */
  getRoot: () => string;
};

export type IdeEditorFeature = {
  id: IdePluginId;
  attach(editor: CodeEditor, ctx: IdeEditorFeatureContext): () => void;
};

const EDITOR_FEATURES: readonly IdeEditorFeature[] = [
  errorLensFeature,
  betterCommentsFeature,
  indentRainbowFeature,
  gitBlameFeature,
  autoTagFeature,
];

type Entry = {
  ctx: IdeEditorFeatureContext;
  disposers: Map<IdePluginId, () => void>;
  disposeSub: MonacoNs.IDisposable;
};

const attached = new Map<CodeEditor, Entry>();

function attachOne(
  editor: CodeEditor,
  entry: Entry,
  feature: IdeEditorFeature,
) {
  if (entry.disposers.has(feature.id)) return;
  try {
    entry.disposers.set(feature.id, feature.attach(editor, entry.ctx));
  } catch {
    // 单个装饰能力异常不影响编辑器使用
  }
}

export function attachIdeEditorFeatures(
  editor: CodeEditor,
  ctx: IdeEditorFeatureContext,
) {
  if (attached.has(editor)) return;
  const prefs = readPluginPrefs();
  const entry: Entry = {
    ctx,
    disposers: new Map(),
    disposeSub: editor.onDidDispose(() => {
      detachIdeEditorFeatures(editor);
    }),
  };
  attached.set(editor, entry);
  for (const feature of EDITOR_FEATURES) {
    if (prefs[feature.id]) attachOne(editor, entry, feature);
  }
}

export function detachIdeEditorFeatures(editor: CodeEditor) {
  const entry = attached.get(editor);
  if (!entry) return;
  attached.delete(editor);
  for (const dispose of entry.disposers.values()) {
    try {
      dispose();
    } catch {
      // 忽略释放异常
    }
  }
  entry.disposers.clear();
  entry.disposeSub.dispose();
}

export function refreshIdeEditorFeature(
  id: IdePluginId,
  enabled: boolean,
): boolean {
  const feature = EDITOR_FEATURES.find((item) => item.id === id);
  if (!feature) return false;
  for (const [editor, entry] of attached) {
    if (enabled) {
      attachOne(editor, entry, feature);
      continue;
    }
    const dispose = entry.disposers.get(id);
    if (!dispose) continue;
    entry.disposers.delete(id);
    try {
      dispose();
    } catch {
      // 忽略释放异常
    }
  }
  return true;
}

export function isIdeEditorFeature(id: IdePluginId): boolean {
  return EDITOR_FEATURES.some((item) => item.id === id);
}
