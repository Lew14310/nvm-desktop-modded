/**
 * 自定义片段插件的 Monaco 补全注册：每个启用插件按语言注册提供器，
 * 与内置片段一样按前缀匹配、回车按 snippet 语法展开。
 */
import * as monaco from 'monaco-editor';

import { readCustomPlugins, type IdeCustomSnippet } from './ide-custom-plugins';
import { vueBlockAt } from './vue-sfc-context';

let disposables: { dispose(): void }[] = [];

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
  for (const item of disposables) item.dispose();
  disposables = [];
  if (!builtinSnippetsEnabled) return;
  const plugins = readCustomPlugins().filter((plugin) => plugin.enabled);
  for (const plugin of plugins) {
    for (const language of plugin.languages) {
      disposables.push(
        monaco.languages.registerCompletionItemProvider(language, {
          provideCompletionItems(model, position) {
            const word = model.getWordUntilPosition(position).word;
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
}

export function uninstallIdeCustomSnippets() {
  for (const item of disposables) item.dispose();
  disposables = [];
}
