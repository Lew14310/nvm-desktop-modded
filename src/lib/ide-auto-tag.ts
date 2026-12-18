/**
 * Auto Close Tag / Auto Rename Tag：
 * - 输入 `>` 自动补全闭合标签（HTML / Vue template / JSX / TSX）；
 * - 注册 linkedEditingRangeProvider，改开/闭标签名时联动另一侧（Monaco `linkedEditing: true`）。
 */
import * as monaco from 'monaco-editor';

import type { IdeEditorFeature } from './ide-editor-features';
import { vueBlockAt } from './vue-sfc-context';

const ALLOWED_LANGUAGES = [
  'html',
  'vue',
  'javascript',
  'typescript',
  'javascriptreact',
  'typescriptreact',
];

const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const TAG_OPEN_RE = /<([A-Za-z][\w.:-]*)((?:\s[^<>]*?)?)>$/;
const NAME_WORD_PATTERN = /[A-Za-z][\w.:-]*/;

function isHtmlLike(language: string) {
  return language === 'html' || language === 'vue';
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 判断 text 中 index 处 `<` 开始的标签是否自闭合（`<tag ... />`） */
function isSelfClosingAt(text: string, tagStart: number): boolean {
  const gt = text.indexOf('>', tagStart);
  if (gt < 0) return false;
  return /\/\s*$/.test(text.slice(tagStart, gt));
}

type TagHit = {
  name: string;
  isClose: boolean;
  tagStart: number;
  nameStart: number;
};

function findTagAt(
  model: monaco.editor.ITextModel,
  position: monaco.Position,
): TagHit | null {
  const line = model.getLineContent(position.lineNumber);
  const pattern = /<(\/?)([A-Za-z][\w.:-]*)/g;
  const lineStartOffset = model.getOffsetAt({
    lineNumber: position.lineNumber,
    column: 1,
  });
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(line))) {
    const nameStartCol = match.index + 1 + match[1].length + 1; // 1-based
    const nameEndCol = nameStartCol + match[2].length;
    if (position.column < nameStartCol || position.column > nameEndCol) {
      continue;
    }
    return {
      name: match[2],
      isClose: match[1] === '/',
      tagStart: lineStartOffset + match.index,
      nameStart: lineStartOffset + nameStartCol - 1,
    };
  }
  return null;
}

/** 找同名标签的配对标签名范围（返回绝对偏移） */
function findPartner(
  text: string,
  hit: TagHit,
  language: string,
): { partnerNameStart: number } | null {
  const { name, isClose, nameStart } = hit;
  if (isHtmlLike(language) && VOID_TAGS.has(name.toLowerCase())) return null;
  const re = new RegExp(`<(/?)${escapeRegExp(name)}(?=[\\s/>])`, 'g');
  if (!isClose) {
    if (isSelfClosingAt(text, hit.tagStart)) return null;
    let depth = 1;
    re.lastIndex = nameStart + name.length;
    let match: RegExpExecArray | null;
    while ((match = re.exec(text))) {
      const tagStart = match.index;
      if (match[1] === '/') {
        depth -= 1;
        if (depth === 0) {
          const nameStartOffset = tagStart + 2;
          return { partnerNameStart: nameStartOffset };
        }
      } else if (!isSelfClosingAt(text, tagStart)) {
        depth += 1;
      }
    }
    return null;
  }
  // 闭合标签：从头扫描到当前位置，用栈找对应开标签
  const stack: number[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    const tagStart = match.index;
    if (tagStart > hit.tagStart) break;
    const thisNameStart = tagStart + (match[1] === '/' ? 2 : 1);
    if (match[1] === '/') {
      if (thisNameStart === nameStart) {
        const openNameStart = stack.pop();
        return openNameStart === undefined
          ? null
          : { partnerNameStart: openNameStart };
      }
      stack.pop();
    } else if (!isSelfClosingAt(text, tagStart)) {
      stack.push(thisNameStart);
    }
  }
  return null;
}

function provideLinkedEditingRanges(
  model: monaco.editor.ITextModel,
  position: monaco.Position,
): monaco.languages.LinkedEditingRanges | null {
  const language = model.getLanguageId();
  if (!ALLOWED_LANGUAGES.includes(language)) return null;
  const text = model.getValue();
  if (language === 'vue') {
    const offset = model.getOffsetAt(position);
    if (vueBlockAt(text, offset) !== 'template') return null;
  }
  const hit = findTagAt(model, position);
  if (!hit) return null;
  const partner = findPartner(text, hit, language);
  if (!partner) return null;
  const a = model.getPositionAt(hit.nameStart);
  const b = model.getPositionAt(hit.nameStart + hit.name.length);
  const c = model.getPositionAt(partner.partnerNameStart);
  const d = model.getPositionAt(partner.partnerNameStart + hit.name.length);
  return {
    ranges: [
      new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column),
      new monaco.Range(c.lineNumber, c.column, d.lineNumber, d.column),
    ],
    wordPattern: NAME_WORD_PATTERN,
  };
}

function insertClosingTag(
  editor: monaco.editor.IStandaloneCodeEditor,
  text: string,
) {
  const model = editor.getModel();
  const position = editor.getPosition();
  if (!model || !position) return;
  const language = model.getLanguageId();
  if (!ALLOWED_LANGUAGES.includes(language)) return;
  if (text !== '>') return;
  if (language === 'vue') {
    const offset = model.getOffsetAt(position);
    if (vueBlockAt(model.getValue(), offset) !== 'template') return;
  }
  const line = model.getLineContent(position.lineNumber);
  const before = line.slice(0, position.column - 1);
  if (!before.endsWith('>')) return;
  const match = TAG_OPEN_RE.exec(before);
  if (!match) return;
  const tag = match[1];
  // 自闭合 `<tag />` 不补
  if (/\/\s*>$/.test(match[0])) return;
  if (VOID_TAGS.has(tag.toLowerCase())) return;
  // 后面已经有闭合标签（例如已自动补过 / 手动写在后面的）不重复补
  const after = line.slice(position.column - 1);
  if (after.trimStart().startsWith('</')) return;
  const closing = `</${tag}>`;
  const range = new monaco.Range(
    position.lineNumber,
    position.column,
    position.lineNumber,
    position.column,
  );
  editor.executeEdits(
    'nvmd-auto-close-tag',
    [{ range, text: closing, forceMoveMarkers: false }],
    [
      new monaco.Selection(
        position.lineNumber,
        position.column,
        position.lineNumber,
        position.column,
      ),
    ],
  );
}

export const autoTagFeature: IdeEditorFeature = {
  id: 'auto-tag',
  attach(editor) {
    let pending: ReturnType<typeof setTimeout> | null = null;
    const contentSub = editor.onDidChangeModelContent((event) => {
      // 仅响应单字符 `>` 的纯插入，避免粘贴/自动闭合重复触发
      if (event.changes.length !== 1) return;
      const [change] = event.changes;
      if (change.text !== '>' || change.rangeLength !== 0) return;
      if (pending) clearTimeout(pending);
      pending = setTimeout(() => {
        pending = null;
        insertClosingTag(editor, '>');
      }, 0);
    });
    return () => {
      if (pending) clearTimeout(pending);
      contentSub.dispose();
    };
  },
};

let linkedDisposables: monaco.IDisposable[] = [];

export function installIdeAutoTag() {
  if (linkedDisposables.length) return;
  for (const language of ALLOWED_LANGUAGES) {
    linkedDisposables.push(
      monaco.languages.registerLinkedEditingRangeProvider(language, {
        provideLinkedEditingRanges(model, position) {
          return provideLinkedEditingRanges(model, position);
        },
      }),
    );
  }
}

export function uninstallIdeAutoTag() {
  for (const item of linkedDisposables) item.dispose();
  linkedDisposables = [];
}
