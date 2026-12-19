/**
 * React 补全：Hooks / React API 片段、TSX 标签名，以及 JSX 属性与事件处理器。
 */
import * as monaco from 'monaco-editor';

import { isInsideQuotedAttr } from './ide-markup-context';
import {
  disposeIdeProviderSlot,
  trackIdeProviderSlot,
} from './ide-provider-registry';

const CURSOR = '${0}';

type ReactSnippet = {
  name: string;
  detail: string;
  body: string;
};

const REACT_SNIPPETS: ReactSnippet[] = [
  {
    name: 'useState',
    detail: 'React: useState',
    body: "const [${1:state}, set${2:State}] = useState(${3:''})",
  },
  {
    name: 'useEffect',
    detail: 'React: useEffect',
    body: 'useEffect(() => {\n\t${0}\n}, [${1:deps}])',
  },
  {
    name: 'useLayoutEffect',
    detail: 'React: useLayoutEffect',
    body: 'useLayoutEffect(() => {\n\t${0}\n}, [${1:deps}])',
  },
  {
    name: 'useMemo',
    detail: 'React: useMemo',
    body: 'const ${1:value} = useMemo(() => ${2:compute}, [${3:deps}])',
  },
  {
    name: 'useCallback',
    detail: 'React: useCallback',
    body: 'const ${1:handleClick} = useCallback((${2:event}) => {\n\t${0}\n}, [${3:deps}])',
  },
  {
    name: 'useRef',
    detail: 'React: useRef',
    body: 'const ${1:ref} = useRef(${2:null})',
  },
  {
    name: 'useContext',
    detail: 'React: useContext',
    body: 'const ${1:value} = useContext(${2:Context})',
  },
  {
    name: 'useReducer',
    detail: 'React: useReducer',
    body: 'const [${1:state}, dispatch] = useReducer(${2:reducer}, ${3:initialState})',
  },
  {
    name: 'useId',
    detail: 'React: useId',
    body: 'const ${1:id} = useId()',
  },
  {
    name: 'useTransition',
    detail: 'React: useTransition',
    body: 'const [${1:isPending}, startTransition] = useTransition()',
  },
  {
    name: 'useDeferredValue',
    detail: 'React: useDeferredValue',
    body: 'const ${1:deferred} = useDeferredValue(${2:value})',
  },
  {
    name: 'useImperativeHandle',
    detail: 'React: useImperativeHandle',
    body: 'useImperativeHandle(${1:ref}, () => ({\n\t${0}\n}))',
  },
  {
    name: 'memo',
    detail: 'React: memo',
    body: 'memo(function ${1:Component}(${2:props}) {\n\t${0}\n})',
  },
  {
    name: 'forwardRef',
    detail: 'React: forwardRef',
    body: 'forwardRef(function ${1:Component}(${2:props}, ref) {\n\t${0}\n})',
  },
  {
    name: 'createContext',
    detail: 'React: createContext',
    body: 'createContext(${1:defaultValue})',
  },
];

type JsxAttr = {
  name: string;
  detail: string;
  body?: string;
};

const JSX_ATTRS: JsxAttr[] = [
  { name: 'className', detail: 'CSS 类名', body: 'className="${1}"' },
  { name: 'id', detail: '元素 id', body: 'id="${1}"' },
  { name: 'key', detail: '列表 key', body: 'key={${1:key}}' },
  { name: 'ref', detail: 'DOM / 组件引用', body: 'ref={${1:ref}}' },
  { name: 'style', detail: '内联样式', body: 'style={{ ${0} }}' },
  { name: 'children', detail: '子节点', body: 'children={${1:children}}' },
  { name: 'title', detail: '提示文本', body: 'title="${1}"' },
  { name: 'role', detail: '无障碍角色', body: 'role="${1}"' },
  { name: 'tabIndex', detail: 'Tab 顺序', body: 'tabIndex={${1:0}}' },
  { name: 'hidden', detail: '隐藏元素' },
  { name: 'disabled', detail: '禁用' },
  { name: 'value', detail: '受控值', body: 'value={${1:value}}' },
  { name: 'defaultValue', detail: '默认值', body: "defaultValue={${1:''}}" },
  { name: 'checked', detail: '选中状态', body: 'checked={${1:checked}}' },
  { name: 'defaultChecked', detail: '默认选中' },
  { name: 'placeholder', detail: '占位文本', body: 'placeholder="${1}"' },
  { name: 'type', detail: '输入类型', body: 'type="${1:text}"' },
  { name: 'name', detail: '表单字段名', body: 'name="${1:field}"' },
  { name: 'htmlFor', detail: '关联 label', body: 'htmlFor="${1:id}"' },
  { name: 'src', detail: '资源地址', body: 'src="${1:url}"' },
  { name: 'alt', detail: '替代文本', body: 'alt="${1}"' },
  { name: 'href', detail: '链接地址', body: 'href="${1:#}"' },
  { name: 'target', detail: '打开方式', body: 'target="${1:_blank}"' },
  { name: 'rel', detail: '链接关系', body: 'rel="${1:noopener noreferrer}"' },
  { name: 'data-testid', detail: '测试标识', body: 'data-testid="${1}"' },
  { name: 'aria-label', detail: '无障碍名称', body: 'aria-label="${1}"' },
  {
    name: 'onClick',
    detail: '点击事件',
    body: 'onClick={() => {\n\t${0}\n}}',
  },
  {
    name: 'onDoubleClick',
    detail: '双击事件',
    body: 'onDoubleClick={() => {\n\t${0}\n}}',
  },
  {
    name: 'onChange',
    detail: '变化事件',
    body: 'onChange={(event) => ${1:event.target.value}}',
  },
  {
    name: 'onInput',
    detail: '输入事件',
    body: 'onInput={(event) => ${1:event.currentTarget.value}}',
  },
  {
    name: 'onSubmit',
    detail: '表单提交',
    body: 'onSubmit={(event) => {\n\tevent.preventDefault()\n\t${0}\n}}',
  },
  { name: 'onBlur', detail: '失焦事件', body: 'onBlur={() => {\n\t${0}\n}}' },
  { name: 'onFocus', detail: '聚焦事件', body: 'onFocus={() => {\n\t${0}\n}}' },
  {
    name: 'onKeyDown',
    detail: '按键事件',
    body: 'onKeyDown={(event) => {\n\t${0}\n}}',
  },
  {
    name: 'onKeyUp',
    detail: '松键事件',
    body: 'onKeyUp={(event) => {\n\t${0}\n}}',
  },
  {
    name: 'onMouseEnter',
    detail: '鼠标移入',
    body: 'onMouseEnter={() => {\n\t${0}\n}}',
  },
  {
    name: 'onMouseLeave',
    detail: '鼠标移出',
    body: 'onMouseLeave={() => {\n\t${0}\n}}',
  },
  {
    name: 'onScroll',
    detail: '滚动事件',
    body: 'onScroll={(event) => {\n\t${0}\n}}',
  },
];

const JSX_TAGS: { name: string; selfClosing?: boolean; detail?: string }[] = [
  ...[
    'div',
    'span',
    'p',
    'a',
    'img',
    'button',
    'input',
    'textarea',
    'select',
    'option',
    'label',
    'form',
    'ul',
    'ol',
    'li',
    'table',
    'thead',
    'tbody',
    'tr',
    'th',
    'td',
    'header',
    'footer',
    'main',
    'nav',
    'aside',
    'section',
    'article',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'strong',
    'em',
    'small',
    'code',
    'pre',
    'blockquote',
    'hr',
    'br',
    'video',
    'audio',
    'canvas',
    'svg',
    'iframe',
    'dialog',
    'details',
    'summary',
  ].map((name) => ({
    name,
    selfClosing: ['img', 'input', 'br', 'hr'].includes(name),
  })),
  ...['Fragment', 'Suspense', 'StrictMode', 'Profiler'].map((name) => ({
    name,
    detail: 'React 内置组件',
  })),
];

function linePrefix(
  model: monaco.editor.ITextModel,
  position: monaco.Position,
) {
  return model
    .getLineContent(position.lineNumber)
    .slice(0, position.column - 1);
}

function scriptSuggestions(
  model: monaco.editor.ITextModel,
  position: monaco.Position,
) {
  const typed = model.getWordUntilPosition(position).word;
  if (!typed) return [];
  const lower = typed.toLowerCase();
  const startColumn = position.column - typed.length;
  const range = new monaco.Range(
    position.lineNumber,
    startColumn,
    position.lineNumber,
    position.column,
  );
  const items: monaco.languages.CompletionItem[] = [];
  for (const snippet of REACT_SNIPPETS) {
    if (!snippet.name.toLowerCase().startsWith(lower)) continue;
    items.push({
      label: { label: snippet.name, description: snippet.detail },
      kind: monaco.languages.CompletionItemKind.Snippet,
      detail: snippet.detail,
      documentation: { value: `\`\`\`\n${snippet.body}\n\`\`\`` },
      insertText: snippet.body,
      insertTextRules:
        monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
      filterText: snippet.name,
      // 排在 TS worker 的补全之后，不抢成员补全
      sortText: `9_react_${snippet.name}`,
      range,
    });
  }
  return items;
}

function jsxSuggestions(
  model: monaco.editor.ITextModel,
  position: monaco.Position,
): monaco.languages.CompletionItem[] | null {
  const text = model.getValue();
  const offset = model.getOffsetAt(position);
  const before = linePrefix(model, position);
  const lastLt = text.lastIndexOf('<', offset - 1);
  const lastGt = text.lastIndexOf('>', offset - 1);
  if (lastLt < 0 || lastLt <= lastGt) return null;
  const sinceLt = text.slice(lastLt + 1, offset);

  // 拼标签名（`<di` / `<Comp`）
  if (/^[A-Za-z][\w.-]*$/.test(sinceLt)) {
    const typed = sinceLt.toLowerCase();
    const startColumn = position.column - sinceLt.length;
    const range = new monaco.Range(
      position.lineNumber,
      startColumn,
      position.lineNumber,
      position.column,
    );
    const items: monaco.languages.CompletionItem[] = [];
    for (const tag of JSX_TAGS) {
      if (!tag.name.toLowerCase().startsWith(typed)) continue;
      const exact = tag.name.toLowerCase() === typed;
      const insertText = tag.selfClosing
        ? `${tag.name} />`
        : `${tag.name}>${CURSOR}</${tag.name}>`;
      items.push({
        label: { label: tag.name, description: tag.detail ?? 'JSX 标签' },
        kind: monaco.languages.CompletionItemKind.Snippet,
        detail: tag.detail ?? 'JSX 标签',
        insertText,
        insertTextRules:
          monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
        filterText: tag.name,
        sortText: `${exact ? '0' : '1'}_jsx_${String(tag.name.length).padStart(2, '0')}_${tag.name}`,
        range,
      });
    }
    return items;
  }

  // 标签内部：写属性 / 事件
  const tagMatch = /^([A-Za-z][\w.-]*)/.exec(sinceLt);
  if (!tagMatch) return null;
  if (sinceLt.length <= tagMatch[1]!.length) return null;
  const insideQuote = isInsideQuotedAttr(text.slice(lastLt + 1, offset));
  if (insideQuote || /=\s*$/.test(before)) return null;
  const typedAttr = /([\w:-]*)$/.exec(before)?.[1] ?? '';
  const lower = typedAttr.toLowerCase();
  const startColumn = position.column - typedAttr.length;
  const range = new monaco.Range(
    position.lineNumber,
    startColumn,
    position.lineNumber,
    position.column,
  );
  const items: monaco.languages.CompletionItem[] = [];
  for (const attr of JSX_ATTRS) {
    if (lower && !attr.name.toLowerCase().startsWith(lower)) continue;
    items.push({
      label: { label: attr.name, description: attr.detail },
      kind: monaco.languages.CompletionItemKind.Property,
      detail: attr.detail,
      insertText: attr.body ?? attr.name,
      insertTextRules:
        monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
      filterText: attr.name,
      sortText: `0_attr_react_${attr.name}`,
      range,
    });
  }
  return items;
}

const REACT_SLOT = 'completion:react';
let disposable: { dispose(): void } | null = null;

export function installIdeReact() {
  if (disposable) return;
  const disposables: { dispose(): void }[] = [];
  for (const language of [
    'javascript',
    'typescript',
    'javascriptreact',
    'typescriptreact',
  ]) {
    disposables.push(
      monaco.languages.registerCompletionItemProvider(language, {
        triggerCharacters: ['<', ' ', '.', '{', '/'],
        provideCompletionItems(model, position) {
          const languageId = model.getLanguageId();
          // .tsx / .jsx 在工作区里可能仍按 typescript / javascript 语言 id 打开，按文件后缀兜底
          const isJsxFile =
            languageId === 'javascriptreact' ||
            languageId === 'typescriptreact' ||
            /\.(jsx|tsx)$/i.test(model.uri?.path ?? '');
          if (isJsxFile) {
            const jsx = jsxSuggestions(model, position);
            if (jsx) return { suggestions: jsx };
          }
          return { suggestions: scriptSuggestions(model, position) };
        },
      }),
    );
  }
  trackIdeProviderSlot(REACT_SLOT, disposables);
  disposable = {
    dispose() {
      disposeIdeProviderSlot(REACT_SLOT);
      disposables.length = 0;
    },
  };
}

export function uninstallIdeReact() {
  disposeIdeProviderSlot(REACT_SLOT);
  disposable = null;
}
