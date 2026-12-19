/**
 * 代码片段补全：Vue VSCode Snippets / Vue 3 Snippets / 内置 Vue 3、React、JS、HTML 片段。
 * 输入片段前缀时出现，回车按 VS Code snippet 语法展开（占位符可 Tab 跳转）。
 */
import * as monaco from 'monaco-editor';

import {
  HTML_SNIPPETS,
  JS_SNIPPETS,
  REACT_SNIPPETS,
  VUE_SNIPPETS,
  type IdeSnippet,
} from './ide-snippets-data';
import { VUE_SCRIPT_SNIPPET_NAMES } from './ide-vue';
import {
  disposeIdeProviderSlot,
  trackIdeProviderSlot,
} from './ide-provider-registry';
import { isVueScriptSetupAt, vueBlockAt } from './vue-sfc-context';

type SnippetScope = {
  /** Monaco 语言 id */
  languages: string[];
  snippets: IdeSnippet[];
};

const SCOPES: SnippetScope[] = [
  { languages: ['vue'], snippets: VUE_SNIPPETS },
  {
    languages: [
      'javascript',
      'typescript',
      'javascriptreact',
      'typescriptreact',
    ],
    snippets: [...JS_SNIPPETS, ...REACT_SNIPPETS],
  },
  { languages: ['html'], snippets: HTML_SNIPPETS },
];

const SNIPPETS_SLOT = 'completion:snippets';
const disposables: { dispose(): void }[] = [];

function buildItems(
  monacoNs: typeof monaco,
  snippets: IdeSnippet[],
  word: string,
  position: monaco.Position,
): monaco.languages.CompletionItem[] {
  const lower = word.toLowerCase();
  const start = position.column - word.length;
  const range = new monacoNs.Range(
    position.lineNumber,
    start,
    position.lineNumber,
    position.column,
  );
  const items: monaco.languages.CompletionItem[] = [];
  for (const snippet of snippets) {
    for (const prefix of snippet.prefixes) {
      const prefixLower = prefix.toLowerCase();
      // 空词（手动 Ctrl+Space）或前缀匹配；不按子串匹配，避免刷屏
      if (lower && !prefixLower.startsWith(lower)) continue;
      items.push({
        label: {
          label: prefix,
          description: snippet.source,
          detail: ` ${snippet.description}`,
        },
        kind: monacoNs.languages.CompletionItemKind.Snippet,
        detail: `${snippet.source} · ${snippet.description}`,
        documentation: {
          value: `\`\`\`\n${snippet.body}\n\`\`\``,
        },
        insertText: snippet.body,
        insertTextRules:
          monacoNs.languages.CompletionItemInsertTextRule.InsertAsSnippet,
        filterText: prefix,
        // 排在原生候选（标签 / 属性 / Tailwind / Emmet）之后，避免 `<di` 时片段盖住 `div` 标签
        sortText: `3_${prefix.toLowerCase()}`,
        range,
      });
      break;
    }
  }
  return items;
}

export function installIdeSnippets() {
  if (disposables.length) return;
  for (const scope of SCOPES) {
    for (const language of scope.languages) {
      disposables.push(
        monaco.languages.registerCompletionItemProvider(language, {
          provideCompletionItems(model, position) {
            const word = model.getWordUntilPosition(position).word;
            // 空词（刚输入空格 / `.` 之后）不给片段：否则会盖住 TS 成员、CSS 属性等真正的候选
            if (!word) return { suggestions: [] };
            let snippets = scope.snippets;
            if (model.getLanguageId() === 'vue') {
              const text = model.getValue();
              const offset = model.getOffsetAt(position);
              const block = vueBlockAt(text, offset);
              // Vue 文件的 style 段只留 CSS 自己的候选
              if (block === 'style') return { suggestions: [] };
              // <script setup> 里组合式片段由 ide-vue 提供；去掉同前缀的选项式 / 模板片段，避免同一前缀两条
              if (block === 'script' && isVueScriptSetupAt(text, offset)) {
                snippets = snippets.filter(
                  (snippet) =>
                    !snippet.prefixes.some((prefix) =>
                      VUE_SCRIPT_SNIPPET_NAMES.has(prefix),
                    ),
                );
              }
            }
            const suggestions = buildItems(monaco, snippets, word, position);
            return { suggestions };
          },
        }),
      );
    }
  }
  trackIdeProviderSlot(SNIPPETS_SLOT, disposables);
}

export function uninstallIdeSnippets() {
  disposeIdeProviderSlot(SNIPPETS_SLOT);
  disposables.length = 0;
}
