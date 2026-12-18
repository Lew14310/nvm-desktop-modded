/**
 * Better Comments：按注释前缀给注释着色 / 加删除线：
 *   // * 重要   // ! 警告   // ? 疑问   // TODO 待办   // // 删除线
 * 支持 JS / TS / JSX / TSX / Vue / CSS / SCSS / Less / HTML 的单行与块注释起始行。
 */
import * as monaco from 'monaco-editor';

import type { IdeEditorFeature } from './ide-editor-features';

type CommentKind = 'important' | 'alert' | 'query' | 'todo' | 'strike';

const LINE_LIMIT = 20000;
const MAX_DECORATIONS = 6000;

const PREFIX_RULES: { re: RegExp; kind: CommentKind }[] = [
  { re: /^\s*\*(?=\s|$)/, kind: 'important' },
  { re: /^\s*!(?=\s|$)/, kind: 'alert' },
  { re: /^\s*\?(?=\s|$)/, kind: 'query' },
  { re: /\b(TODO|FIXME|HACK|NOTE|XXX)\b/i, kind: 'todo' },
];

const HTML_LIKE = new Set(['html', 'vue', 'svelte']);
const STYLE_LIKE = new Set(['css', 'scss', 'less']);

type CommentHead = {
  /** 注释在行内的起始列（1-based） */
  column: number;
  /** 去掉注释起始符后剩下的内容（同列起点之后的文本） */
  text: string;
};

/** 跳过字符串字面量，找到行内第一个注释起始位置 */
function findComment(line: string, language: string): CommentHead | null {
  const htmlLike = HTML_LIKE.has(language);
  const styleLike = STYLE_LIKE.has(language);
  let quote = '';
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote) {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === quote) quote = '';
      continue;
    }
    if (!styleLike && (htmlLike || language !== 'css')) {
      if (htmlLike && line.startsWith('<!--', i)) {
        return { column: i + 1, text: line.slice(i + 4) };
      }
    }
    if (htmlLike && line.startsWith('<!--', i)) {
      return { column: i + 1, text: line.slice(i + 4) };
    }
    if (!styleLike && ch === '/' && line[i + 1] === '/') {
      return { column: i + 1, text: line.slice(i + 2) };
    }
    if (ch === '/' && line[i + 1] === '*') {
      return { column: i + 1, text: line.slice(i + 2) };
    }
    if (
      !styleLike &&
      !htmlLike &&
      ch === '#' &&
      (i === 0 || /\s/.test(line[i - 1] ?? ''))
    ) {
      // 仅 shell / yaml 风格；JS 里的 # 私有字段不当作注释
      if (language === 'shell' || language === 'bash') {
        return { column: i + 1, text: line.slice(i + 1) };
      }
    }
    if (ch === "'" || ch === '"' || ch === '`') quote = ch;
  }
  return null;
}

function classify(head: CommentHead, language: string): CommentKind | null {
  const { text } = head;
  // 行首块注释结束符（*/）或空注释不处理
  if (!text.trim() || text.trim() === '/') return null;
  for (const rule of PREFIX_RULES) {
    if (rule.re.test(text)) return rule.kind;
  }
  // // // 注释掉旧代码：删除线（只对 // 行注释生效，`<!--` / `/*` 不适用以免误伤）
  if (!HTML_LIKE.has(language) && /^\s*\//.test(text)) return 'strike';
  return null;
}

export const betterCommentsFeature: IdeEditorFeature = {
  id: 'better-comments',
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
      const language = model.getLanguageId();
      const lineCount = Math.min(model.getLineCount(), LINE_LIMIT);
      const list: monaco.editor.IModelDeltaDecoration[] = [];
      for (let lineNumber = 1; lineNumber <= lineCount; lineNumber += 1) {
        const line = model.getLineContent(lineNumber);
        if (
          !line.includes('//') &&
          !line.includes('/*') &&
          !line.includes('<!--')
        ) {
          continue;
        }
        const head = findComment(line, language);
        if (!head) continue;
        const kind = classify(head, language);
        if (!kind) continue;
        list.push({
          range: new monaco.Range(
            lineNumber,
            head.column,
            lineNumber,
            line.length + 1,
          ),
          options: {
            inlineClassName: `nvmd-better-comment nvmd-better-comment-${kind}`,
          },
        });
        if (list.length >= MAX_DECORATIONS) break;
      }
      decorations.set(list);
    };

    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(render, 200);
    };

    const contentSub = editor.onDidChangeModelContent(schedule);
    const modelSub = editor.onDidChangeModel(() => {
      decorations.clear();
      render();
    });
    const languageSub = monaco.editor.onDidChangeModelLanguage((event) => {
      if (editor.getModel() === event.model) schedule();
    });
    render();

    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      contentSub.dispose();
      modelSub.dispose();
      languageSub.dispose();
      decorations.clear();
    };
  },
};
