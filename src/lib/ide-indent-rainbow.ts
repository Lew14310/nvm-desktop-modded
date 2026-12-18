/**
 * Indent Rainbow：按缩进层级给每级前导空白铺不同颜色的底块（6 色循环），
 * 与 Monaco 自带的缩进参考线叠加显示；支持空格与 Tab，跟随 tabSize 设置。
 */
import * as monaco from 'monaco-editor';

import type { IdeEditorFeature } from './ide-editor-features';

const COLORS = 6;
const LINE_LIMIT = 20000;
const MAX_DECORATIONS = 12000;

type Segment = { start: number; end: number; level: number };

function indentSegments(line: string, tabSize: number): Segment[] {
  const size = Math.max(1, tabSize);
  const segments: Segment[] = [];
  let visual = 0;
  let index = 0;
  let current: Segment | null = null;
  while (index < line.length) {
    const ch = line[index];
    if (ch !== ' ' && ch !== '\t') break;
    const nextVisual =
      ch === '\t' ? visual + (size - (visual % size)) : visual + 1;
    const level = Math.floor(visual / size);
    if (current && current.level === level) {
      current.end = index + 1;
    } else {
      if (current) segments.push(current);
      current = { start: index, end: index + 1, level };
    }
    visual = nextVisual;
    index += 1;
  }
  if (current) segments.push(current);
  return segments;
}

export const indentRainbowFeature: IdeEditorFeature = {
  id: 'indent-rainbow',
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
      const tabSize = model.getOptions().tabSize || 2;
      const lineCount = Math.min(model.getLineCount(), LINE_LIMIT);
      const list: monaco.editor.IModelDeltaDecoration[] = [];
      for (let lineNumber = 1; lineNumber <= lineCount; lineNumber += 1) {
        const line = model.getLineContent(lineNumber);
        if (!line || (line[0] !== ' ' && line[0] !== '\t')) continue;
        for (const segment of indentSegments(line, tabSize)) {
          const color = segment.level % COLORS;
          list.push({
            range: new monaco.Range(
              lineNumber,
              segment.start + 1,
              lineNumber,
              segment.end + 1,
            ),
            options: {
              inlineClassName: `nvmd-indent-rainbow nvmd-indent-rainbow-${color}`,
            },
          });
          if (list.length >= MAX_DECORATIONS) break;
        }
        if (list.length >= MAX_DECORATIONS) break;
      }
      decorations.set(list);
    };

    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(render, 150);
    };

    const contentSub = editor.onDidChangeModelContent(schedule);
    let modelOptionsSub: monaco.IDisposable | null = null;
    const bindModelOptions = () => {
      modelOptionsSub?.dispose();
      const model = editor.getModel();
      modelOptionsSub = model ? model.onDidChangeOptions(schedule) : null;
    };
    const modelSub = editor.onDidChangeModel(() => {
      bindModelOptions();
      decorations.clear();
      render();
    });
    bindModelOptions();
    render();

    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      contentSub.dispose();
      modelSub.dispose();
      modelOptionsSub?.dispose();
      decorations.clear();
    };
  },
};
