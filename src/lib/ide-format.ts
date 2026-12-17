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
  typescript: 'typescript',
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

let installed = false;

export function installIdeFormat() {
  if (installed) return;
  installed = true;
  for (const language of Object.keys(PARSER_BY_LANGUAGE)) {
    monaco.languages.registerDocumentFormattingEditProvider(language, {
      displayName: 'Prettier',
      async provideDocumentFormattingEdits(model) {
        const parser = PARSER_BY_LANGUAGE[model.getLanguageId()];
        if (!parser) return [];
        try {
          const { format, plugins } = await loadPrettier();
          const source = model.getValue();
          const formatted = await format(source, {
            parser,
            plugins,
            filepath: model.uri.path,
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
          });
          if (formatted === source) return [];
          return [{ range: model.getFullModelRange(), text: formatted }];
        } catch (error) {
          toast.error(
            `Prettier 格式化失败：${error instanceof Error ? error.message : String(error)}`,
          );
          return [];
        }
      },
    });
  }
}
