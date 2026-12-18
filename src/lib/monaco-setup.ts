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
import { installIdeTextMate } from './ide-textmate';
import { vscodeThemeRules } from './ide-textmate/theme';
import darkPlusTheme from './ide-textmate/themes/dark_plus.json';
import lightPlusTheme from './ide-textmate/themes/light_plus.json';

import csstypeTypes from '../../node_modules/csstype/index.d.ts?raw';
import reactGlobalTypes from '../../node_modules/@types/react/global.d.ts?raw';
import reactIndexTypes from '../../node_modules/@types/react/index.d.ts?raw';
import reactJsxRuntimeTypes from '../../node_modules/@types/react/jsx-runtime.d.ts?raw';

export type Monaco = typeof monaco;

/** 与 app 主题色系一致的两个 Monaco 主题名 */
export const IDE_THEME_DARK = 'nvmd-ide-dark';
export const IDE_THEME_LIGHT = 'nvmd-ide-light';

/** React 类型在虚拟文件系统里的相对位置：打开项目后会再按项目根目录注入一份（Windows 盘符下才解析得到） */
export const IDE_EXTRA_LIBS: [content: string, relativePath: string][] = [
  [reactGlobalTypes, 'node_modules/@types/react/global.d.ts'],
  [reactIndexTypes, 'node_modules/@types/react/index.d.ts'],
  [reactJsxRuntimeTypes, 'node_modules/@types/react/jsx-runtime.d.ts'],
  [csstypeTypes, 'node_modules/csstype/index.d.ts'],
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
        case 'typescriptreact':
        case 'javascript':
        case 'javascriptreact':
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
  // 与 VS Code 一致：.tsx / .jsx 使用独立语言 id，语言服务器才会按 TSX / JSX 解析
  for (const [id, extensions, aliases] of [
    ['typescriptreact', ['.tsx'], ['TypeScript React', 'tsx']],
    ['javascriptreact', ['.jsx'], ['JavaScript React', 'jsx']],
  ] as const) {
    if (!monaco.languages.getLanguages().some((item) => item.id === id)) {
      monaco.languages.register({
        id,
        extensions: [...extensions],
        aliases: [...aliases],
      });
    }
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

const BASE_COMPILER_OPTIONS = {
  target: monaco.typescript.ScriptTarget.ESNext,
  module: monaco.typescript.ModuleKind.ESNext,
  moduleResolution: monaco.typescript.ModuleResolutionKind.NodeJs,
  jsx: monaco.typescript.JsxEmit.ReactJSX,
  // 让 .vue / .tsx 这类非 .ts 后缀的 model 也进 TS 服务
  allowNonTsExtensions: true,
  allowJs: true,
  esModuleInterop: true,
  allowSyntheticDefaultImports: true,
  resolveJsonModule: true,
  skipLibCheck: true,
  strict: true,
};

export type IdeProjectCompilerOptions = {
  baseUrl?: string;
  paths?: Record<string, string[]>;
};

/** 写入 TS / JS worker 的编译选项（setCompilerOptions 是整份替换，必须带齐基础项） */
function setIdeCompilerOptions(project: IdeProjectCompilerOptions = {}) {
  const { typescriptDefaults, javascriptDefaults } = monaco.typescript;
  typescriptDefaults.setCompilerOptions({
    ...BASE_COMPILER_OPTIONS,
    ...project,
  });
  // JS 也要报未声明变量 / 修改 const 等语义错误；关掉 strict 避免隐式 any 刷屏
  javascriptDefaults.setCompilerOptions({
    ...BASE_COMPILER_OPTIONS,
    ...project,
    checkJs: true,
    strict: false,
  });
}

/** 项目 tsconfig / jsconfig 的 baseUrl 与 paths（由项目加载逻辑读到后应用） */
export function applyIdeProjectCompilerOptions(
  project: IdeProjectCompilerOptions,
): void {
  setIdeCompilerOptions(project);
}

function installTypeScript() {
  const { typescriptDefaults, javascriptDefaults } = monaco.typescript;
  setIdeCompilerOptions();
  for (const defaults of [typescriptDefaults, javascriptDefaults]) {
    defaults.setDiagnosticsOptions({
      noSemanticValidation: false,
      noSyntaxValidation: false,
    });
    // 打开的文件没聚焦时也同步给 worker，跨文件 import 才能解析
    defaults.setEagerModelSync(true);
    for (const [content, relativePath] of IDE_EXTRA_LIBS) {
      defaults.addExtraLib(content, `file:///${relativePath}`);
    }
  }
}

function installThemes() {
  monaco.editor.defineTheme(IDE_THEME_DARK, {
    base: 'vs-dark',
    inherit: true,
    // 前半段是给仍走 Monarch 的语言用的兜底命名；后半段直接来自 VS Code Dark+ 主题 JSON 的 tokenColors
    rules: [
      { token: 'comment', foreground: '6A9955', fontStyle: 'italic' },
      { token: 'keyword', foreground: '569CD6' },
      { token: 'keyword.control', foreground: 'C586C0' },
      { token: 'keyword.operator', foreground: 'D4D4D4' },
      { token: 'string', foreground: 'CE9178' },
      { token: 'string.escape', foreground: 'D7BA7D' },
      { token: 'number', foreground: 'B5CEA8' },
      { token: 'regexp', foreground: 'D16969' },
      { token: 'type', foreground: '4EC9B0' },
      { token: 'type.identifier', foreground: '4EC9B0' },
      { token: 'class', foreground: '4EC9B0' },
      { token: 'namespace', foreground: '4EC9B0' },
      { token: 'function', foreground: 'DCDCAA' },
      { token: 'identifier', foreground: '9CDCFE' },
      { token: 'variable', foreground: '9CDCFE' },
      { token: 'variable.predefined', foreground: '4FC1FF' },
      { token: 'constant', foreground: '4FC1FF' },
      { token: 'key', foreground: '9CDCFE' },
      { token: 'tag', foreground: '569CD6' },
      { token: 'metatag', foreground: '569CD6' },
      { token: 'attribute.name', foreground: '9CDCFE' },
      { token: 'attribute.value', foreground: 'CE9178' },
      { token: 'delimiter', foreground: 'D4D4D4' },
      { token: 'operator', foreground: 'D4D4D4' },
      ...vscodeThemeRules(darkPlusTheme),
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
      'editorHoverWidget.foreground': '#d7e0ea',
      'editorSuggestWidget.foreground': '#d7e0ea',
      'editorSuggestWidget.highlightForeground': '#6ee7b7',
      // 右键菜单 / 命令面板 / 下拉列表：不补这几项会继承透明底，在深色编辑器上直接看不见
      'menu.background': '#121b28',
      'menu.foreground': '#d7e0ea',
      'menu.border': '#ffffff26',
      'menu.separatorBackground': '#ffffff1a',
      'menu.selectionBackground': '#1e3247',
      'menu.selectionForeground': '#f8fafc',
      'menu.selectionBorder': '#34d39966',
      'menu.shadowColor': '#00000099',
      'menu.actionMenuForeground': '#d7e0ea',
      'quickInput.background': '#121b28',
      'quickInput.foreground': '#d7e0ea',
      'quickInputList.focusBackground': '#1e3247',
      'quickInputList.focusForeground': '#f8fafc',
      'quickInputList.focusIconForeground': '#6ee7b7',
      'pickerGroup.foreground': '#6ee7b7',
      'input.background': '#0d1622',
      'input.border': '#ffffff26',
      'input.foreground': '#d7e0ea',
      'inputOption.activeBorder': '#34d399',
      'list.hoverBackground': '#ffffff0d',
      'list.activeSelectionBackground': '#1e3247',
      'list.activeSelectionForeground': '#f8fafc',
      'list.inactiveSelectionBackground': '#172b3e',
      'list.highlightForeground': '#6ee7b7',
      'list.focusOutline': '#34d39966',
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
    // Monarch 兜底命名 + VS Code Light+ 主题 JSON 的 tokenColors
    rules: [
      { token: 'comment', foreground: '008000' },
      { token: 'keyword', foreground: '0000FF' },
      { token: 'keyword.control', foreground: 'AF00DB' },
      { token: 'keyword.operator', foreground: '000000' },
      { token: 'string', foreground: 'A31515' },
      { token: 'string.escape', foreground: 'EE0000' },
      { token: 'number', foreground: '098658' },
      { token: 'regexp', foreground: '811F3F' },
      { token: 'type', foreground: '267F99' },
      { token: 'type.identifier', foreground: '267F99' },
      { token: 'class', foreground: '267F99' },
      { token: 'namespace', foreground: '267F99' },
      { token: 'function', foreground: '795E26' },
      { token: 'identifier', foreground: '001080' },
      { token: 'variable', foreground: '001080' },
      { token: 'variable.predefined', foreground: '0070C1' },
      { token: 'constant', foreground: '0070C1' },
      { token: 'key', foreground: '0451A5' },
      { token: 'tag', foreground: '800000' },
      { token: 'metatag', foreground: '800000' },
      { token: 'attribute.name', foreground: 'E50000' },
      { token: 'attribute.value', foreground: '0451A5' },
      { token: 'delimiter', foreground: '000000' },
      { token: 'operator', foreground: '000000' },
      ...vscodeThemeRules(lightPlusTheme),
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
      'editorHoverWidget.foreground': '#1f2937',
      'editorSuggestWidget.foreground': '#1f2937',
      'editorSuggestWidget.highlightForeground': '#0f766e',
      'menu.background': '#ffffff',
      'menu.foreground': '#1f2937',
      'menu.border': '#cbd5e1',
      'menu.separatorBackground': '#e2e8f0',
      'menu.selectionBackground': '#ccfbf1',
      'menu.selectionForeground': '#0f766e',
      'menu.selectionBorder': '#0d948866',
      'menu.shadowColor': '#0f223033',
      'menu.actionMenuForeground': '#1f2937',
      'quickInput.background': '#ffffff',
      'quickInput.foreground': '#1f2937',
      'quickInputList.focusBackground': '#ccfbf1',
      'quickInputList.focusForeground': '#0f766e',
      'quickInputList.focusIconForeground': '#0f766e',
      'pickerGroup.foreground': '#0f766e',
      'input.background': '#ffffff',
      'input.border': '#cbd5e1',
      'input.foreground': '#1f2937',
      'inputOption.activeBorder': '#0d9488',
      'list.hoverBackground': '#0f22300d',
      'list.activeSelectionBackground': '#ccfbf1',
      'list.activeSelectionForeground': '#0f766e',
      'list.inactiveSelectionBackground': '#e6fffa',
      'list.highlightForeground': '#0f766e',
      'list.focusOutline': '#0d948866',
      focusBorder: '#2563eb66',
    },
  });
}

/** 幂等初始化：重复调用只会配置一次，返回同一份 monaco 命名空间 */
export function setupMonaco(): Monaco {
  if (!initialized) {
    initialized = true;
    installWorkers();
    // 先注册语言 id（含 vue / tsx / jsx），再挂 Monarch 分词与配置
    installVueLanguage();
    installIdeLanguages();
    installTypeScript();
    installThemes();
    installIdeIntellisense();
    watchFontMetrics();
    // TextMate 语法（onigasm WASM）按需加载：只对打开过的语言加载 grammar，其余先用 Monarch 高亮
    installIdeTextMate(monaco);
  }
  return monaco;
}

let fontMetricsWatched = false;

/**
 * 网页字体（Maple Mono）晚于 Monaco 首次渲染才加载完时，字符宽度缓存仍按回退字体计算，
 * 光标位置与点击映射会和实际渲染文字错位。字体就绪后清空缓存重新测量。
 */
function watchFontMetrics(): void {
  if (
    fontMetricsWatched ||
    typeof document === 'undefined' ||
    !document.fonts
  ) {
    return;
  }
  fontMetricsWatched = true;
  let raf = 0;
  const remeasure = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => monaco.editor.remeasureFonts());
  };
  document.fonts.addEventListener('loadingdone', remeasure);
  // 主动触发编辑器常用字重 / 斜体加载；即使已经加载过也会立即重测一次
  for (const font of [
    "400 13px 'Maple Mono'",
    "italic 400 13px 'Maple Mono'",
    "700 13px 'Maple Mono'",
  ]) {
    void document.fonts.load(font).then(remeasure, () => {});
  }
  void document.fonts.ready.then(remeasure, () => {});
}

/** 当前界面主题对应的 Monaco 主题名 */
export function ideThemeName(dark: boolean): string {
  return dark ? IDE_THEME_DARK : IDE_THEME_LIGHT;
}

/**
 * Monaco 0.58 的右键菜单 / 补全弹层走 Shadow DOM（.shadow-root-host），
 * standalone 主题把 --vscode-* 变量只注在 light DOM 的 .monaco-component 上，
 * 进不了 shadow 树，导致菜单透明底黑字、看不见。这里按深浅主题把常用变量
 * 补写进 shadowRoot 的 :host，变量会继承到菜单、快捷输入等所有浮层。
 */
const SHADOW_THEME_VARS: Record<'dark' | 'light', string> = {
  dark: `
    --vscode-foreground: #d7e0ea;
    --vscode-descriptionForeground: #8b9aad;
    --vscode-disabledForeground: #5b6a7d;
    --vscode-errorForeground: #f87171;
    --vscode-focusBorder: #38bdf866;
    --vscode-contrastBorder: transparent;
    --vscode-contrastActiveBorder: #34d39999;
    --vscode-widget-border: #2a3a4e;
    --vscode-widget-shadow: #00000099;
    --vscode-shadow-lg: 0 18px 46px -12px #000000cc, 0 4px 14px -6px #00000099;
    --vscode-cornerRadius-large: 10px;
    --vscode-cornerRadius-medium: 6px;
    --vscode-strokeThickness: 1px;
    --vscode-fontSize-label: 12px;
    --vscode-menu-background: #121b28;
    --vscode-menu-foreground: #d7e0ea;
    --vscode-menu-border: #2a3a4e;
    --vscode-menu-separatorBackground: #ffffff1a;
    --vscode-menu-selectionBackground: #1e3247;
    --vscode-menu-selectionForeground: #f8fafc;
    --vscode-menu-selectionBorder: #34d39966;
    --vscode-list-hoverBackground: #ffffff12;
    --vscode-list-hoverForeground: #f8fafc;
    --vscode-list-activeSelectionBackground: #1e3247;
    --vscode-list-activeSelectionForeground: #f8fafc;
    --vscode-list-inactiveSelectionBackground: #172b3e;
    --vscode-list-inactiveSelectionForeground: #d7e0ea;
    --vscode-list-focusOutline: #34d39966;
    --vscode-list-focusAndSelectionOutline: #34d39966;
    --vscode-list-highlightForeground: #6ee7b7;
    --vscode-list-filterMatchBackground: #34d39926;
    --vscode-list-filterMatchBorder: #34d39966;
    --vscode-quickInput-background: #121b28;
    --vscode-quickInput-foreground: #d7e0ea;
    --vscode-quickInputTitle-background: #0d1622;
    --vscode-quickInputList-focusBackground: #1e3247;
    --vscode-quickInputList-focusForeground: #f8fafc;
    --vscode-quickInputList-focusIconForeground: #6ee7b7;
    --vscode-pickerGroup-foreground: #6ee7b7;
    --vscode-pickerGroup-border: #2a3a4e;
    --vscode-input-background: #0d1622;
    --vscode-input-foreground: #d7e0ea;
    --vscode-input-border: #2a3a4e;
    --vscode-input-placeholderForeground: #66788d;
    --vscode-inputOption-activeBorder: #34d399;
    --vscode-inputOption-activeBackground: #34d39926;
    --vscode-inputOption-activeForeground: #6ee7b7;
    --vscode-inputOption-hoverBackground: #ffffff14;
    --vscode-editorWidget-background: #121b28;
    --vscode-editorWidget-border: #2a3a4e;
    --vscode-editorWidget-foreground: #d7e0ea;
    --vscode-editorHoverWidget-background: #121b28;
    --vscode-editorHoverWidget-border: #2a3a4e;
    --vscode-editorHoverWidget-foreground: #d7e0ea;
    --vscode-editorSuggestWidget-background: #121b28;
    --vscode-editorSuggestWidget-border: #2a3a4e;
    --vscode-editorSuggestWidget-foreground: #d7e0ea;
    --vscode-editorSuggestWidget-selectedBackground: #1e3247;
    --vscode-editorSuggestWidget-highlightForeground: #6ee7b7;
    --vscode-keybindingLabel-background: #1a2536;
    --vscode-keybindingLabel-foreground: #cbd6e4;
    --vscode-keybindingLabel-border: #ffffff1a;
    --vscode-keybindingLabel-bottomBorder: #ffffff24;
    --vscode-scrollbarSlider-background: #ffffff14;
    --vscode-scrollbarSlider-hoverBackground: #ffffff24;
    --vscode-scrollbarSlider-activeBackground: #ffffff30;
    --vscode-progressBar-background: #34d399;
    --vscode-textLink-foreground: #6ee7b7;
    --vscode-textLink-activeForeground: #99f6e4;
    --vscode-separator-foreground: #ffffff14;
    --vscode-icon-foreground: #8b9aad;
  `,
  light: `
    --vscode-foreground: #1f2937;
    --vscode-descriptionForeground: #64748b;
    --vscode-disabledForeground: #94a3b8;
    --vscode-errorForeground: #d1383d;
    --vscode-focusBorder: #0d948866;
    --vscode-contrastBorder: transparent;
    --vscode-contrastActiveBorder: #0d948899;
    --vscode-widget-border: #cbd5e1;
    --vscode-widget-shadow: #0f223033;
    --vscode-shadow-lg: 0 18px 42px -16px #0f22304d, 0 4px 14px -8px #0f223026;
    --vscode-cornerRadius-large: 10px;
    --vscode-cornerRadius-medium: 6px;
    --vscode-strokeThickness: 1px;
    --vscode-fontSize-label: 12px;
    --vscode-menu-background: #ffffff;
    --vscode-menu-foreground: #1f2937;
    --vscode-menu-border: #cbd5e1;
    --vscode-menu-separatorBackground: #e2e8f0;
    --vscode-menu-selectionBackground: #ccfbf1;
    --vscode-menu-selectionForeground: #0f766e;
    --vscode-menu-selectionBorder: #0d948866;
    --vscode-list-hoverBackground: #0f22300d;
    --vscode-list-hoverForeground: #0f2230;
    --vscode-list-activeSelectionBackground: #ccfbf1;
    --vscode-list-activeSelectionForeground: #0f766e;
    --vscode-list-inactiveSelectionBackground: #e6fffa;
    --vscode-list-inactiveSelectionForeground: #1f2937;
    --vscode-list-focusOutline: #0d948866;
    --vscode-list-focusAndSelectionOutline: #0d948866;
    --vscode-list-highlightForeground: #0f766e;
    --vscode-list-filterMatchBackground: #0d94881f;
    --vscode-list-filterMatchBorder: #0d948866;
    --vscode-quickInput-background: #ffffff;
    --vscode-quickInput-foreground: #1f2937;
    --vscode-quickInputTitle-background: #f1f5f9;
    --vscode-quickInputList-focusBackground: #ccfbf1;
    --vscode-quickInputList-focusForeground: #0f766e;
    --vscode-quickInputList-focusIconForeground: #0f766e;
    --vscode-pickerGroup-foreground: #0f766e;
    --vscode-pickerGroup-border: #cbd5e1;
    --vscode-input-background: #ffffff;
    --vscode-input-foreground: #1f2937;
    --vscode-input-border: #cbd5e1;
    --vscode-input-placeholderForeground: #94a3b8;
    --vscode-inputOption-activeBorder: #0d9488;
    --vscode-inputOption-activeBackground: #0d94881f;
    --vscode-inputOption-activeForeground: #0f766e;
    --vscode-inputOption-hoverBackground: #0f22300d;
    --vscode-editorWidget-background: #ffffff;
    --vscode-editorWidget-border: #cbd5e1;
    --vscode-editorWidget-foreground: #1f2937;
    --vscode-editorHoverWidget-background: #ffffff;
    --vscode-editorHoverWidget-border: #cbd5e1;
    --vscode-editorHoverWidget-foreground: #1f2937;
    --vscode-editorSuggestWidget-background: #ffffff;
    --vscode-editorSuggestWidget-border: #cbd5e1;
    --vscode-editorSuggestWidget-foreground: #1f2937;
    --vscode-editorSuggestWidget-selectedBackground: #ccfbf1;
    --vscode-editorSuggestWidget-highlightForeground: #0f766e;
    --vscode-keybindingLabel-background: #f1f5f9;
    --vscode-keybindingLabel-foreground: #334155;
    --vscode-keybindingLabel-border: #cbd5e1;
    --vscode-keybindingLabel-bottomBorder: #94a3b8;
    --vscode-scrollbarSlider-background: #0f223014;
    --vscode-scrollbarSlider-hoverBackground: #0f223024;
    --vscode-scrollbarSlider-activeBackground: #0f223040;
    --vscode-progressBar-background: #0d9488;
    --vscode-textLink-foreground: #0f766e;
    --vscode-textLink-activeForeground: #115e59;
    --vscode-separator-foreground: #e2e8f0;
    --vscode-icon-foreground: #64748b;
  `,
};

/** 把 --vscode-* 主题变量补进 Monaco 浮层的 shadowRoot（已写入则只更新内容） */
export function applyIdeShadowTheme(dark: boolean): void {
  const hosts = document.querySelectorAll<HTMLElement>('.shadow-root-host');
  for (const host of hosts) {
    const shadow = host.shadowRoot;
    if (!shadow) continue;
    let style = shadow.querySelector<HTMLStyleElement>(
      'style[data-nvmd-ide-shadow]',
    );
    if (!style) {
      style = document.createElement('style');
      style.setAttribute('data-nvmd-ide-shadow', '');
      shadow.appendChild(style);
    }
    const css = `:host {${dark ? SHADOW_THEME_VARS.dark : SHADOW_THEME_VARS.light}}`;
    if (style.textContent !== css) style.textContent = css;
  }
}
