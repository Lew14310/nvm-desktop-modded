/**
 * 代码审查的 Monaco 适配器：把 ide-review 的纯函数结果写入当前 model 的 markers，
 * 内容区据此显示波浪线、行号槽提示与悬停消息（ErrorLens 也直接读取 markers）。
 * 打开文件实时检查；整个项目的未打开文件由工作区调用同一引擎扫描后进入问题面板。
 */
import * as monaco from 'monaco-editor';

import {
  reviewLanguageForPath,
  reviewSource,
  type IdeReviewDiagnostic,
} from './ide-review';

export { collectHits, extractTemplateBlocks, maskCode } from './ide-review';

const OWNER = 'eslint';
const LANGUAGES = new Set([
  'javascript',
  'typescript',
  'javascriptreact',
  'typescriptreact',
  'vue',
  'html',
]);
const DEBOUNCE_MS = 450;

const REVIEW_LANGUAGE_EXTENSIONS: Record<string, string> = {
  javascript: '.js',
  typescript: '.ts',
  javascriptreact: '.jsx',
  typescriptreact: '.tsx',
  vue: '.vue',
  html: '.html',
};

function reviewPathForModel(model: monaco.editor.ITextModel): string {
  const path = model.uri.path || model.uri.toString();
  if (reviewLanguageForPath(path)) return path;
  const ext = REVIEW_LANGUAGE_EXTENSIONS[model.getLanguageId()];
  return ext ? `${path}${ext}` : path;
}

function toMarker(diagnostic: IdeReviewDiagnostic): monaco.editor.IMarkerData {
  return {
    severity:
      diagnostic.severity === 'error'
        ? monaco.MarkerSeverity.Error
        : monaco.MarkerSeverity.Warning,
    message: diagnostic.message,
    source: diagnostic.source,
    code: diagnostic.ruleId,
    startLineNumber: diagnostic.line,
    startColumn: diagnostic.column,
    endLineNumber: diagnostic.endLine,
    endColumn: diagnostic.endColumn,
  };
}

function lintModel(model: monaco.editor.ITextModel) {
  const diagnostics = reviewSource(reviewPathForModel(model), model.getValue());
  monaco.editor.setModelMarkers(model, OWNER, diagnostics.map(toMarker));
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();
const modelSubs = new Map<string, { dispose(): void }[]>();
let createModelSub: { dispose(): void } | null = null;

function clearModel(model: monaco.editor.ITextModel) {
  const key = model.uri.toString();
  const timer = timers.get(key);
  if (timer) clearTimeout(timer);
  timers.delete(key);
  const subs = modelSubs.get(key);
  if (subs) {
    for (const sub of subs) sub.dispose();
    modelSubs.delete(key);
  }
  if (!model.isDisposed()) monaco.editor.setModelMarkers(model, OWNER, []);
}

function attach(model: monaco.editor.ITextModel) {
  if (!LANGUAGES.has(model.getLanguageId())) return;
  const key = model.uri.toString();
  if (modelSubs.has(key)) return;
  const schedule = () => {
    const previous = timers.get(key);
    if (previous) clearTimeout(previous);
    timers.set(
      key,
      setTimeout(() => {
        timers.delete(key);
        if (!model.isDisposed()) lintModel(model);
      }, DEBOUNCE_MS),
    );
  };
  const sub = model.onDidChangeContent(schedule);
  const disposeSub = model.onWillDispose(() => clearModel(model));
  modelSubs.set(key, [sub, disposeSub]);
  schedule();
}

export function installIdeEslint() {
  if (createModelSub) return;
  createModelSub = monaco.editor.onDidCreateModel(attach);
  for (const model of monaco.editor.getModels()) attach(model);
}

export function uninstallIdeEslint() {
  createModelSub?.dispose();
  createModelSub = null;
  for (const model of monaco.editor.getModels()) clearModel(model);
  timers.clear();
  modelSubs.clear();
}
