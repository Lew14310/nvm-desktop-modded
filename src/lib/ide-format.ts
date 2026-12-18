/**
 * Prettier 格式化：动态加载 prettier/standalone 与各语言插件（首次格式化才下载 chunk），
 * 注册到 Monaco 的文档格式化提供器；快捷键 Shift+Alt+F / 右键「格式化文档」触发。
 */
import * as monaco from 'monaco-editor';
import type { Options, Plugin } from 'prettier';
import { toast } from 'sonner';

type ParserId =
  | 'babel'
  | 'typescript'
  | 'json'
  | 'css'
  | 'html'
  | 'vue'
  | 'markdown';

const PARSER_BY_LANGUAGE: Record<string, ParserId> = {
  javascript: 'babel',
  javascriptreact: 'babel',
  typescript: 'typescript',
  typescriptreact: 'typescript',
  json: 'json',
  jsonc: 'json',
  json5: 'json',
  css: 'css',
  scss: 'css',
  less: 'css',
  html: 'html',
  vue: 'vue',
  markdown: 'markdown',
  mdx: 'markdown',
};

type PrettierBundle = {
  format: (source: string, options: Options) => Promise<string>;
  plugins: Plugin[];
};

let bundle: Promise<PrettierBundle> | null = null;

function loadPrettier(): Promise<PrettierBundle> {
  if (!bundle) {
    const loading = Promise.all([
      import('prettier/standalone'),
      import('prettier/plugins/babel'),
      import('prettier/plugins/estree'),
      import('prettier/plugins/html'),
      import('prettier/plugins/postcss'),
      import('prettier/plugins/typescript'),
      import('prettier/plugins/markdown'),
    ]).then(
      ([standalone, babel, estree, html, postcss, typescript, markdown]) => ({
        format: (source: string, options: Options) =>
          standalone.format(source, options),
        plugins: [babel, estree, html, postcss, typescript, markdown].map(
          (mod) => mod as unknown as Plugin,
        ),
      }),
    );
    bundle = loading;
    // 加载失败允许下次重试
    loading.catch(() => {
      if (bundle === loading) bundle = null;
    });
  }
  return bundle;
}

const PRETTIER_OPTIONS: Options = {
  singleQuote: true,
  semi: true,
  tabWidth: 2,
  useTabs: false,
  printWidth: 80,
  trailingComma: 'all',
  bracketSpacing: true,
  arrowParens: 'always',
  endOfLine: 'lf',
  htmlWhitespaceSensitivity: 'ignore',
  vueIndentScriptAndStyle: false,
};

/** 用 Prettier 格式化文本；语言不支持或格式化失败时返回 null（失败会弹提示） */
export async function formatIdeSource(
  language: string,
  source: string,
  filepath = '',
  tabWidth = 2,
): Promise<string | null> {
  const parser = PARSER_BY_LANGUAGE[language];
  if (!parser) return null;
  try {
    const { format, plugins } = await loadPrettier();
    return await format(source, {
      ...PRETTIER_OPTIONS,
      tabWidth: Math.max(2, Math.min(8, tabWidth)),
      parser,
      plugins,
      filepath,
    });
  } catch (error) {
    toast.error(
      `Prettier 格式化失败：${error instanceof Error ? error.message : String(error)}`,
    );
    return null;
  }
}

let disposables: { dispose(): void }[] = [];

export function installIdeFormat() {
  if (disposables.length) return;
  for (const language of Object.keys(PARSER_BY_LANGUAGE)) {
    disposables.push(
      monaco.languages.registerDocumentFormattingEditProvider(language, {
        displayName: 'Prettier',
        async provideDocumentFormattingEdits(model) {
          const source = model.getValue();
          const formatted = await formatIdeSource(
            model.getLanguageId(),
            source,
            model.uri.path,
            model.getOptions().tabSize,
          );
          if (formatted === null || formatted === source) return [];
          return [{ range: model.getFullModelRange(), text: formatted }];
        },
      }),
    );
  }
}

export function uninstallIdeFormat() {
  for (const item of disposables) item.dispose();
  disposables = [];
}
