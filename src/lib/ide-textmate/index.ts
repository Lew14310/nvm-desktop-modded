/**
 * TextMate 语法高亮：vscode-oniguruma(WASM) + monaco-textmate Registry + monaco-editor-textmate。
 * 使用 VS Code 官方内置语法（TypeScript/TSX、JavaScript/JSX、HTML、CSS/SCSS/Less、JSON、Markdown、Vue），
 * 配合 themes/dark_plus.json / light_plus.json 里的 tokenColors，得到与本地 VS Code 一致的着色。
 *
 * 按需加载：只有真正打开过的语言才加载对应 grammar 与 WASM，避免进入项目时一次性
 * 编译全部语法造成 CPU 尖峰；未加载的语言继续使用 Monaco Monarch 高亮。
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
let wasmPromise: Promise<void> | null = null;
let registry: Registry | null = null;
let installed = false;
const wired = new Set<string>();
const wiring = new Map<string, Promise<boolean>>();

/** 并发调用共用一次加载；失败时清空 promise 以便下次打开语言时重试 */
function ensureWasmLoaded(): Promise<void> {
  if (wasmReady) return Promise.resolve();
  if (!wasmPromise) {
    wasmPromise = (async () => {
      const response = await fetch(onigWasmUrl);
      if (!response.ok) {
        throw new Error(`onigasm wasm load failed: ${response.status}`);
      }
      await loadWASM(await response.arrayBuffer());
      wasmReady = true;
    })();
    wasmPromise.catch(() => {
      wasmPromise = null;
    });
  }
  return wasmPromise;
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

function getRegistry(): Registry {
  registry ??= createRegistry();
  return registry;
}

/**
 * 按需为单个语言接入 TextMate 分词器（幂等）：
 * 同语言并发调用共用一次加载，失败时保留 Monarch 高亮不影响编辑。
 */
export function ensureIdeTextMate(
  monaco: typeof MonacoNs,
  language: string,
): Promise<boolean> {
  const scopeName = LANGUAGE_SCOPES.get(language);
  if (!scopeName) return Promise.resolve(false);
  if (wired.has(language)) return Promise.resolve(true);
  const pending = wiring.get(language);
  if (pending) return pending;
  const task = (async () => {
    try {
      await ensureWasmLoaded();
      await wireTmGrammars(
        monaco,
        getRegistry(),
        new Map([[language, scopeName]]),
      );
      wired.add(language);
      return true;
    } catch (error) {
      console.warn(
        `[ide-textmate] ${language} 语法加载失败，继续使用 Monarch 高亮`,
        error,
      );
      return false;
    } finally {
      wiring.delete(language);
    }
  })();
  wiring.set(language, task);
  return task;
}

/**
 * 安装按需高亮：监听模型创建 / 语言切换，只为实际打开过的语言加载 grammar。
 * 不在启动时一次性加载全部语法与 WASM。
 */
export function installIdeTextMate(monaco: typeof MonacoNs): void {
  const loadForModel = (model: MonacoNs.editor.ITextModel) => {
    void ensureIdeTextMate(monaco, model.getLanguageId());
  };
  if (!installed) {
    installed = true;
    monaco.editor.onDidCreateModel(loadForModel);
    monaco.editor.onDidChangeModelLanguage(({ model }) => loadForModel(model));
  }
  for (const model of monaco.editor.getModels()) loadForModel(model);
}
