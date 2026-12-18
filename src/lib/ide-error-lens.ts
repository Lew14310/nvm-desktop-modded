/**
 * Error Lens：把当前文件的诊断（ESLint / LSP / TS / 语法）直接内联到行尾，
 * 并给整行铺一层按严重度区分的底色；数据源是 Monaco markers，不额外发起计算。
 */
import * as monaco from 'monaco-editor';

import type { IdeEditorFeature } from './ide-editor-features';

type SeverityKind = 'error' | 'warning' | 'info' | 'hint';

function severityKind(severity: monaco.MarkerSeverity): SeverityKind {
  if (severity === monaco.MarkerSeverity.Error) return 'error';
  if (severity === monaco.MarkerSeverity.Warning) return 'warning';
  if (severity === monaco.MarkerSeverity.Info) return 'info';
  return 'hint';
}

const MAX_MESSAGES_PER_FILE = 200;

export const errorLensFeature: IdeEditorFeature = {
  id: 'error-lens',
  attach(editor) {
    const decorations = editor.createDecorationsCollection([]);
    let timer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const render = () => {
      if (disposed) return;
      const model = editor.getModel();
      if (!model) {
        decorations.clear();
        return;
      }
      const markers = monaco.editor.getModelMarkers({ resource: model.uri });
      const lineCount = model.getLineCount();
      // 每行只保留最严重的一条，避免同一行多条诊断刷屏
      const byLine = new Map<number, monaco.editor.IMarker>();
      for (const marker of markers) {
        const message = marker.message?.replace(/\s+/g, ' ').trim();
        if (!message) continue;
        const line = marker.startLineNumber;
        if (line < 1 || line > lineCount) continue;
        const previous = byLine.get(line);
        if (!previous || marker.severity > previous.severity) {
          byLine.set(line, marker);
        }
      }
      const list: monaco.editor.IModelDeltaDecoration[] = [];
      let shown = 0;
      for (const [line, marker] of byLine) {
        if (shown >= MAX_MESSAGES_PER_FILE) break;
        shown += 1;
        const kind = severityKind(marker.severity);
        const message = (marker.message ?? '').replace(/\s+/g, ' ').trim();
        list.push({
          range: new monaco.Range(line, 1, line, 1),
          options: {
            isWholeLine: true,
            className: `nvmd-error-lens-line nvmd-error-lens-line-${kind}`,
          },
        });
        const endColumn = model.getLineMaxColumn(line);
        list.push({
          range: new monaco.Range(line, endColumn, line, endColumn),
          options: {
            // 行尾注入装饰是折叠区间，必须显式允许，否则 Monaco 会把注入文本过滤掉
            showIfCollapsed: true,
            after: {
              content: `  ${message}  `,
              inlineClassName: `nvmd-error-lens-msg nvmd-error-lens-msg-${kind}`,
              // 行尾注入文本不能被光标停靠，避免光标跑到报错提示右侧
              cursorStops: monaco.editor.InjectedTextCursorStops.None,
            },
          },
        });
      }
      decorations.set(list);
    };

    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(render, 120);
    };

    const markerSub = monaco.editor.onDidChangeMarkers((uris) => {
      const model = editor.getModel();
      if (!model) return;
      const current = model.uri.toString();
      if (uris.some((uri) => uri.toString() === current)) schedule();
    });
    const modelSub = editor.onDidChangeModel(() => {
      decorations.clear();
      render();
    });
    // 行数 / 折行变化后 decoration 的位置需要重新贴行尾
    const contentSub = editor.onDidChangeModelContent(schedule);
    const layoutSub = editor.onDidChangeConfiguration((event) => {
      if (event.hasChanged(monaco.editor.EditorOption.wordWrap)) schedule();
    });
    render();

    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      markerSub.dispose();
      modelSub.dispose();
      contentSub.dispose();
      layoutSub.dispose();
      decorations.clear();
    };
  },
};
