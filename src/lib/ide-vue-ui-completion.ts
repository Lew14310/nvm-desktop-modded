/**
 * Vue UI 组件库（Element Plus / Ant Design Vue / Vant）模板补全公共逻辑：
 * - `<el-bu` 这类标签名前缀 → 补全组件标签（成对 / 自闭合）；
 * - 组件标签内部 `<el-button |` → 补全该组件的常用属性与事件；
 * - `ElMes` 这类脚本 API 前缀 → 补全常用 API 调用片段。
 * 各组件库只提供数据，注册 / 注销由各自模块负责（插件面板可逐项开关）。
 */
import * as monaco from 'monaco-editor';

import { isInsideQuotedAttr } from './ide-markup-context';
import {
  disposeIdeProviderSlot,
  trackIdeProviderSlot,
} from './ide-provider-registry';
import { vueBlockAt } from './vue-sfc-context';

const CURSOR = '${0}';

export type UiTag = {
  name: string;
  detail?: string;
  /** 自闭合插入（如 `<el-input />`），默认成对插入 */
  selfClosing?: boolean;
};

export type UiAttr = {
  name: string;
  detail?: string;
  /** 带占位符的插入文本，缺省直接插入属性名 */
  body?: string;
};

export type UiApi = {
  name: string;
  detail: string;
  body: string;
};

export type VueUiLibraryConfig = {
  /** 用于 sortText / 提示排序的短标识 */
  id: string;
  /** 本库标签名前缀（如 `el-`），用于判断光标所在标签归属 */
  tagPrefixes: string[];
  tags: UiTag[];
  /** 所有本库标签都适用的属性 */
  attrs?: UiAttr[];
  /** 指定标签的属性与事件 */
  tagAttrs?: Record<string, UiAttr[]>;
  /** 脚本里的常用 API 片段 */
  apis?: UiApi[];
};

function linePrefix(
  model: monaco.editor.ITextModel,
  position: monaco.Position,
) {
  return model
    .getLineContent(position.lineNumber)
    .slice(0, position.column - 1);
}

function belongsToLibrary(tagName: string, prefixes: string[]) {
  const lower = tagName.toLowerCase();
  return prefixes.some((prefix) => lower.startsWith(prefix.toLowerCase()));
}

function attrSuggestions(
  attr: UiAttr,
  tagName: string,
  range: monaco.IRange,
  config: VueUiLibraryConfig,
): monaco.languages.CompletionItem {
  const detail = attr.detail ?? `${tagName} 属性`;
  return {
    label: { label: attr.name, description: detail },
    kind: monaco.languages.CompletionItemKind.Property,
    detail,
    insertText: attr.body ?? attr.name,
    insertTextRules:
      monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
    filterText: attr.name,
    sortText: `0_attr_${config.id}_${attr.name}`,
    range,
  };
}

function apiSuggestions(
  model: monaco.editor.ITextModel,
  position: monaco.Position,
  config: VueUiLibraryConfig,
) {
  const apis = config.apis ?? [];
  if (!apis.length) return [];
  const typed = model.getWordUntilPosition(position).word;
  if (!typed) return [];
  const lower = typed.toLowerCase();
  const startColumn = position.column - typed.length;
  const range = new monaco.Range(
    position.lineNumber,
    startColumn,
    position.lineNumber,
    position.column,
  );
  const items: monaco.languages.CompletionItem[] = [];
  for (const api of apis) {
    if (!api.name.toLowerCase().startsWith(lower)) continue;
    items.push({
      label: { label: api.name, description: api.detail },
      kind: monaco.languages.CompletionItemKind.Snippet,
      detail: api.detail,
      documentation: { value: `\`\`\`\n${api.body}\n\`\`\`` },
      insertText: api.body,
      insertTextRules:
        monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
      filterText: api.name,
      sortText: `9_${config.id}_api_${api.name}`,
      range,
    });
  }
  return items;
}

function templateSuggestions(
  model: monaco.editor.ITextModel,
  position: monaco.Position,
  config: VueUiLibraryConfig,
) {
  const text = model.getValue();
  const offset = model.getOffsetAt(position);
  const before = linePrefix(model, position);
  const lastLt = text.lastIndexOf('<', offset - 1);
  const lastGt = text.lastIndexOf('>', offset - 1);
  const inTag = lastLt > lastGt;

  if (inTag) {
    const sinceLt = text.slice(lastLt + 1, offset);
    // 还在拼标签名（`<el-bu`）：补全本库组件标签
    if (/^[A-Za-z][\w-]*$/.test(sinceLt)) {
      const typed = sinceLt.toLowerCase();
      const startColumn = position.column - sinceLt.length;
      const range = new monaco.Range(
        position.lineNumber,
        startColumn,
        position.lineNumber,
        position.column,
      );
      const items: monaco.languages.CompletionItem[] = [];
      for (const tag of config.tags) {
        if (!tag.name.toLowerCase().startsWith(typed)) continue;
        const exact = tag.name.toLowerCase() === typed;
        const insertText = tag.selfClosing
          ? `${tag.name} />`
          : `${tag.name}>${CURSOR}</${tag.name}>`;
        items.push({
          label: {
            label: tag.name,
            description: tag.detail ?? config.id,
          },
          kind: monaco.languages.CompletionItemKind.Snippet,
          detail: tag.detail ?? `${config.id} 组件`,
          insertText,
          insertTextRules:
            monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          filterText: tag.name,
          // 完全匹配优先；短名优先（`el-ca` 时 el-card 在 el-carousel 前）
          sortText: `${exact ? '0' : '1'}_${config.id}_${String(tag.name.length).padStart(2, '0')}_${tag.name}`,
          range,
        });
      }
      return items;
    }

    // 标签内部：在写属性 / 事件名
    const tagMatch = /^([A-Za-z][\w-]*)/.exec(sinceLt);
    if (!tagMatch) return [];
    const tagName = tagMatch[1]!;
    if (!belongsToLibrary(tagName, config.tagPrefixes)) return [];
    if (sinceLt.length <= tagName.length) return [];
    const insideQuote = isInsideQuotedAttr(text.slice(lastLt + 1, offset));
    if (insideQuote || /=\s*$/.test(before)) return [];
    const typedAttr = /([@:#.\w-]*)$/.exec(before)?.[1] ?? '';
    const startColumn = position.column - typedAttr.length;
    const range = new monaco.Range(
      position.lineNumber,
      startColumn,
      position.lineNumber,
      position.column,
    );
    const seen = new Set<string>();
    const candidates: UiAttr[] = [];
    for (const attr of [
      ...(config.tagAttrs?.[tagName] ?? []),
      ...(config.attrs ?? []),
    ]) {
      if (seen.has(attr.name)) continue;
      seen.add(attr.name);
      candidates.push(attr);
    }
    const lowerTyped = typedAttr.toLowerCase();
    const items: monaco.languages.CompletionItem[] = [];
    for (const attr of candidates) {
      if (lowerTyped && !attr.name.toLowerCase().startsWith(lowerTyped)) {
        continue;
      }
      items.push(attrSuggestions(attr, tagName, range, config));
    }
    return items;
  }

  // 标签外部：只有紧跟在 `<` 后输入了标签名前缀才补全本库标签
  const tagTypedMatch = /([A-Za-z][\w-]*)$/.exec(before);
  if (!tagTypedMatch) return [];
  if (before[tagTypedMatch.index - 1] !== '<') return [];
  const tagTyped = tagTypedMatch[1]!;
  const typedLower = tagTyped.toLowerCase();
  if (
    !config.tagPrefixes.some(
      (prefix) =>
        typedLower.startsWith(prefix.toLowerCase()) ||
        prefix.toLowerCase().startsWith(typedLower),
    )
  ) {
    return [];
  }
  const startColumn = position.column - tagTyped.length;
  const range = new monaco.Range(
    position.lineNumber,
    startColumn,
    position.lineNumber,
    position.column,
  );
  const items: monaco.languages.CompletionItem[] = [];
  for (const tag of config.tags) {
    const lower = tag.name.toLowerCase();
    if (!lower.startsWith(typedLower)) continue;
    const exact = lower === typedLower;
    items.push({
      label: { label: tag.name, description: tag.detail ?? config.id },
      kind: monaco.languages.CompletionItemKind.Snippet,
      detail: tag.detail ?? `${config.id} 组件`,
      insertText: tag.selfClosing
        ? `${tag.name} />`
        : `${tag.name}>${CURSOR}</${tag.name}>`,
      insertTextRules:
        monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
      filterText: tag.name,
      sortText: `${exact ? '0' : '1'}_${config.id}_${String(tag.name.length).padStart(2, '0')}_${tag.name}`,
      range,
    });
  }
  return items;
}

/** 注册一个 Vue UI 库的 Monaco 补全提供器，返回可注销的 disposable */
export function registerVueUiCompletion(config: VueUiLibraryConfig): {
  dispose(): void;
} {
  const disposables: { dispose(): void }[] = [];
  for (const language of ['vue', 'html', 'javascript', 'typescript']) {
    disposables.push(
      monaco.languages.registerCompletionItemProvider(language, {
        triggerCharacters: ['<', ' ', ':', '@', '.', '-', '#'],
        provideCompletionItems(model, position) {
          const languageId = model.getLanguageId();
          if (languageId === 'vue') {
            const block = vueBlockAt(
              model.getValue(),
              model.getOffsetAt(position),
            );
            if (block === 'style') return { suggestions: [] };
            if (block === 'script') {
              return {
                suggestions: apiSuggestions(model, position, config),
              };
            }
            return {
              suggestions: templateSuggestions(model, position, config),
            };
          }
          if (languageId === 'html') {
            return {
              suggestions: templateSuggestions(model, position, config),
            };
          }
          return {
            suggestions: apiSuggestions(model, position, config),
          };
        },
      }),
    );
  }
  const slot = `completion:vue-ui:${config.id}`;
  trackIdeProviderSlot(slot, disposables);
  return {
    dispose() {
      disposeIdeProviderSlot(slot);
      disposables.length = 0;
    },
  };
}
