/**
 * 自定义片段插件的 Monaco 补全注册：每个启用插件按语言注册提供器，
 * 与内置片段一样按前缀匹配、回车按 snippet 语法展开。
 */
import * as monaco from 'monaco-editor';

import { readCustomPlugins, type IdeCustomSnippet } from './ide-custom-plugins';
import {
  disposeIdeProviderSlot,
  trackIdeProviderSlot,
} from './ide-provider-registry';
import { vueBlockAt } from './vue-sfc-context';

const CUSTOM_SNIPPETS_SLOT = 'completion:custom-snippets';
let disposables: { dispose(): void }[] = [];

/** 并入已输入前缀的符号：Monaco 词法不把 @ # $ : 算进 word（如 Vue 的 @click） */
const PREFIX_SYMBOL_PATTERN = /[@#$:]+$/;
const PREFIX_TRIGGER_CHARACTERS = ['@', '#', '$', ':'];

/**
 * 读取光标前已输入的前缀。Monaco 的 getWordUntilPosition 对 `@` 返回空串，
 * 这里把紧邻的符号并入词首：`@` → `@`，`@c` → `@c`，`clg` 保持原样。
 */
function readTypedPrefix(
  model: monaco.editor.ITextModel,
  position: monaco.Position,
): string {
  const { word, startColumn } = model.getWordUntilPosition(position);
  const line = model.getLineContent(position.lineNumber);
  const head = word ? startColumn - 1 : position.column - 1;
  const symbols = PREFIX_SYMBOL_PATTERN.exec(line.slice(0, head))?.[0] ?? '';
  return `${symbols}${word}`;
}

function buildCustomItems(
  snippets: IdeCustomSnippet[],
  pluginName: string,
  language: string,
  word: string,
  position: monaco.Position,
): monaco.languages.CompletionItem[] {
  const lower = word.toLowerCase();
  const start = position.column - word.length;
  const range = new monaco.Range(
    position.lineNumber,
    start,
    position.lineNumber,
    position.column,
  );
  const items: monaco.languages.CompletionItem[] = [];
  for (const snippet of snippets) {
    // 片段级 languages / scope：只在该语言下提供，缺省跟随插件语言
    const snippetLanguages = snippet.languages;
    if (snippetLanguages?.length && !snippetLanguages.includes(language)) {
      continue;
    }
    const prefixLower = snippet.prefix.toLowerCase();
    if (lower && !prefixLower.startsWith(lower)) continue;
    items.push({
      label: {
        label: snippet.prefix,
        description: pluginName,
        detail: snippet.description ? ` ${snippet.description}` : '',
      },
      kind: monaco.languages.CompletionItemKind.Snippet,
      detail: snippet.description
        ? `${pluginName} · ${snippet.description}`
        : pluginName,
      documentation: { value: `\`\`\`\n${snippet.body}\n\`\`\`` },
      insertText: snippet.body,
      insertTextRules:
        monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
      filterText: snippet.prefix,
      sortText: `3_custom_${prefixLower}`,
      range,
    });
  }
  return items;
}

/** 按当前已保存且启用的自定义插件重建补全提供器；内置片段能力关闭时不注册 */
export function refreshIdeCustomSnippets(builtinSnippetsEnabled = true) {
  disposeIdeProviderSlot(CUSTOM_SNIPPETS_SLOT);
  disposables = [];
  if (!builtinSnippetsEnabled) return;
  const plugins = readCustomPlugins().filter((plugin) => plugin.enabled);
  for (const plugin of plugins) {
    for (const language of plugin.languages) {
      disposables.push(
        monaco.languages.registerCompletionItemProvider(language, {
          triggerCharacters: PREFIX_TRIGGER_CHARACTERS,
          provideCompletionItems(model, position) {
            const word = readTypedPrefix(model, position);
            if (!word) return { suggestions: [] };
            if (model.getLanguageId() === 'vue') {
              const offset = model.getOffsetAt(position);
              if (vueBlockAt(model.getValue(), offset) === 'style') {
                return { suggestions: [] };
              }
            }
            return {
              suggestions: buildCustomItems(
                plugin.snippets,
                plugin.name,
                language,
                word,
                position,
              ),
            };
          },
        }),
      );
    }
  }
  trackIdeProviderSlot(CUSTOM_SNIPPETS_SLOT, disposables);
}

export function uninstallIdeCustomSnippets() {
  disposeIdeProviderSlot(CUSTOM_SNIPPETS_SLOT);
  disposables = [];
}
