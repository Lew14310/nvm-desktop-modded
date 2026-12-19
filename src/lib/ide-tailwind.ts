/**
 * Tailwind CSS 类名补全（内置常用原子类字典）：在 HTML / Vue 模板的 class="..." 里补全，
 * 也支持 CSS 里 `@apply` 后补全；带 `md:` / `hover:` 等变体前缀时自动拼接。
 */
import * as monaco from 'monaco-editor';

import {
  disposeIdeProviderSlot,
  trackIdeProviderSlot,
} from './ide-provider-registry';
import { vueBlockAt } from './vue-sfc-context';

const BASE_CLASSES = [
  // 布局
  'block',
  'inline-block',
  'inline',
  'flex',
  'inline-flex',
  'grid',
  'inline-grid',
  'contents',
  'hidden',
  'table',
  'static',
  'fixed',
  'absolute',
  'relative',
  'sticky',
  'inset-0',
  'inset-x-0',
  'inset-y-0',
  'top-0',
  'right-0',
  'bottom-0',
  'left-0',
  'z-0',
  'z-10',
  'z-20',
  'z-30',
  'z-40',
  'z-50',
  // flex / grid
  'flex-row',
  'flex-col',
  'flex-wrap',
  'flex-nowrap',
  'flex-1',
  'flex-auto',
  'flex-none',
  'flex-shrink-0',
  'flex-grow',
  'items-start',
  'items-center',
  'items-end',
  'items-stretch',
  'items-baseline',
  'justify-start',
  'justify-center',
  'justify-end',
  'justify-between',
  'justify-around',
  'justify-evenly',
  'self-auto',
  'self-start',
  'self-center',
  'self-end',
  'self-stretch',
  'content-start',
  'content-center',
  'content-between',
  'grid-cols-1',
  'grid-cols-2',
  'grid-cols-3',
  'grid-cols-4',
  'grid-cols-6',
  'grid-cols-12',
  'col-span-1',
  'col-span-2',
  'col-span-3',
  'col-span-4',
  'col-span-6',
  'col-span-12',
  'gap-0',
  'gap-1',
  'gap-2',
  'gap-3',
  'gap-4',
  'gap-5',
  'gap-6',
  'gap-8',
  'gap-10',
  'gap-12',
  'gap-x-2',
  'gap-x-4',
  'gap-y-2',
  'gap-y-4',
  // 间距
  'p-0',
  'p-1',
  'p-2',
  'p-3',
  'p-4',
  'p-5',
  'p-6',
  'p-8',
  'p-10',
  'p-12',
  'px-0',
  'px-1',
  'px-2',
  'px-3',
  'px-4',
  'px-5',
  'px-6',
  'px-8',
  'py-0',
  'py-1',
  'py-2',
  'py-3',
  'py-4',
  'py-5',
  'py-6',
  'py-8',
  'pt-0',
  'pt-1',
  'pt-2',
  'pt-3',
  'pt-4',
  'pt-6',
  'pr-2',
  'pr-4',
  'pb-0',
  'pb-2',
  'pb-4',
  'pb-6',
  'pl-2',
  'pl-4',
  'm-0',
  'm-1',
  'm-2',
  'm-3',
  'm-4',
  'm-5',
  'm-6',
  'm-8',
  'm-auto',
  'mx-0',
  'mx-1',
  'mx-2',
  'mx-3',
  'mx-4',
  'mx-6',
  'mx-auto',
  'my-0',
  'my-1',
  'my-2',
  'my-3',
  'my-4',
  'my-6',
  'my-auto',
  'mt-0',
  'mt-1',
  'mt-2',
  'mt-3',
  'mt-4',
  'mt-6',
  'mt-8',
  'mt-auto',
  'mr-0',
  'mr-1',
  'mr-2',
  'mr-3',
  'mr-4',
  'mr-auto',
  'mb-0',
  'mb-1',
  'mb-2',
  'mb-3',
  'mb-4',
  'mb-6',
  'mb-8',
  'mb-auto',
  'ml-0',
  'ml-1',
  'ml-2',
  'ml-3',
  'ml-4',
  'ml-auto',
  '-mt-1',
  '-mt-2',
  '-mt-4',
  '-mx-2',
  '-mx-4',
  'space-x-2',
  'space-x-4',
  'space-y-2',
  'space-y-4',
  // 尺寸
  'w-full',
  'w-screen',
  'w-auto',
  'w-1/2',
  'w-1/3',
  'w-2/3',
  'w-1/4',
  'w-3/4',
  'w-fit',
  'w-max',
  'w-4',
  'w-6',
  'w-8',
  'w-10',
  'w-12',
  'w-16',
  'w-20',
  'w-24',
  'w-32',
  'w-40',
  'w-48',
  'w-64',
  'h-full',
  'h-screen',
  'h-auto',
  'h-fit',
  'h-4',
  'h-6',
  'h-8',
  'h-10',
  'h-12',
  'h-16',
  'h-20',
  'h-24',
  'h-32',
  'h-40',
  'h-48',
  'h-64',
  'min-w-0',
  'min-w-full',
  'min-h-0',
  'min-h-screen',
  'max-w-full',
  'max-w-sm',
  'max-w-md',
  'max-w-lg',
  'max-w-xl',
  'max-w-2xl',
  'max-w-3xl',
  'max-w-4xl',
  'max-w-6xl',
  'size-4',
  'size-6',
  'size-8',
  'size-10',
  'size-12',
  // 排版
  'text-xs',
  'text-sm',
  'text-base',
  'text-lg',
  'text-xl',
  'text-2xl',
  'text-3xl',
  'text-4xl',
  'text-5xl',
  'font-thin',
  'font-light',
  'font-normal',
  'font-medium',
  'font-semibold',
  'font-bold',
  'font-extrabold',
  'italic',
  'not-italic',
  'uppercase',
  'lowercase',
  'capitalize',
  'normal-case',
  'text-left',
  'text-center',
  'text-right',
  'text-justify',
  'leading-none',
  'leading-tight',
  'leading-snug',
  'leading-normal',
  'leading-relaxed',
  'leading-loose',
  'tracking-tight',
  'tracking-normal',
  'tracking-wide',
  'tracking-wider',
  'truncate',
  'text-ellipsis',
  'text-clip',
  'whitespace-nowrap',
  'whitespace-pre',
  'whitespace-pre-wrap',
  'break-words',
  'break-all',
  'line-clamp-1',
  'line-clamp-2',
  'line-clamp-3',
  'underline',
  'line-through',
  'no-underline',
  // 颜色
  'text-white',
  'text-black',
  'text-transparent',
  'text-gray-400',
  'text-gray-500',
  'text-gray-600',
  'text-gray-700',
  'text-gray-800',
  'text-gray-900',
  'text-red-500',
  'text-red-600',
  'text-blue-500',
  'text-blue-600',
  'text-green-500',
  'text-green-600',
  'text-yellow-500',
  'text-orange-500',
  'text-purple-500',
  'text-pink-500',
  'bg-white',
  'bg-black',
  'bg-transparent',
  'bg-gray-50',
  'bg-gray-100',
  'bg-gray-200',
  'bg-gray-300',
  'bg-gray-500',
  'bg-gray-800',
  'bg-gray-900',
  'bg-red-500',
  'bg-red-600',
  'bg-blue-500',
  'bg-blue-600',
  'bg-green-500',
  'bg-green-600',
  'bg-yellow-500',
  'bg-orange-500',
  'bg-purple-500',
  'bg-pink-500',
  'bg-opacity-50',
  'opacity-0',
  'opacity-50',
  'opacity-75',
  'opacity-100',
  'from-blue-500',
  'to-purple-500',
  'via-white',
  // 边框 / 圆角 / 阴影
  'border',
  'border-0',
  'border-2',
  'border-4',
  'border-t',
  'border-b',
  'border-l',
  'border-r',
  'border-gray-200',
  'border-gray-300',
  'border-red-500',
  'border-blue-500',
  'border-transparent',
  'divide-y',
  'divide-gray-200',
  'rounded',
  'rounded-none',
  'rounded-sm',
  'rounded-md',
  'rounded-lg',
  'rounded-xl',
  'rounded-2xl',
  'rounded-full',
  'shadow',
  'shadow-sm',
  'shadow-md',
  'shadow-lg',
  'shadow-xl',
  'shadow-2xl',
  'shadow-none',
  'ring',
  'ring-2',
  'ring-blue-500',
  'outline-none',
  // 效果 / 交互
  'overflow-hidden',
  'overflow-auto',
  'overflow-scroll',
  'overflow-x-auto',
  'overflow-y-auto',
  'overflow-visible',
  'object-cover',
  'object-contain',
  'object-center',
  'cursor-pointer',
  'cursor-default',
  'cursor-not-allowed',
  'select-none',
  'select-text',
  'pointer-events-none',
  'pointer-events-auto',
  'transition',
  'transition-all',
  'transition-colors',
  'transition-opacity',
  'transition-transform',
  'duration-100',
  'duration-200',
  'duration-300',
  'duration-500',
  'ease-in',
  'ease-out',
  'ease-in-out',
  'transform',
  'scale-95',
  'scale-100',
  'scale-105',
  'rotate-45',
  'rotate-90',
  '-rotate-90',
  'translate-x-1',
  'translate-y-1',
  'animate-spin',
  'animate-ping',
  'animate-pulse',
  'animate-bounce',
  'blur',
  'backdrop-blur',
  'backdrop-blur-sm',
  'aspect-square',
  'aspect-video',
  'sr-only',
  'not-sr-only',
];

const VARIANTS = [
  'sm',
  'md',
  'lg',
  'xl',
  '2xl',
  'hover',
  'focus',
  'focus-visible',
  'active',
  'disabled',
  'dark',
  'group-hover',
  'first',
  'last',
  'odd',
  'even',
];

const CLASS_OPENERS = ['class="', "class='", 'className="', "className='"];

type ClassTokenContext = {
  typed: string;
  startColumn: number;
};

/** 判断光标是否在 class="..." 属性值里，并取出当前正在输入的类名片段 */
export function tailwindTokenAtLine(
  before: string,
  column: number,
): ClassTokenContext | null {
  let openEnd = -1;
  for (const opener of CLASS_OPENERS) {
    const index = before.lastIndexOf(opener);
    if (index >= 0 && index + opener.length > openEnd) {
      const candidate = before.slice(index + opener.length);
      const q = opener.endsWith('"') ? '"' : "'";
      // 打开引号之后不能已经出现闭合引号（否则说明不在这个属性值里了）
      if (!candidate.includes(q)) {
        openEnd = index + opener.length;
      }
    }
  }
  if (openEnd < 0) return null;
  const value = before.slice(openEnd);
  // 类名里不能有标签/括号，遇到说明不在 class 里
  if (/[<>{}]/.test(value)) return null;
  const lastSpace = value.lastIndexOf(' ');
  const typed = value.slice(lastSpace + 1);
  if (!typed) return null;
  const startColumn = column - typed.length;
  return { typed, startColumn };
}

/** 按已输入的类名片段给出 Tailwind 候选（含 hover: / md: 这类变体前缀） */
export function tailwindSuggestions(typed: string): string[] {
  const lower = typed.toLowerCase();
  const colon = lower.lastIndexOf(':');
  const variant = colon >= 0 ? lower.slice(0, colon + 1) : '';
  const base = colon >= 0 ? lower.slice(colon + 1) : lower;
  if (!base && !variant) return [];
  const matches = BASE_CLASSES.filter((item) => item.startsWith(base));
  if (!variant) return matches.slice(0, 60);
  return matches.slice(0, 40).map((item) => `${variant}${item}`);
}

const TAILWIND_SLOT = 'completion:tailwind';
const disposables: { dispose(): void }[] = [];

function registerClassProvider(language: string) {
  const provider: monaco.languages.CompletionItemProvider = {
    triggerCharacters: ['"', "'", ' ', '-', ':', '/'],
    provideCompletionItems(model, position) {
      const offset = model.getOffsetAt(position);
      if (
        model.getLanguageId() === 'vue' &&
        vueBlockAt(model.getValue(), offset) !== 'template'
      ) {
        return { suggestions: [] };
      }
      const line = model.getLineContent(position.lineNumber);
      const before = line.slice(0, position.column - 1);
      const token = tailwindTokenAtLine(before, position.column);
      if (!token) return { suggestions: [] };
      const candidates = tailwindSuggestions(token.typed);
      if (!candidates.length) return { suggestions: [] };
      const range = new monaco.Range(
        position.lineNumber,
        token.startColumn,
        position.lineNumber,
        position.column,
      );
      const items = candidates.map((value, index) => ({
        label: { label: value, description: 'tailwind' },
        kind: monaco.languages.CompletionItemKind.Value,
        detail: 'Tailwind CSS',
        insertText: value,
        filterText: value,
        sortText: `1_tw_${String(index).padStart(3, '0')}`,
        range,
      }));
      return { suggestions: items };
    },
  };
  disposables.push(
    monaco.languages.registerCompletionItemProvider(language, provider),
  );
}

function registerApplyProvider() {
  const provider: monaco.languages.CompletionItemProvider = {
    triggerCharacters: [' ', '-', ':', '/'],
    provideCompletionItems(model, position) {
      const line = model.getLineContent(position.lineNumber);
      const before = line.slice(0, position.column - 1);
      const match = /@apply\s+([\w:/-]*)$/.exec(before);
      if (!match) return { suggestions: [] };
      const typed = match[1] ?? '';
      const candidates = tailwindSuggestions(typed);
      if (!candidates.length) return { suggestions: [] };
      const range = new monaco.Range(
        position.lineNumber,
        position.column - typed.length,
        position.lineNumber,
        position.column,
      );
      const items = candidates.map((value, index) => ({
        label: { label: value, description: 'tailwind' },
        kind: monaco.languages.CompletionItemKind.Value,
        detail: 'Tailwind CSS (@apply)',
        insertText: value,
        filterText: value,
        sortText: `1_tw_${String(index).padStart(3, '0')}`,
        range,
      }));
      return { suggestions: items };
    },
  };
  for (const language of ['css', 'scss', 'less']) {
    disposables.push(
      monaco.languages.registerCompletionItemProvider(language, provider),
    );
  }
}

export function installIdeTailwind() {
  if (disposables.length) return;
  for (const language of ['html', 'vue']) registerClassProvider(language);
  registerApplyProvider();
  trackIdeProviderSlot(TAILWIND_SLOT, disposables);
}

export function uninstallIdeTailwind() {
  disposeIdeProviderSlot(TAILWIND_SLOT);
  disposables.length = 0;
}

export { VARIANTS as TAILWIND_VARIANTS };
