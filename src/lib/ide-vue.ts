/**
 * Vue 单文件组件补全：按光标位置判断 template / script / style，
 * 分别给出模板标签、指令与属性、组合式 API、样式属性补全。
 */
import * as monaco from 'monaco-editor';

import { isInsideQuotedAttr } from './ide-markup-context';
import {
  disposeIdeProviderSlot,
  trackIdeProviderSlot,
} from './ide-provider-registry';
import { VUE_SNIPPETS } from './ide-snippets-data';
import { isVueScriptSetupAt, vueBlockAt } from './vue-sfc-context';

const CURSOR = '${0}';

const VUE_SCRIPT_SNIPPETS: {
  name: string;
  detail: string;
  body: string;
}[] = [
  { name: 'ref', detail: 'Vue: ref', body: 'ref(${1:initial})' },
  { name: 'reactive', detail: 'Vue: reactive', body: 'reactive({\n\t${0}\n})' },
  {
    name: 'computed',
    detail: 'Vue: computed',
    body: 'computed(() => ${1:state.value * 2})',
  },
  {
    name: 'watch',
    detail: 'Vue: watch',
    body: 'watch(\n\t() => ${1:source},\n\t(value, oldValue) => {\n\t\t${0}\n\t},\n)',
  },
  {
    name: 'watchEffect',
    detail: 'Vue: watchEffect',
    body: 'watchEffect(() => {\n\t${0}\n})',
  },
  {
    name: 'onMounted',
    detail: 'Vue: onMounted',
    body: 'onMounted(() => {\n\t${0}\n})',
  },
  {
    name: 'onBeforeMount',
    detail: 'Vue: onBeforeMount',
    body: 'onBeforeMount(() => {\n\t${0}\n})',
  },
  {
    name: 'onUnmounted',
    detail: 'Vue: onUnmounted',
    body: 'onUnmounted(() => {\n\t${0}\n})',
  },
  {
    name: 'onBeforeUnmount',
    detail: 'Vue: onBeforeUnmount',
    body: 'onBeforeUnmount(() => {\n\t${0}\n})',
  },
  {
    name: 'onUpdated',
    detail: 'Vue: onUpdated',
    body: 'onUpdated(() => {\n\t${0}\n})',
  },
  {
    name: 'nextTick',
    detail: 'Vue: nextTick',
    body: 'nextTick(() => {\n\t${0}\n})',
  },
  {
    name: 'provide',
    detail: 'Vue: provide',
    body: 'provide(${1:key}, ${2:value})',
  },
  {
    name: 'inject',
    detail: 'Vue: inject',
    body: 'inject(${1:key}, ${2:defaultValue})',
  },
  {
    name: 'defineProps',
    detail: 'Vue: defineProps',
    body: 'defineProps<{\n\t${1:prop}: ${2:string}\n}>()',
  },
  {
    name: 'defineEmits',
    detail: 'Vue: defineEmits',
    body: "defineEmits<{\n\t(e: '${1:change}', value: ${2:string}): void\n}>()",
  },
  {
    name: 'defineExpose',
    detail: 'Vue: defineExpose',
    body: 'defineExpose({\n\t${0}\n})',
  },
  {
    name: 'defineModel',
    detail: 'Vue: defineModel',
    body: 'const ${1:model} = defineModel<${2:string}>(${3})',
  },
  {
    name: 'useRoute',
    detail: 'vue-router: useRoute',
    body: 'const route = useRoute()',
  },
  {
    name: 'useRouter',
    detail: 'vue-router: useRouter',
    body: 'const router = useRouter()',
  },
  {
    name: 'defineStore',
    detail: 'pinia: defineStore',
    body: "export const use${1:Store} = defineStore('${2:store}', () => {\n\t${0}\n})",
  },
  {
    name: 'storeToRefs',
    detail: 'pinia: storeToRefs',
    body: 'const { ${1:prop} } = storeToRefs(${2:store})',
  },
];

/** 组合式脚本片段名（供 ide-snippets 在 `<script setup>` 里去掉同前缀的选项式片段） */
export const VUE_SCRIPT_SNIPPET_NAMES: ReadonlySet<string> = new Set(
  VUE_SCRIPT_SNIPPETS.map((item) => item.name),
);
/** VUE_SNIPPETS（选项式 / 模板）已有同名前缀时，普通 `<script>` 里不再重复出组合式片段 */
const OPTIONS_SNIPPET_PREFIXES: ReadonlySet<string> = new Set(
  VUE_SNIPPETS.flatMap((snippet) => snippet.prefixes),
);

const TEMPLATE_TAGS: { name: string; detail: string }[] = [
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
    'dl',
    'dt',
    'dd',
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
  ].map((name) => ({ name, detail: 'HTML 标签' })),
  ...[
    'template',
    'slot',
    'component',
    'transition',
    'transition-group',
    'keep-alive',
    'teleport',
    'suspense',
    'router-link',
    'router-view',
  ].map((name) => ({ name, detail: 'Vue 内置组件' })),
];

type AttrSnippet = {
  name: string;
  detail: string;
  body?: string;
};

const TEMPLATE_ATTRIBUTES: AttrSnippet[] = [
  { name: 'v-if', detail: '条件渲染', body: 'v-if="${1:condition}"' },
  { name: 'v-else-if', detail: '条件渲染', body: 'v-else-if="${1:condition}"' },
  { name: 'v-else', detail: '条件渲染' },
  { name: 'v-show', detail: '显示/隐藏', body: 'v-show="${1:visible}"' },
  {
    name: 'v-for',
    detail: '列表渲染',
    body: 'v-for="${1:item} in ${2:items}" :key="${1:item}.id"',
  },
  { name: 'v-model', detail: '双向绑定', body: 'v-model="${1:value}"' },
  {
    name: 'v-model.trim',
    detail: '双向绑定（去空格）',
    body: 'v-model.trim="${1:value}"',
  },
  {
    name: 'v-model.number',
    detail: '双向绑定（数字）',
    body: 'v-model.number="${1:value}"',
  },
  {
    name: 'v-model.lazy',
    detail: '双向绑定（失焦同步）',
    body: 'v-model.lazy="${1:value}"',
  },
  { name: 'v-html', detail: '渲染 HTML', body: 'v-html="${1:html}"' },
  { name: 'v-text', detail: '渲染文本', body: 'v-text="${1:text}"' },
  { name: 'v-once', detail: '只渲染一次' },
  { name: 'v-pre', detail: '跳过编译' },
  { name: 'v-cloak', detail: '编译完成前隐藏' },
  { name: '@click', detail: '事件：点击', body: '@click="${1:handleClick}"' },
  {
    name: '@click.stop',
    detail: '事件：点击（阻止冒泡）',
    body: '@click.stop="${1:handleClick}"',
  },
  { name: '@input', detail: '事件：输入', body: '@input="${1:handleInput}"' },
  {
    name: '@change',
    detail: '事件：变化',
    body: '@change="${1:handleChange}"',
  },
  {
    name: '@submit.prevent',
    detail: '事件：表单提交（阻止默认）',
    body: '@submit.prevent="${1:handleSubmit}"',
  },
  {
    name: '@keyup.enter',
    detail: '事件：回车',
    body: '@keyup.enter="${1:handleEnter}"',
  },
  {
    name: ':class',
    detail: '动态 class',
    body: ':class="{ ${1:active}: ${2:isActive} }"',
  },
  {
    name: ':style',
    detail: '动态 style',
    body: ':style="{ ${1:color}: ${2:color} }"',
  },
  { name: ':key', detail: '列表 key', body: ':key="${1:item.id}"' },
  {
    name: ':disabled',
    detail: '禁用状态',
    body: ':disabled="${1:isDisabled}"',
  },
  { name: ':value', detail: '绑定值', body: ':value="${1:value}"' },
  {
    name: ':placeholder',
    detail: '占位文本',
    body: ':placeholder="${1:placeholder}"',
  },
  { name: 'v-bind', detail: '动态属性', body: 'v-bind:${1:attr}="${2:value}"' },
  { name: 'v-on', detail: '事件监听', body: 'v-on:${1:click}="${2:handler}"' },
  { name: 'class', detail: '静态 class' },
  { name: 'style', detail: '静态样式' },
  { name: 'id', detail: '元素 id' },
  { name: 'ref', detail: '模板引用', body: 'ref="${1:elRef}"' },
  { name: 'key', detail: 'key' },
  { name: 'slot', detail: '插槽' },
  { name: '#default', detail: '默认插槽', body: '#default="${1:props}"' },
  { name: '#header', detail: '具名插槽', body: '#header="${1:props}"' },
];

const TAG_ATTRIBUTES: Record<string, string[]> = {
  a: ['href', 'target="_blank"', 'rel="noopener noreferrer"'],
  img: ['src', 'alt', 'loading="lazy"'],
  input: [
    'type="text"',
    'type="number"',
    'type="checkbox"',
    'placeholder',
    'v-model',
  ],
  textarea: ['rows="3"', 'placeholder'],
  button: ['type="button"', 'type="submit"'],
  form: ['@submit.prevent'],
  routerLink: ['to', 'replace', 'active-class="active"'],
};

const STYLE_PROPERTIES: [name: string, body: string][] = [
  ['display', 'display: ${1:flex};'],
  ['position', 'position: ${1:relative};'],
  ['width', 'width: ${1:100%};'],
  ['height', 'height: ${1:auto};'],
  ['margin', 'margin: ${1:0};'],
  ['padding', 'padding: ${1:0};'],
  ['color', 'color: ${1:#1f2937};'],
  ['background', 'background: ${1:#ffffff};'],
  ['background-color', 'background-color: ${1:#ffffff};'],
  ['border', 'border: ${1:1px solid #e5e7eb};'],
  ['border-radius', 'border-radius: ${1:8px};'],
  ['font-size', 'font-size: ${1:14px};'],
  ['font-weight', 'font-weight: ${1:500};'],
  ['font-family', 'font-family: ${1:inherit};'],
  ['line-height', 'line-height: ${1:1.5};'],
  ['text-align', 'text-align: ${1:center};'],
  ['flex', 'flex: ${1:1};'],
  ['flex-direction', 'flex-direction: ${1:column};'],
  ['justify-content', 'justify-content: ${1:center};'],
  ['align-items', 'align-items: ${1:center};'],
  ['gap', 'gap: ${1:8px};'],
  [
    'grid-template-columns',
    'grid-template-columns: ${1:repeat(2, minmax(0, 1fr))};',
  ],
  ['box-shadow', 'box-shadow: ${1:0 8px 24px rgba(15, 23, 42, 0.12)};'],
  ['overflow', 'overflow: ${1:hidden};'],
  ['opacity', 'opacity: ${1:1};'],
  ['cursor', 'cursor: ${1:pointer};'],
  ['transition', 'transition: ${1:all 0.2s ease};'],
  ['transform', 'transform: ${1:translateY(0)};'],
  ['z-index', 'z-index: ${1:1};'],
  ['min-height', 'min-height: ${1:100vh};'],
  ['max-width', 'max-width: ${1:1200px};'],
];

const VUE_PROVIDER_SLOT = 'completion:vue';
let vueProviderDisposable: { dispose(): void } | null = null;

export function installIdeVue() {
  if (vueProviderDisposable) return;
  vueProviderDisposable = monaco.languages.registerCompletionItemProvider(
    'vue',
    {
      triggerCharacters: ['<', ' ', ':', '@', '#', '.'],
      provideCompletionItems(model, position) {
        const offset = model.getOffsetAt(position);
        const text = model.getValue();
        const block = vueBlockAt(text, offset);
        const line = model.getLineContent(position.lineNumber);
        const before = line.slice(0, position.column - 1);

        if (block === 'script') {
          const typed = model.getWordUntilPosition(position).word.toLowerCase();
          if (!typed) return { suggestions: [] };
          const startColumn = position.column - typed.length;
          const range = new monaco.Range(
            position.lineNumber,
            startColumn,
            position.lineNumber,
            position.column,
          );
          const setup = isVueScriptSetupAt(text, offset);
          const items = VUE_SCRIPT_SNIPPETS.filter(
            (item) =>
              (setup || !OPTIONS_SNIPPET_PREFIXES.has(item.name)) &&
              (!typed || item.name.toLowerCase().startsWith(typed)),
          ).map((item) => ({
            label: { label: item.name, description: item.detail },
            kind: monaco.languages.CompletionItemKind.Snippet,
            detail: item.detail,
            insertText: item.body,
            insertTextRules:
              monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            filterText: item.name,
            // 排在 TS worker 的补全（sortText 形如 "11"、"16"）之后，别抢 `count.` 之类成员的位
            sortText: `3_vue_${item.name}`,
            range,
          }));
          return { suggestions: items };
        }

        if (block === 'style') {
          const typed = model.getWordUntilPosition(position).word.toLowerCase();
          if (!typed) return { suggestions: [] };
          const startColumn = position.column - typed.length;
          const range = new monaco.Range(
            position.lineNumber,
            startColumn,
            position.lineNumber,
            position.column,
          );
          const items = STYLE_PROPERTIES.filter(
            ([name]) => !typed || name.startsWith(typed),
          ).map(([name, body]) => ({
            label: { label: name, description: 'css' },
            kind: monaco.languages.CompletionItemKind.Property,
            detail: 'CSS 属性',
            insertText: body,
            insertTextRules:
              monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            filterText: name,
            sortText: `2_css_${name}`,
            range,
          }));
          return { suggestions: items };
        }

        // template：区分「标签内部（写属性）」与「标签外部（写标签名）」
        const lastLt = text.lastIndexOf('<', offset - 1);
        const lastGt = text.lastIndexOf('>', offset - 1);
        const inTag = lastLt > lastGt;
        // 刚敲完 `<` 正在拼标签名（`<di`）——此时还没进属性区，交给标签名分支
        const sinceLt = text.slice(lastLt + 1, offset);
        const typingTagName = inTag && /^[A-Za-z][\w-]*$/.test(sinceLt);
        if (inTag && !typingTagName) {
          // 引号里（属性值）、等号后交给 Tailwind / 普通输入
          const insideQuote = isInsideQuotedAttr(
            text.slice(lastLt + 1, offset),
          );
          if (insideQuote || /=\s*$/.test(before)) return { suggestions: [] };
          const snippet = text.slice(lastLt + 1, offset);
          const tagMatch = /^([A-Za-z][\w-]*)/.exec(snippet);
          if (!tagMatch) return { suggestions: [] };
          const tagName = tagMatch[1]!;
          // 只在我们确实在写属性名的位置（标签名后已有空白）才提示
          if (snippet.length <= tagName.length) return { suggestions: [] };
          const attrMatch = /([@:#\w.-]*)$/.exec(before);
          const typedAttr = attrMatch?.[1] ?? '';
          const startColumn = position.column - typedAttr.length;
          const range = new monaco.Range(
            position.lineNumber,
            startColumn,
            position.lineNumber,
            position.column,
          );
          const extra: AttrSnippet[] = (TAG_ATTRIBUTES[tagName] ?? []).map(
            (raw) => {
              const eq = raw.indexOf('=');
              if (eq < 0) return { name: raw, detail: `${tagName} 属性` };
              const full = raw.slice(0, eq);
              const value = raw.slice(eq + 1).replace(/^"|"$/g, '');
              return {
                name: full,
                detail: `${tagName} 属性`,
                body: `${full}="${value}"`,
              };
            },
          );
          const all: AttrSnippet[] = [...TEMPLATE_ATTRIBUTES, ...extra];
          const items: monaco.languages.CompletionItem[] = [];
          for (const attr of all) {
            if (
              typedAttr &&
              !attr.name.toLowerCase().startsWith(typedAttr.toLowerCase())
            )
              continue;
            const body = attr.body ?? attr.name;
            items.push({
              label: { label: attr.name, description: attr.detail },
              kind: monaco.languages.CompletionItemKind.Property,
              detail: attr.detail,
              insertText: body,
              insertTextRules:
                monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              filterText: attr.name,
              sortText: `0_attr_${attr.name}`,
              range,
            });
          }
          return { suggestions: items };
        }

        // 标签外：只有紧接着 `<` 输入了部分标签名才提示
        const tagTypedMatch = /([A-Za-z][\w-]*)$/.exec(before);
        if (!tagTypedMatch) return { suggestions: [] };
        const tagTyped = tagTypedMatch[1]!;
        const charBefore = before[tagTypedMatch.index - 1];
        if (charBefore !== '<') return { suggestions: [] };
        const startColumn = position.column - tagTyped.length;
        const range = new monaco.Range(
          position.lineNumber,
          startColumn,
          position.lineNumber,
          position.column,
        );
        const items = TEMPLATE_TAGS.filter((tag) =>
          tag.name.toLowerCase().startsWith(tagTyped.toLowerCase()),
        ).map((tag) => {
          const selfClosing = ['img', 'input', 'br', 'hr'].includes(tag.name);
          return {
            label: { label: tag.name, description: tag.detail },
            kind: monaco.languages.CompletionItemKind.Snippet,
            detail: tag.detail,
            insertText: selfClosing
              ? `${tag.name} />`
              : `${tag.name}>${CURSOR}</${tag.name}>`,
            insertTextRules:
              monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            filterText: tag.name,
            // 完全匹配 > 更短的标签（`<di` 时 div 排在 dialog 前）
            sortText: `0_tag_${tag.name.toLowerCase() === tagTyped.toLowerCase() ? '0' : '1'}_${String(tag.name.length).padStart(2, '0')}_${tag.name}`,
            range,
          };
        });
        return { suggestions: items };
      },
    },
  );
  trackIdeProviderSlot(VUE_PROVIDER_SLOT, [vueProviderDisposable]);
}

export function uninstallIdeVue() {
  disposeIdeProviderSlot(VUE_PROVIDER_SLOT);
  vueProviderDisposable = null;
}
