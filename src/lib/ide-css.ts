/**
 * CSS / SCSS / Less / Vue SFC <style> 补全增强：
 * - Vue 的 <style> 块 languageId 是 vue，Monaco 内置 CSS 语言服务不介入，
 *   这里补齐完整属性名（813 个，含厂商前缀）、候选值、全局关键字；
 * - 所有样式语言补上内置缺失的 !important 补全（值后输 ! 触发，或值后空格追加）。
 * 原生 css/scss/less 文件已有内置属性 / 值补全，这里只追加 !important 避免重复。
 */
import * as monaco from 'monaco-editor';
import { CSS_PROPERTY_NAMES, CSS_PROPERTY_VALUES } from './ide-css-data';
import {
  CSS_GLOBAL_VALUES,
  cssBraceDepth,
  parseCssCompletion,
  type CssCompletionContext,
} from './ide-css-parse';
import {
  disposeIdeProviderSlot,
  trackIdeProviderSlot,
} from './ide-provider-registry';
import { vueBlockRanges } from './vue-sfc-context';

const STYLE_LANGUAGES = ['css', 'scss', 'less', 'vue'] as const;

type StyleRange = { start: number; end: number };

const CSS_SLOT = 'completion:css';
let disposables: monaco.IDisposable[] = [];
const rangeCache = new WeakMap<
  monaco.editor.ITextModel,
  { versionId: number; ranges: StyleRange[] }
>();

function vueStyleRanges(model: monaco.editor.ITextModel): StyleRange[] {
  const versionId = model.getVersionId();
  const cached = rangeCache.get(model);
  if (cached && cached.versionId === versionId) return cached.ranges;
  const ranges = vueBlockRanges(model.getValue())
    .filter((range) => range.block === 'style')
    .map(({ start, end }) => ({ start, end }));
  rangeCache.set(model, { versionId, ranges });
  return ranges;
}

function importantItem(
  lineNumber: number,
  column: number,
  ctx: Extract<CssCompletionContext, { kind: 'important' }>,
): monaco.languages.CompletionItem {
  return {
    label: '!important',
    kind: monaco.languages.CompletionItemKind.Keyword,
    insertText: '!important',
    filterText: '!important',
    detail: 'CSS',
    sortText: '0_!important',
    range: new monaco.Range(
      lineNumber,
      ctx.start < 0 ? column : ctx.start + 1,
      lineNumber,
      column,
    ),
  };
}

function propertyItems(
  lineNumber: number,
  position: monaco.Position,
  ctx: Extract<CssCompletionContext, { kind: 'property' }>,
): monaco.languages.CompletionItem[] {
  const lower = ctx.partial.toLowerCase();
  const range = new monaco.Range(
    lineNumber,
    ctx.start + 1,
    lineNumber,
    position.column,
  );
  const items: monaco.languages.CompletionItem[] = [];
  for (const name of CSS_PROPERTY_NAMES) {
    if (lower && !name.startsWith(lower)) continue;
    items.push({
      label: name,
      kind: monaco.languages.CompletionItemKind.Property,
      insertText: `${name}: `,
      filterText: name,
      detail: 'CSS',
      sortText: `0_${name}`,
      command: { id: 'editor.action.triggerSuggest', title: '' },
      range,
    });
  }
  return items;
}

function isKnownProperty(property: string): boolean {
  if (property.startsWith('--')) return true;
  return Object.prototype.hasOwnProperty.call(
    CSS_PROPERTY_VALUES,
    property.toLowerCase(),
  );
}

function valueItems(
  lineNumber: number,
  position: monaco.Position,
  ctx: Extract<CssCompletionContext, { kind: 'value' }>,
): monaco.languages.CompletionItem[] {
  const property = ctx.property.toLowerCase();
  // 未知属性 / 选择器误判（SCSS 嵌套 a:hover）、函数参数内与自定义属性不给值候选
  if (ctx.inFunction || !isKnownProperty(property)) {
    return [];
  }
  const lower = ctx.partial.toLowerCase();
  const range = new monaco.Range(
    lineNumber,
    ctx.wordStart + 1,
    lineNumber,
    position.column,
  );
  const seen = new Set<string>();
  const items: monaco.languages.CompletionItem[] = [];
  const push = (value: string, sortGroup: string) => {
    if (!value || seen.has(value)) return;
    // 只隐藏 FireFox / IE / Opera 旧前缀值，保留 -webkit-（移动端与旧 WebKit 仍需）
    if (/^-(?:moz|ms|o)-/.test(value)) return;
    if (lower && !value.toLowerCase().startsWith(lower)) return;
    seen.add(value);
    const isFunction = value.endsWith('()');
    items.push({
      label: value,
      kind: isFunction
        ? monaco.languages.CompletionItemKind.Function
        : monaco.languages.CompletionItemKind.Value,
      insertText: isFunction ? `${value.slice(0, -2)}($0)` : value,
      insertTextRules: isFunction
        ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet
        : undefined,
      filterText: value,
      detail: property,
      sortText: `${sortGroup}_${value}`,
      range,
    });
  };
  for (const value of CSS_PROPERTY_VALUES[property] ?? []) push(value, '1');
  for (const value of CSS_GLOBAL_VALUES) push(value, '2');
  return items;
}

const cssProvider: monaco.languages.CompletionItemProvider = {
  triggerCharacters: ['!', '-', ':'],
  provideCompletionItems(model, position) {
    const offset = model.getOffsetAt(position);
    const isVue = model.getLanguageId() === 'vue';
    let blockStart = 0;
    if (isVue) {
      const hit = vueStyleRanges(model).find(
        (range) => offset >= range.start && offset <= range.end,
      );
      if (!hit) return { suggestions: [] };
      blockStart = hit.start;
    }

    const inBlock =
      cssBraceDepth(model.getValue().slice(blockStart, offset)) > 0;
    const line = model.getLineContent(position.lineNumber);
    const before = line.slice(0, position.column - 1);
    const ctx = parseCssCompletion(before, inBlock);
    if (!ctx) return { suggestions: [] };

    if (ctx.kind === 'important') {
      if (!isKnownProperty(ctx.property)) return { suggestions: [] };
      return {
        suggestions: [importantItem(position.lineNumber, position.column, ctx)],
      };
    }
    // css / scss / less 的属性、值由 Monaco 内置 CSS 服务提供
    if (!isVue) return { suggestions: [] };
    if (ctx.kind === 'property') {
      return { suggestions: propertyItems(position.lineNumber, position, ctx) };
    }
    return { suggestions: valueItems(position.lineNumber, position, ctx) };
  },
};

export function installIdeCss() {
  if (disposables.length) return;
  for (const language of STYLE_LANGUAGES) {
    disposables.push(
      monaco.languages.registerCompletionItemProvider(language, cssProvider),
    );
  }
  trackIdeProviderSlot(CSS_SLOT, disposables);
}

export function uninstallIdeCss() {
  disposeIdeProviderSlot(CSS_SLOT);
  disposables.length = 0;
}
