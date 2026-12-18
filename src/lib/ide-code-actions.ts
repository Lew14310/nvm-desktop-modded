/**
 * Monaco Quick Fix（Ctrl+.）提供器：
 * 读取当前 model 的 markers（TS / Vue 诊断）与项目符号索引，产出：
 * 删除未使用 import / 为缺失标识符自动补 import / 修正拼写建议。
 */
import * as monaco from 'monaco-editor';

import { computeQuickFixActions } from './ide-quick-fix';
import { getIdeWorkspaceSymbols, ideModelPath } from './ide-workspace-context';

const JS_LANGUAGE_IDS = [
  'typescript',
  'typescriptreact',
  'javascript',
  'javascriptreact',
  'vue',
];

let providerDisposable: monaco.IDisposable | null = null;

function toWorkspaceEdit(
  model: monaco.editor.ITextModel,
  edits: {
    startLineNumber: number;
    startColumn: number;
    endLineNumber: number;
    endColumn: number;
    text: string;
  }[],
): monaco.languages.WorkspaceEdit {
  const versionId = model.getVersionId();
  return {
    edits: edits.map((edit) => ({
      resource: model.uri,
      versionId,
      textEdit: {
        range: new monaco.Range(
          edit.startLineNumber,
          edit.startColumn,
          edit.endLineNumber,
          edit.endColumn,
        ),
        text: edit.text,
      },
    })),
  };
}

let registered = false;

export function installIdeCodeActions(): monaco.IDisposable {
  if (registered && providerDisposable) return providerDisposable;
  registered = true;
  providerDisposable = monaco.languages.registerCodeActionProvider(
    JS_LANGUAGE_IDS,
    {
      async provideCodeActions(model, range) {
        const empty = { actions: [], dispose: () => {} };
        const language = model.getLanguageId();
        if (!JS_LANGUAGE_IDS.includes(language)) return empty;
        const path = ideModelPath(model) ?? model.uri.path;
        const markers = monaco.editor.getModelMarkers({
          resource: model.uri,
        });
        if (!markers.length) return empty;
        const diagnostics = markers
          .filter((marker) => {
            const startsAfter = marker.startLineNumber > range.endLineNumber;
            const endsBefore = marker.endLineNumber < range.startLineNumber;
            if (startsAfter || endsBefore) return false;
            if (range.startLineNumber !== range.endLineNumber) return true;
            // 单行光标：要求诊断覆盖光标所在列，避免旁边无关提示
            return (
              marker.endLineNumber > range.startLineNumber ||
              (marker.endColumn >= range.startColumn &&
                marker.startColumn <= range.endColumn)
            );
          })
          .map((marker) => ({
            message: marker.message,
            code:
              typeof marker.code === 'string'
                ? marker.code
                : marker.code && typeof marker.code === 'object'
                  ? marker.code.value
                  : undefined,
            startLineNumber: marker.startLineNumber,
            startColumn: marker.startColumn,
            endLineNumber: marker.endLineNumber,
            endColumn: marker.endColumn,
          }));
        if (!diagnostics.length) return empty;
        const symbols = await getIdeWorkspaceSymbols();
        const actions = computeQuickFixActions({
          source: model.getValue(),
          language,
          path,
          diagnostics,
          symbols,
        });
        if (!actions.length) return empty;
        return {
          actions: actions.map((action) => ({
            title: action.title,
            kind: 'quickfix',
            isPreferred: action.isPreferred,
            edit: toWorkspaceEdit(model, action.edits),
          })),
          dispose: () => {},
        };
      },
    },
  );
  return providerDisposable;
}

/** 测试 / 插件开关复位用 */
export function disposeIdeCodeActions(): void {
  providerDisposable?.dispose();
  providerDisposable = null;
  registered = false;
}

export function isIdeCodeActionsEnabled(): boolean {
  return registered;
}
