/**
 * TextMate 语法高亮：vscode-oniguruma(WASM) + monaco-textmate Registry + monaco-editor-textmate。
 * 使用 VS Code 官方内置语法（TypeScript/TSX、JavaScript/JSX、HTML、CSS/SCSS/Less、JSON、Markdown、Vue），
 * 配合 themes/dark_plus.json / light_plus.json 里的 tokenColors，得到与本地 VS Code 一致的着色。
 */
import { wireTmGrammars } from 'monaco-editor-textmate';
import { Registry } from 'monaco-textmate';
import type * as MonacoNs from 'monaco-editor';
import { loadWASM, onigWasmUrl } from './onig';

type GrammarJson = { scopeName?: string; patterns?: unknown[] };

const GRAMMAR_LOADERS: Record<string, () => Promise<{ default: GrammarJson }>> =
  {
    'source.ts': () => import('./grammars/typescript.json'),
    'source.tsx': () => import('./grammars/typescriptreact.json'),
    'source.js': () => import('./grammars/javascript.json'),
    'source.js.jsx': () => import('./grammars/javascriptreact.json'),
    'source.css': () => import('./grammars/css.json'),
    'source.css.scss': () => import('./grammars/scss.json'),
    'source.css.less': () => import('./grammars/less.json'),
    'text.html.basic': () => import('./grammars/html.json'),
    'source.json': () => import('./grammars/json.json'),
    'text.html.markdown': () => import('./grammars/markdown.json'),
    'text.html.vue': () => import('./grammars/vue.json'),
  };

/** Monaco 语言 id → TextMate 语法 scopeName */
const LANGUAGE_SCOPES = new Map<string, string>([
  // .tsx / .jsx 共用 typescript / javascript 语言 id，直接用 React 语法（兼容纯 TS/JS + JSX）
  ['typescript', 'source.tsx'],
  ['javascript', 'source.js.jsx'],
  ['typescriptreact', 'source.tsx'],
  ['javascriptreact', 'source.js.jsx'],
  ['vue', 'text.html.vue'],
  ['css', 'source.css'],
  ['scss', 'source.css.scss'],
  ['less', 'source.css.less'],
  ['html', 'text.html.basic'],
  ['json', 'source.json'],
  ['markdown', 'text.html.markdown'],
]);

/** 由 TextMate 接管的 Monaco 语言 id（其余语言继续用 Monarch 高亮） */
export const TEXTMATE_LANGUAGES = Array.from(LANGUAGE_SCOPES.keys());

let wasmReady = false;
let pending: Promise<boolean> | null = null;

async function ensureWasmLoaded(): Promise<void> {
  if (wasmReady) return;
  const response = await fetch(onigWasmUrl);
  if (!response.ok) {
    throw new Error(`onigasm wasm load failed: ${response.status}`);
  }
  await loadWASM(await response.arrayBuffer());
  wasmReady = true;
}

function emptyGrammar(scopeName: string): string {
  return JSON.stringify({ scopeName, patterns: [], repository: {} });
}

function createRegistry(): Registry {
  return new Registry({
    getGrammarDefinition: async (scopeName: string) => {
      const loader = GRAMMAR_LOADERS[scopeName];
      if (!loader) {
        // 语法里 include 到未内置的 scope（如 markdown 里的各种语言）时给空语法兜底
        return { format: 'json', content: emptyGrammar(scopeName) };
      }
      const module = await loader();
      return {
        format: 'json',
        content: JSON.stringify(module.default),
      };
    },
  });
}

/**
 * 安装 TextMate 分词器（幂等）：加载 onigasm WASM 后把各语言注册到 monaco-editor-textmate。
 * 任一步失败都保留原 Monarch 分词器，只返回 false 不影响编辑。
 */
export function installIdeTextMate(monaco: typeof MonacoNs): Promise<boolean> {
  if (pending) return pending;
  pending = (async () => {
    try {
      await ensureWasmLoaded();
      const registry = createRegistry();
      await wireTmGrammars(monaco, registry, LANGUAGE_SCOPES);
      return true;
    } catch (error) {
      console.warn(
        '[ide-textmate] TextMate 语法加载失败，继续使用 Monarch 高亮',
        error,
      );
      return false;
    }
  })();
  return pending;
}
