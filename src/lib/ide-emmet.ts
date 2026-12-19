/**
 * 轻量 Emmet：HTML / Vue 模板缩写展开（div.card>p*2）、CSS 属性缩写（m10、df）。
 * 不引入完整 emmet 依赖，只覆盖日常写页面最常用的语法；解析失败返回 null 不打扰输入。
 */
import * as monaco from 'monaco-editor';

import {
  disposeIdeProviderSlot,
  trackIdeProviderSlot,
} from './ide-provider-registry';
import { vueBlockAt } from './vue-sfc-context';

type EmmetNode = {
  tag: string;
  id?: string;
  classes: string[];
  attrs: [string, string][];
  count: number;
  text?: string;
  children: EmmetNode[];
};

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

function substitute(text: string, index: number): string {
  return text.replace(/\$/g, String(index));
}

function parseNode(input: string, cursor: { index: number }): EmmetNode | null {
  let tag = '';
  while (
    cursor.index < input.length &&
    /[a-zA-Z][\w-]*/.test(input.slice(cursor.index))
  ) {
    const match = /^[a-zA-Z][\w-]*/.exec(input.slice(cursor.index));
    if (!match) break;
    tag += match[0];
    cursor.index += match[0].length;
    break;
  }
  const node: EmmetNode = {
    tag: tag || 'div',
    classes: [],
    attrs: [],
    count: 1,
    children: [],
  };
  let seenModifier = false;
  while (cursor.index < input.length) {
    const ch = input[cursor.index];
    if (ch === '#') {
      cursor.index += 1;
      const match = /^[\w-]+/.exec(input.slice(cursor.index));
      if (!match) return null;
      node.id = match[0];
      cursor.index += match[0].length;
      seenModifier = true;
    } else if (ch === '.') {
      cursor.index += 1;
      const match = /^[\w$-]+/.exec(input.slice(cursor.index));
      if (!match) return null;
      node.classes.push(match[0]);
      cursor.index += match[0].length;
      seenModifier = true;
    } else if (ch === '[') {
      const close = input.indexOf(']', cursor.index);
      if (close < 0) return null;
      const raw = input.slice(cursor.index + 1, close).trim();
      if (raw) {
        for (const part of raw.split(/\s+/)) {
          const eq = part.indexOf('=');
          if (eq < 0) node.attrs.push([part, '']);
          else
            node.attrs.push([
              part.slice(0, eq),
              part.slice(eq + 1).replace(/^["']|["']$/g, ''),
            ]);
        }
      }
      cursor.index = close + 1;
      seenModifier = true;
    } else if (ch === '{') {
      const close = input.indexOf('}', cursor.index);
      if (close < 0) return null;
      node.text = input.slice(cursor.index + 1, close);
      cursor.index = close + 1;
      seenModifier = true;
    } else if (ch === '*') {
      cursor.index += 1;
      const match = /^\d+/.exec(input.slice(cursor.index));
      if (!match) return null;
      node.count = Math.min(50, Math.max(1, Number(match[0])));
      cursor.index += match[0].length;
      seenModifier = true;
    } else {
      break;
    }
  }
  // 只有修饰符没有标签名时默认 div
  if (!tag && !seenModifier) return null;
  return node;
}

function parseSequence(
  input: string,
  cursor: { index: number },
  depth: number,
): EmmetNode[] | null {
  const nodes: EmmetNode[] = [];
  while (cursor.index < input.length) {
    const node = parseNode(input, cursor);
    if (!node) return null;
    if (input[cursor.index] === '>') {
      cursor.index += 1;
      if (cursor.index >= input.length) return null;
      const children = parseSequence(input, cursor, depth + 1);
      if (!children || !children.length) return null;
      node.children.push(...children);
      nodes.push(node);
      return nodes;
    }
    nodes.push(node);
    if (input[cursor.index] === '+') {
      cursor.index += 1;
      if (cursor.index >= input.length) return null;
      continue;
    }
    break;
  }
  return nodes;
}

/** 把 `div.card>p*2` 展开成 HTML；语法不合法返回 null */
export function expandHtmlAbbreviation(raw: string): string | null {
  const input = raw.trim();
  if (!input) return null;
  if (!/^[A-Za-z.#][\w#.>+*[\]="' {}$%:;!-]*$/.test(input)) return null;
  const cursor = { index: 0 };
  const nodes = parseSequence(input, cursor, 0);
  if (!nodes || !nodes.length || cursor.index < input.length) return null;
  let cursorUsed = false;

  const render = (node: EmmetNode, depth: number, index: number): string => {
    const indent = '\t'.repeat(depth);
    const tag = substitute(node.tag, index);
    const id = node.id ? substitute(node.id, index) : '';
    const classes = node.classes.map((item) => substitute(item, index));
    const attrs = node.attrs.map(
      ([key, value]) => [key, substitute(value, index)] as [string, string],
    );
    const parts: string[] = [tag];
    if (id) parts.push(`id="${id}"`);
    if (classes.length) parts.push(`class="${classes.join(' ')}"`);
    for (const [key, value] of attrs)
      parts.push(value ? `${key}="${value}"` : key);
    const open = `<${parts.join(' ')}`;
    const text =
      node.text !== undefined ? substitute(node.text, index) : undefined;
    const isVoid = VOID_TAGS.has(tag.toLowerCase());
    if (isVoid) return `${indent}${open} />`;
    if (node.children.length) {
      const inner = node.children
        .map((child) => render(child, depth + 1, index))
        .join('\n');
      return `${indent}${open}>\n${inner}\n${indent}</${tag}>`;
    }
    if (text !== undefined) return `${indent}${open}>${text}</${tag}>`;
    if (!cursorUsed) {
      cursorUsed = true;
      return `${indent}${open}>\${0}</${tag}>`;
    }
    return `${indent}${open}></${tag}>`;
  };

  const output: string[] = [];
  for (const node of nodes) {
    for (let index = 1; index <= node.count; index += 1) {
      output.push(render(node, 0, index));
    }
  }
  return output.join('\n');
}

const CSS_KEYWORDS: Record<string, string> = {
  df: 'display: flex;',
  db: 'display: block;',
  dn: 'display: none;',
  dg: 'display: grid;',
  dib: 'display: inline-block;',
  dif: 'display: inline-flex;',
  aic: 'align-items: center;',
  ais: 'align-items: flex-start;',
  aie: 'align-items: flex-end;',
  jcc: 'justify-content: center;',
  jcsb: 'justify-content: space-between;',
  jcfs: 'justify-content: flex-start;',
  jcfe: 'justify-content: flex-end;',
  fdc: 'flex-direction: column;',
  fdr: 'flex-direction: row;',
  fww: 'flex-wrap: wrap;',
  f1: 'flex: 1;',
  tac: 'text-align: center;',
  tal: 'text-align: left;',
  tar: 'text-align: right;',
  tdn: 'text-decoration: none;',
  curp: 'cursor: pointer;',
  posr: 'position: relative;',
  posa: 'position: absolute;',
  posf: 'position: fixed;',
  poss: 'position: sticky;',
  ovh: 'overflow: hidden;',
  ova: 'overflow: auto;',
  bxs: 'box-shadow: 0 8px 24px rgba(15, 23, 42, 0.12);',
  pe: 'pointer-events: none;',
  usn: 'user-select: none;',
};

const CSS_NUMBER_PROPERTIES: Record<string, string> = {
  m: 'margin',
  mt: 'margin-top',
  mr: 'margin-right',
  mb: 'margin-bottom',
  ml: 'margin-left',
  p: 'padding',
  pt: 'padding-top',
  pr: 'padding-right',
  pb: 'padding-bottom',
  pl: 'padding-left',
  w: 'width',
  h: 'height',
  mw: 'max-width',
  mh: 'max-height',
  mnw: 'min-width',
  g: 'gap',
  gr: 'row-gap',
  gc: 'column-gap',
  fz: 'font-size',
  lh: 'line-height',
  br: 'border-radius',
  bd: 'border',
  bw: 'border-width',
  op: 'opacity',
  zi: 'z-index',
  top: 'top',
  left: 'left',
  right: 'right',
  bottom: 'bottom',
  lsp: 'letter-spacing',
};

/** 展开 CSS 缩写：`m10` → `margin: 10px;`，`df` → `display: flex;` */
export function expandCssAbbreviation(raw: string): string | null {
  const input = raw.trim().toLowerCase();
  if (!input) return null;
  if (CSS_KEYWORDS[input]) return CSS_KEYWORDS[input];
  const match = /^([a-z]+)(-?\d+(?:\.\d+)?)(%|px|rem|em|vh|vw)?$/.exec(input);
  if (!match) return null;
  const property = CSS_NUMBER_PROPERTIES[match[1]!];
  if (!property) return null;
  const number = match[2]!;
  let unit = match[3] ?? '';
  if (!unit) {
    const unitless =
      property === 'opacity' ||
      property === 'z-index' ||
      property === 'line-height' ||
      property === 'font-weight';
    const percentDefault =
      property.startsWith('width') ||
      property.startsWith('height') ||
      property.startsWith('max-') ||
      property.startsWith('min-') ||
      property.startsWith('top') ||
      property.startsWith('left') ||
      property.startsWith('right') ||
      property.startsWith('bottom');
    if (unitless) unit = '';
    else if (percentDefault) unit = '%';
    else unit = number === '0' ? '' : 'px';
  }
  return `${property}: ${number}${unit};`;
}

const HTML_TRIGGER = /([A-Za-z][\w#.>+*[\]="'{}:$%-]*)$/;
const CSS_TRIGGER = /([a-z][a-z0-9.%-]*)$/;

/** 纯单词缩写只有在是已知 HTML 标签时才展开，免得把 `vfor`、`onMounted` 这类前缀也当作 Emmet */
const HTML_BARE_TAGS = new Set([
  'a',
  'abbr',
  'address',
  'article',
  'aside',
  'audio',
  'b',
  'bdi',
  'bdo',
  'blockquote',
  'body',
  'br',
  'button',
  'canvas',
  'caption',
  'cite',
  'code',
  'col',
  'colgroup',
  'data',
  'datalist',
  'dd',
  'del',
  'details',
  'dfn',
  'dialog',
  'div',
  'dl',
  'dt',
  'em',
  'embed',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'head',
  'header',
  'hr',
  'html',
  'i',
  'iframe',
  'img',
  'input',
  'ins',
  'kbd',
  'label',
  'legend',
  'li',
  'link',
  'main',
  'map',
  'mark',
  'menu',
  'meta',
  'meter',
  'nav',
  'noscript',
  'object',
  'ol',
  'optgroup',
  'option',
  'output',
  'p',
  'param',
  'picture',
  'pre',
  'progress',
  'q',
  'rp',
  'rt',
  'ruby',
  's',
  'samp',
  'script',
  'section',
  'select',
  'slot',
  'small',
  'source',
  'span',
  'strong',
  'style',
  'sub',
  'summary',
  'sup',
  'table',
  'tbody',
  'td',
  'template',
  'textarea',
  'tfoot',
  'th',
  'thead',
  'time',
  'title',
  'tr',
  'track',
  'u',
  'ul',
  'var',
  'video',
  'wbr',
]);
const HTML_ABBR_HAS_OPERATOR = /[.#>+*[{]/;

const EMMET_SLOT = 'completion:emmet';
const disposables: { dispose(): void }[] = [];

export function installIdeEmmet() {
  if (disposables.length) return;

  const htmlProvider: monaco.languages.CompletionItemProvider = {
    triggerCharacters: ['>', '.', '#', '*', '+', '[', '{'],
    provideCompletionItems(model, position) {
      const offset = model.getOffsetAt(position);
      const text = model.getValue();
      if (
        model.getLanguageId() === 'vue' &&
        vueBlockAt(text, offset) !== 'template'
      ) {
        return { suggestions: [] };
      }
      const line = model.getLineContent(position.lineNumber);
      const before = line.slice(0, position.column - 1);
      const match = HTML_TRIGGER.exec(before);
      if (!match) return { suggestions: [] };
      const abbr = match[1]!;
      const startColumn = position.column - abbr.length;
      const prev = startColumn > 1 ? line[startColumn - 2] : '';
      if (
        prev === '<' ||
        prev === '=' ||
        prev === '"' ||
        prev === "'" ||
        prev === '/'
      ) {
        return { suggestions: [] };
      }
      if (
        !HTML_ABBR_HAS_OPERATOR.test(abbr) &&
        !HTML_BARE_TAGS.has(abbr.toLowerCase())
      ) {
        return { suggestions: [] };
      }
      const expanded = expandHtmlAbbreviation(abbr);
      if (!expanded) return { suggestions: [] };
      return {
        suggestions: [
          {
            label: `emmet: ${abbr}`,
            kind: monaco.languages.CompletionItemKind.Snippet,
            detail: 'Emmet 缩写展开',
            documentation: {
              value: `\`\`\`html\n${expanded.replace(/\$\{0\}/g, '')}\n\`\`\``,
            },
            insertText: expanded,
            insertTextRules:
              monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            filterText: abbr,
            sortText: '0_emmet',
            range: new monaco.Range(
              position.lineNumber,
              startColumn,
              position.lineNumber,
              position.column,
            ),
          },
        ],
      };
    },
  };
  for (const language of ['html', 'vue']) {
    disposables.push(
      monaco.languages.registerCompletionItemProvider(language, htmlProvider),
    );
  }

  const cssProvider: monaco.languages.CompletionItemProvider = {
    provideCompletionItems(model, position) {
      if (model.getLanguageId() === 'vue') {
        const offset = model.getOffsetAt(position);
        if (vueBlockAt(model.getValue(), offset) !== 'style') {
          return { suggestions: [] };
        }
      }
      const line = model.getLineContent(position.lineNumber);
      const before = line.slice(0, position.column - 1);
      const match = CSS_TRIGGER.exec(before);
      if (!match) return { suggestions: [] };
      const abbr = match[1]!;
      const expanded = expandCssAbbreviation(abbr);
      if (!expanded) return { suggestions: [] };
      const startColumn = position.column - abbr.length;
      return {
        suggestions: [
          {
            label: `emmet: ${abbr}`,
            kind: monaco.languages.CompletionItemKind.Snippet,
            detail: expanded,
            insertText: expanded,
            filterText: abbr,
            sortText: `0_emmet_${abbr}`,
            range: new monaco.Range(
              position.lineNumber,
              startColumn,
              position.lineNumber,
              position.column,
            ),
          },
        ],
      };
    },
  };
  for (const language of ['css', 'scss', 'less', 'vue']) {
    disposables.push(
      monaco.languages.registerCompletionItemProvider(language, cssProvider),
    );
  }
  trackIdeProviderSlot(EMMET_SLOT, disposables);
}

export function uninstallIdeEmmet() {
  disposeIdeProviderSlot(EMMET_SLOT);
  disposables.length = 0;
}
