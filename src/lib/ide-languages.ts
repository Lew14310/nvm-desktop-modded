/**
 * 常用语言的词法器同步预注册。
 * monaco-editor 0.58 的语言定义默认是「首次遇到该语言时才 import() 异步加载」，
 * 刚点开文件时可能整篇纯白、或异步 chunk 加载失败后永远没有高亮；
 * 这里把常用语言的 Monarch 定义直接静态引入，打开文件即着色。
 *
 * 另外 monaco 自带的 typescript/javascript 词法器不含 JSX/TSX 规则，
 * 这里克隆一份并在 `common` 状态前补上：
 * - JSX/TSX：标签、属性、属性值、`{...}` 表达式、子节点文本
 * - 函数调用（`ref(...)` / `computed(...)`）：识别为 `function` token
 */
import * as monaco from 'monaco-editor';

import * as bat from 'monaco-editor/languages/definitions/bat/bat';
import * as cpp from 'monaco-editor/languages/definitions/cpp/cpp';
import * as csharp from 'monaco-editor/languages/definitions/csharp/csharp';
import * as css from 'monaco-editor/languages/definitions/css/css';
import * as dockerfile from 'monaco-editor/languages/definitions/dockerfile/dockerfile';
import * as go from 'monaco-editor/languages/definitions/go/go';
import * as html from 'monaco-editor/languages/definitions/html/html';
import * as ini from 'monaco-editor/languages/definitions/ini/ini';
import * as java from 'monaco-editor/languages/definitions/java/java';
import * as javascript from 'monaco-editor/languages/definitions/javascript/javascript';
import * as kotlin from 'monaco-editor/languages/definitions/kotlin/kotlin';
import * as less from 'monaco-editor/languages/definitions/less/less';
import * as lua from 'monaco-editor/languages/definitions/lua/lua';
import * as markdown from 'monaco-editor/languages/definitions/markdown/markdown';
import * as php from 'monaco-editor/languages/definitions/php/php';
import * as powershell from 'monaco-editor/languages/definitions/powershell/powershell';
import * as python from 'monaco-editor/languages/definitions/python/python';
import * as ruby from 'monaco-editor/languages/definitions/ruby/ruby';
import * as rust from 'monaco-editor/languages/definitions/rust/rust';
import * as scss from 'monaco-editor/languages/definitions/scss/scss';
import * as shell from 'monaco-editor/languages/definitions/shell/shell';
import * as sql from 'monaco-editor/languages/definitions/sql/sql';
import * as typescript from 'monaco-editor/languages/definitions/typescript/typescript';
import * as xml from 'monaco-editor/languages/definitions/xml/xml';
import * as yaml from 'monaco-editor/languages/definitions/yaml/yaml';

type LanguageDefinition = {
  language: monaco.languages.IMonarchLanguage;
  conf: monaco.languages.LanguageConfiguration;
};

type Rule = monaco.languages.IMonarchLanguageRule;

/**
 * 函数调用前的保留字（这些后面跟 `(` 也不是函数名，保持 keyword 色）。
 * `ref(...)`、`computed(...)`、`onMounted(...)` 之类则染成 `function`。
 */
const NON_FUNCTION_KEYWORDS =
  'if|for|while|switch|catch|return|typeof|instanceof|void|delete|new|function|await|yield|do|else|in|of|throw|case|with|super|this|import|export|from|class|const|let|var|extends|implements|interface|type|enum|namespace|declare|abstract|public|private|protected|readonly|static|async|get|set';

const FUNCTION_CALL_RULE: Rule = [
  new RegExp(`(?!(?:${NON_FUNCTION_KEYWORDS})\\b)[a-z_$][\\w$]*(?=\\s*\\()`),
  'function',
];

/** 插到 `common` 最前面的规则：JSX 起始（行首 / return / => / 运算符之后）与函数调用 */
const SCRIPT_PRELUDE_RULES: Rule[] = [
  // 行首的 JSX Fragment：`<>`
  [/^([ \t]*)(<>)/, ['', { token: 'delimiter', next: '@jsxChildren' }]],
  // 行首的 JSX 元素（render 函数里最典型）
  [
    /^([ \t]*)(<)([A-Za-z][\w$.:-]*)(?=$|[ \t/>])(?!>[ \t]*\()/,
    ['', 'delimiter', { token: 'tag', next: '@jsxTag' }],
  ],
  // return <div ...>
  [
    /(return)([ \t]+)(<)([A-Za-z][\w$.:-]*)(?=$|[ \t/>])(?!>[ \t]*\()/,
    ['keyword', '', 'delimiter', { token: 'tag', next: '@jsxTag' }],
  ],
  // => <div ...>
  [
    /(=>)([ \t]*)(<)([A-Za-z][\w$.:-]*)(?=$|[ \t/>])(?!>[ \t]*\()/,
    ['delimiter', '', 'delimiter', { token: 'tag', next: '@jsxTag' }],
  ],
  // ( ? : = , & | [ 后面的 JSX 元素
  [
    /((?:[?:&|,=(]|\[))([ \t]*)(<)([A-Za-z][\w$.:-]*)(?=$|[ \t/>])(?!>[ \t]*\()/,
    ['delimiter', '', 'delimiter', { token: 'tag', next: '@jsxTag' }],
  ],
  // 表达式位置的 Fragment：`<>...</>`
  [
    /((?:[?:&|,=(]|\[))([ \t]*)(<>)/,
    ['delimiter', '', { token: 'delimiter', next: '@jsxChildren' }],
  ],
  FUNCTION_CALL_RULE,
];

const JSX_STATE_RULES: Record<string, Rule[]> = {
  jsxTag: [
    [/\/>/, { token: 'delimiter', next: '@pop' }],
    [/>/, { token: 'delimiter', switchTo: 'jsxChildren' }],
    [/[ \t\r\n]+/, ''],
    [/[A-Za-z_$][\w$:.-]*(?=\s*=)/, 'attribute.name'],
    [/[A-Za-z_$][\w$:.-]*/, 'attribute.name'],
    [/=/, 'delimiter'],
    [/"(?:[^"\\]|\\.)*"/, 'string'],
    [/'[^'\\]*(?:\\.[^'\\]*)*'/, 'string'],
    [/"(?:[^"\\]|\\.)*$/, 'string.invalid'],
    [/'[^'\\]*(?:\\.[^'\\]*)*$/, 'string.invalid'],
    [/\{/, { token: 'delimiter.bracket', next: '@jsxExpr' }],
    [/</, 'delimiter'],
    [/./, ''],
  ],
  jsxChildren: [
    [
      /(<\/)([A-Za-z][\w$.:-]*)([ \t]*>)/,
      ['delimiter', 'tag', { token: 'delimiter', next: '@pop' }],
    ],
    [/<\/>/, { token: 'delimiter', next: '@pop' }],
    [/<>/, { token: 'delimiter', next: '@jsxChildren' }],
    [
      /(<)([A-Za-z][\w$.:-]*)/,
      ['delimiter', { token: 'tag', next: '@jsxTag' }],
    ],
    [/\{/, { token: 'delimiter.bracket', next: '@jsxExpr' }],
    [/[^<{]+/, ''],
    [/</, 'delimiter'],
  ],
  jsxExpr: [
    [/\{/, { token: 'delimiter.bracket', next: '@push' }],
    [/\}/, { token: 'delimiter.bracket', next: '@pop' }],
    { include: 'common' },
  ],
};

/** 给 typescript / javascript 的词法器补上 JSX 与函数调用着色（克隆，不改原定义） */
function withJsxHighlighting(base: LanguageDefinition): LanguageDefinition {
  const tokenizer: Record<string, Rule[]> = {};
  for (const [state, rules] of Object.entries(base.language.tokenizer)) {
    tokenizer[state] = [...rules];
  }
  tokenizer.common = [...SCRIPT_PRELUDE_RULES, ...(tokenizer.common ?? [])];
  for (const [state, rules] of Object.entries(JSX_STATE_RULES)) {
    tokenizer[state] = rules;
  }
  return {
    language: { ...base.language, tokenizer },
    conf: base.conf,
  };
}

const DEFINITIONS: [languageId: string, definition: LanguageDefinition][] = [
  ['typescript', withJsxHighlighting(typescript)],
  ['javascript', withJsxHighlighting(javascript)],
  ['typescriptreact', withJsxHighlighting(typescript)],
  ['javascriptreact', withJsxHighlighting(javascript)],
  ['css', css],
  ['scss', scss],
  ['less', less],
  ['html', html],
  ['xml', xml],
  ['markdown', markdown],
  ['yaml', yaml],
  ['ini', ini],
  ['shell', shell],
  ['python', python],
  ['rust', rust],
  ['go', go],
  ['java', java],
  ['kotlin', kotlin],
  ['cpp', cpp],
  ['csharp', csharp],
  ['php', php],
  ['ruby', ruby],
  ['sql', sql],
  ['lua', lua],
  ['dockerfile', dockerfile],
  ['powershell', powershell],
  ['bat', bat],
];

let installed = false;

export function installIdeLanguages() {
  if (installed) return;
  installed = true;
  for (const [languageId, definition] of DEFINITIONS) {
    monaco.languages.setMonarchTokensProvider(languageId, definition.language);
    monaco.languages.setLanguageConfiguration(languageId, definition.conf);
  }
}
