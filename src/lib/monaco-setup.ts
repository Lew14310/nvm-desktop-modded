/**
 * Monaco 0.58 的接入配置：worker 装载、React 类型注入、Vue 语法高亮、主题。
 * 只在网页版 IDE 的懒加载 chunk 里被引用，不影响主包体积。
 */
import * as monaco from 'monaco-editor';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
import CssWorker from 'monaco-editor/language/css/css.worker?worker';
import HtmlWorker from 'monaco-editor/language/html/html.worker?worker';
import JsonWorker from 'monaco-editor/language/json/json.worker?worker';
import TsWorker from 'monaco-editor/language/typescript/ts.worker?worker';

import { installIdeIntellisense } from './ide-intellisense';
import { installIdeLanguages } from './ide-languages';

import csstypeTypes from '../../node_modules/csstype/index.d.ts?raw';
import reactGlobalTypes from '../../node_modules/@types/react/global.d.ts?raw';
import reactIndexTypes from '../../node_modules/@types/react/index.d.ts?raw';
import reactJsxRuntimeTypes from '../../node_modules/@types/react/jsx-runtime.d.ts?raw';

export type Monaco = typeof monaco;

/** 与 app 主题色系一致的两个 Monaco 主题名 */
export const IDE_THEME_DARK = 'nvmd-ide-dark';
export const IDE_THEME_LIGHT = 'nvmd-ide-light';

/** React 类型在虚拟文件系统里的位置：TS worker 从任意文件向上找 /node_modules 都能命中 */
const EXTRA_LIBS: [content: string, path: string][] = [
  [reactGlobalTypes, 'file:///node_modules/@types/react/global.d.ts'],
  [reactIndexTypes, 'file:///node_modules/@types/react/index.d.ts'],
  [reactJsxRuntimeTypes, 'file:///node_modules/@types/react/jsx-runtime.d.ts'],
  [csstypeTypes, 'file:///node_modules/csstype/index.d.ts'],
];

/** Vue SFC 的 Monarch 语法：模板标签 + script / style 段按 lang 选择对应语言高亮 */
const vueLanguage: monaco.languages.IMonarchLanguage = {
  defaultToken: '',
  tokenPostfix: '.vue',
  tokenizer: {
    root: [
      [/\{\{/, 'variable', '@mustache'],
      // script：lang="ts" 走 TypeScript 词法器，其余走 JavaScript
      [
        /<script\b(?=[^>]*\blang\s*=\s*["']tsx?["'])[^>]*>/,
        {
          token: 'tag',
          next: '@scriptEmbeddedTs',
          nextEmbedded: 'text/typescript',
        },
      ],
      [
        /<script\b[^>]*>/,
        {
          token: 'tag',
          next: '@scriptEmbedded',
          nextEmbedded: 'text/javascript',
        },
      ],
      // style：lang="scss"/"less" 走对应词法器，其余走 CSS
      [
        /<style\b(?=[^>]*\blang\s*=\s*["'](?:scss|sass)["'])[^>]*>/,
        {
          token: 'tag',
          next: '@scssEmbedded',
          nextEmbedded: 'text/x-scss',
        },
      ],
      [
        /<style\b(?=[^>]*\blang\s*=\s*["']less["'])[^>]*>/,
        {
          token: 'tag',
          next: '@lessEmbedded',
          nextEmbedded: 'text/x-less',
        },
      ],
      [
        /<style\b[^>]*>/,
        {
          token: 'tag',
          next: '@styleEmbedded',
          nextEmbedded: 'text/css',
        },
      ],
      [/<!--/, 'comment', '@comment'],
      [/<\/?[A-Za-z][\w.:-]*/, 'tag', '@tag'],
      [/[^<{]+/, ''],
      [/[<{]/, ''],
    ],
    mustache: [
      [/\}\}/, 'variable', '@pop'],
      [/[^}]+/, 'variable'],
      [/\}/, 'variable'],
    ],
    comment: [
      [/-->/, 'comment', '@pop'],
      [/[^-]+/, 'comment'],
      [/-/, 'comment'],
    ],
    tag: [
      [/\s*\/?>/, 'tag', '@pop'],
      [/v-[\w:.-]+/, 'attribute.name'],
      [/[:@#][\w:.-]+/, 'attribute.name'],
      [/"([^"]*)"/, 'attribute.value'],
      [/'([^']*)'/, 'attribute.value'],
      [/[\w:.-]+/, 'attribute.name'],
      [/=/, 'delimiter'],
      [/\s+/, ''],
      [/./, ''],
    ],
    scriptEmbedded: [
      [/<\/script/, { token: '@rematch', next: '@pop', nextEmbedded: '@pop' }],
      [/[^<]+/, ''],
      [/</, ''],
    ],
    scriptEmbeddedTs: [
      [/<\/script/, { token: '@rematch', next: '@pop', nextEmbedded: '@pop' }],
      [/[^<]+/, ''],
      [/</, ''],
    ],
    styleEmbedded: [
      [/<\/style/, { token: '@rematch', next: '@pop', nextEmbedded: '@pop' }],
      [/[^<]+/, ''],
      [/</, ''],
    ],
    scssEmbedded: [
      [/<\/style/, { token: '@rematch', next: '@pop', nextEmbedded: '@pop' }],
      [/[^<]+/, ''],
      [/</, ''],
    ],
    lessEmbedded: [
      [/<\/style/, { token: '@rematch', next: '@pop', nextEmbedded: '@pop' }],
      [/[^<]+/, ''],
      [/</, ''],
    ],
  },
};

let initialized = false;

function installWorkers() {
  self.MonacoEnvironment = {
    getWorker(_workerId, label) {
      switch (label) {
        case 'json':
          return new JsonWorker();
        case 'css':
        case 'scss':
        case 'less':
          return new CssWorker();
        case 'html':
        case 'handlebars':
        case 'razor':
          return new HtmlWorker();
        case 'typescript':
        case 'javascript':
          return new TsWorker();
        default:
          return new EditorWorker();
      }
    },
  };
}

function installVueLanguage() {
  if (!monaco.languages.getLanguages().some((item) => item.id === 'vue')) {
    monaco.languages.register({
      id: 'vue',
      extensions: ['.vue'],
      aliases: ['Vue', 'vue'],
    });
  }
  // 每次都重设：HMR 更新语法后已注册的 vue 语言也要拿到新规则
  monaco.languages.setMonarchTokensProvider('vue', vueLanguage);
  monaco.languages.setLanguageConfiguration('vue', {
    comments: { lineComment: '//', blockComment: ['<!--', '-->'] },
    brackets: [
      ['{', '}'],
      ['[', ']'],
      ['(', ')'],
      ['<', '>'],
    ],
    autoClosingPairs: [
      { open: '{', close: '}' },
      { open: '[', close: ']' },
      { open: '(', close: ')' },
      { open: '"', close: '"' },
      { open: "'", close: "'" },
    ],
    surroundingPairs: [
      { open: '{', close: '}' },
      { open: '[', close: ']' },
      { open: '(', close: ')' },
      { open: '"', close: '"' },
      { open: "'", close: "'" },
    ],
  });
}

function installTypeScript() {
  const { typescriptDefaults, javascriptDefaults } = monaco.typescript;
  const compilerOptions = {
    target: monaco.typescript.ScriptTarget.ESNext,
    module: monaco.typescript.ModuleKind.ESNext,
    moduleResolution: monaco.typescript.ModuleResolutionKind.NodeJs,
    jsx: monaco.typescript.JsxEmit.ReactJSX,
    // 让 .vue / .tsx 这类非 .ts 后缀的 model 也进 TS 服务
    allowNonTsExtensions: true,
    allowJs: true,
    checkJs: false,
    esModuleInterop: true,
    allowSyntheticDefaultImports: true,
    resolveJsonModule: true,
    skipLibCheck: true,
    strict: true,
  };
  for (const defaults of [typescriptDefaults, javascriptDefaults]) {
    defaults.setCompilerOptions(compilerOptions);
    defaults.setDiagnosticsOptions({
      noSemanticValidation: false,
      noSyntaxValidation: false,
    });
    // 打开的文件没聚焦时也同步给 worker，跨文件 import 才能解析
    defaults.setEagerModelSync(true);
    for (const [content, path] of EXTRA_LIBS) {
      defaults.addExtraLib(content, path);
    }
  }
}

function installThemes() {
  monaco.editor.defineTheme(IDE_THEME_DARK, {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'function', foreground: 'DCDCAA' },
      { token: 'identifier', foreground: '9CDCFE' },
      { token: 'variable', foreground: '9CDCFE' },
    ],
    colors: {
      'editor.background': '#0d131c',
      'editor.foreground': '#d7e0ea',
      'editor.lineHighlightBackground': '#ffffff08',
      'editor.lineHighlightBorder': '#00000000',
      'editorLineNumber.foreground': '#3d4a5e',
      'editorLineNumber.activeForeground': '#93a6c0',
      'editor.selectionBackground': '#2f4a6b99',
      'editor.inactiveSelectionBackground': '#2f4a6b44',
      'editorCursor.foreground': '#38bdf8',
      'editorIndentGuide.background1': '#ffffff12',
      'editorIndentGuide.activeBackground1': '#ffffff2c',
      'editorWhitespace.foreground': '#ffffff14',
      'editorWidget.background': '#121b28',
      'editorWidget.border': '#ffffff1a',
      'editorSuggestWidget.background': '#121b28',
      'editorSuggestWidget.border': '#ffffff1a',
      'editorSuggestWidget.selectedBackground': '#1e3247',
      'editorHoverWidget.background': '#121b28',
      'editorHoverWidget.border': '#ffffff1a',
      'editorBracketHighlight.foreground1': '#7dd3fc',
      'editorBracketHighlight.foreground2': '#c4b5fd',
      'editorBracketHighlight.foreground3': '#86efac',
      focusBorder: '#38bdf866',
      'scrollbarSlider.background': '#ffffff14',
      'scrollbarSlider.hoverBackground': '#ffffff24',
      'scrollbarSlider.activeBackground': '#ffffff30',
    },
  });
  monaco.editor.defineTheme(IDE_THEME_LIGHT, {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'function', foreground: '795E26' },
      { token: 'identifier', foreground: '001080' },
      { token: 'variable', foreground: '001080' },
    ],
    colors: {
      'editor.background': '#ffffff',
      'editor.foreground': '#1f2937',
      'editor.lineHighlightBackground': '#0f172a08',
      'editor.lineHighlightBorder': '#00000000',
      'editorLineNumber.foreground': '#9aa6b8',
      'editorLineNumber.activeForeground': '#3f4c60',
      'editor.selectionBackground': '#bfdbfe99',
      'editor.inactiveSelectionBackground': '#bfdbfe55',
      'editorCursor.foreground': '#2563eb',
      'editorIndentGuide.background1': '#0f172a12',
      'editorIndentGuide.activeBackground1': '#0f172a2e',
      'editorWidget.background': '#ffffff',
      'editorWidget.border': '#e2e8f0',
      'editorSuggestWidget.background': '#ffffff',
      'editorSuggestWidget.border': '#e2e8f0',
      'editorSuggestWidget.selectedBackground': '#eff6ff',
      'editorHoverWidget.background': '#ffffff',
      'editorHoverWidget.border': '#e2e8f0',
      focusBorder: '#2563eb66',
    },
  });
}

/** 幂等初始化：重复调用只会配置一次，返回同一份 monaco 命名空间 */
export function setupMonaco(): Monaco {
  if (!initialized) {
    initialized = true;
    installWorkers();
    installIdeLanguages();
    installVueLanguage();
    installTypeScript();
    installThemes();
    installIdeIntellisense();
  }
  return monaco;
}

/** 当前界面主题对应的 Monaco 主题名 */
export function ideThemeName(dark: boolean): string {
  return dark ? IDE_THEME_DARK : IDE_THEME_LIGHT;
}
