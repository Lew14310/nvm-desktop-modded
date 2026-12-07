import {
  Bold,
  ClipboardCopy,
  Code,
  Eraser,
  FileCode2,
  Heading,
  Image,
  Italic,
  Link,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Quote,
  SquareCode,
  Strikethrough,
  Table,
  WandSparkles,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { toast } from 'sonner';

import { Button, Textarea } from '@/components/ui';
import { cn } from '@/lib/utils';
import { htmlToMarkdown, normalizeMarkdown } from '@/lib/html-to-markdown';

type Mode = 'markdown' | 'html';

/** 工具栏动作：wrap 包住选区，prefix 逐行加前缀，insert 直接插模板 */
type Action =
  | {
      kind: 'wrap';
      id: string;
      label: string;
      icon: typeof Bold;
      before: string;
      after: string;
      hint?: string;
    }
  | {
      kind: 'prefix';
      id: string;
      label: string;
      icon: typeof Bold;
      prefix: string;
    }
  | {
      kind: 'insert';
      id: string;
      label: string;
      icon: typeof Bold;
      snippet: string;
      select?: string;
    };

const ACTIONS: Action[] = [
  {
    kind: 'prefix',
    id: 'h2',
    label: 'Md-Act-Heading',
    icon: Heading,
    prefix: '## ',
  },
  {
    kind: 'wrap',
    id: 'bold',
    label: 'Md-Act-Bold',
    icon: Bold,
    before: '**',
    after: '**',
    hint: 'Md-Placeholder-Bold',
  },
  {
    kind: 'wrap',
    id: 'italic',
    label: 'Md-Act-Italic',
    icon: Italic,
    before: '*',
    after: '*',
    hint: 'Md-Placeholder-Italic',
  },
  {
    kind: 'wrap',
    id: 'strike',
    label: 'Md-Act-Strike',
    icon: Strikethrough,
    before: '~~',
    after: '~~',
  },
  {
    kind: 'wrap',
    id: 'code',
    label: 'Md-Act-Code',
    icon: Code,
    before: '`',
    after: '`',
  },
  {
    kind: 'insert',
    id: 'codeblock',
    label: 'Md-Act-CodeBlock',
    icon: SquareCode,
    snippet: '```js\n\n```',
    select: 'js',
  },
  {
    kind: 'prefix',
    id: 'quote',
    label: 'Md-Act-Quote',
    icon: Quote,
    prefix: '> ',
  },
  { kind: 'prefix', id: 'ul', label: 'Md-Act-List', icon: List, prefix: '- ' },
  {
    kind: 'prefix',
    id: 'ol',
    label: 'Md-Act-Ordered',
    icon: ListOrdered,
    prefix: '1. ',
  },
  {
    kind: 'prefix',
    id: 'task',
    label: 'Md-Act-Task',
    icon: ListChecks,
    prefix: '- [ ] ',
  },
  {
    kind: 'wrap',
    id: 'link',
    label: 'Md-Act-Link',
    icon: Link,
    before: '[',
    after: '](https://)',
    hint: 'Md-Placeholder-Link',
  },
  {
    kind: 'wrap',
    id: 'image',
    label: 'Md-Act-Image',
    icon: Image,
    before: '![',
    after: '](https://)',
    hint: 'Md-Placeholder-Alt',
  },
  {
    kind: 'insert',
    id: 'table',
    label: 'Md-Act-Table',
    icon: Table,
    snippet: '|  |  |\n| --- | --- |\n|  |  |',
  },
  {
    kind: 'insert',
    id: 'hr',
    label: 'Md-Act-Divider',
    icon: Minus,
    snippet: '\n---\n',
  },
];

/** 预览区的排版：标签选择器直接写在容器上，省得再引 typography 插件 */
const PREVIEW_CLASS = cn(
  'scrollbar-hidden min-h-0 flex-1 overflow-auto rounded-xl bg-surface-35 px-3 py-2 text-[0.75rem] leading-relaxed',
  '[&_h1]:mt-2 [&_h1]:mb-1 [&_h1]:text-base [&_h1]:font-semibold',
  '[&_h2]:mt-2 [&_h2]:mb-1 [&_h2]:text-sm [&_h2]:font-semibold',
  '[&_h3]:mt-2 [&_h3]:mb-1 [&_h3]:text-[0.8125rem] [&_h3]:font-semibold',
  '[&_h4]:mt-2 [&_h4]:mb-1 [&_h4]:font-semibold',
  '[&_p]:my-1 [&_p]:whitespace-pre-wrap',
  '[&_ul]:my-1 [&_ul]:list-disc [&_ul]:pl-4',
  '[&_ol]:my-1 [&_ol]:list-decimal [&_ol]:pl-4',
  '[&_li]:my-0.5 [&_li>input]:mr-1',
  '[&_blockquote]:my-1 [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-2 [&_blockquote]:text-muted-foreground',
  '[&_code]:rounded-xs [&_code]:bg-inset-70 [&_code]:px-1 [&_code]:py-px [&_code]:font-mono [&_code]:text-[0.6875rem]',
  '[&_pre]:my-1 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-inset-70 [&_pre]:p-2 [&_pre]:font-mono [&_pre]:text-[0.6875rem]',
  '[&_pre>code]:bg-transparent [&_pre>code]:p-0',
  '[&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2',
  '[&_hr]:my-2 [&_hr]:border-border',
  '[&_table]:my-1 [&_table]:w-full [&_table]:border-collapse [&_table]:text-[0.6875rem]',
  '[&_th]:border [&_th]:border-border [&_th]:bg-inset-40 [&_th]:px-1.5 [&_th]:py-1 [&_th]:text-left',
  '[&_td]:border [&_td]:border-border [&_td]:px-1.5 [&_td]:py-1',
  '[&_img]:max-w-full [&_img]:rounded-md',
);

const HTML_SAMPLE = `<h1>FeHelper 工具集</h1>
<p>把 <strong>常用小工具</strong> 搬进桌面应用，<em>离线可用</em>。</p>
<h2>能力</h2>
<ul>
  <li>数据 Mock</li>
  <li>JSON 对比</li>
  <li>正则测试</li>
</ul>
<table>
  <thead><tr><th>工具</th><th>说明</th></tr></thead>
  <tbody>
    <tr><td>编解码</td><td>23 种转换方式</td></tr>
    <tr><td>时间戳</td><td>解析 / 换算 / 代码</td></tr>
  </tbody>
</table>
<blockquote>所有转换都在本地完成，不联网。</blockquote>`;

export function HtmlMarkdownTool() {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>('html');
  const [value, setValue] = useState(HTML_SAMPLE);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const pendingSelection = useRef<[number, number] | null>(null);

  // 光标位置只能在渲染提交后再设，否则会被受控 value 覆盖
  useEffect(() => {
    const target = pendingSelection.current;
    if (!target || !textareaRef.current) return;
    textareaRef.current.focus();
    textareaRef.current.setSelectionRange(target[0], target[1]);
    pendingSelection.current = null;
  });

  const markdownPreview = useMemo(
    () => (mode === 'html' ? htmlToMarkdown(value) : value),
    [mode, value],
  );

  const write = (next: string, selection?: [number, number]) => {
    setValue(next);
    if (selection) pendingSelection.current = selection;
  };

  const apply = (action: Action) => {
    const element = textareaRef.current;
    const start = element?.selectionStart ?? value.length;
    const end = element?.selectionEnd ?? value.length;
    const selected = value.slice(start, end);

    if (action.kind === 'wrap') {
      const inner = selected || t(action.hint ?? 'Md-Placeholder');
      const next = `${value.slice(0, start)}${action.before}${inner}${action.after}${value.slice(end)}`;
      write(next, [
        start + action.before.length,
        start + action.before.length + inner.length,
      ]);
      return;
    }
    if (action.kind === 'prefix') {
      // 按行加前缀：先把选区扩展到整行
      const lineStart = value.lastIndexOf('\n', start - 1) + 1;
      const lineEnd =
        value.indexOf('\n', end) === -1
          ? value.length
          : value.indexOf('\n', end);
      const block = value.slice(lineStart, lineEnd);
      const prefixed = block
        .split('\n')
        .map((line) => (line ? action.prefix + line : line))
        .join('\n');
      write(`${value.slice(0, lineStart)}${prefixed}${value.slice(lineEnd)}`, [
        lineStart,
        lineStart + prefixed.length,
      ]);
      return;
    }
    const next = `${value.slice(0, start)}${action.snippet}${value.slice(end)}`;
    const anchor = action.select ? action.snippet.indexOf(action.select) : 0;
    write(
      next,
      action.select && anchor >= 0
        ? [start + anchor, start + anchor + action.select.length]
        : [start + action.snippet.length, start + action.snippet.length],
    );
  };

  const onConvert = () => {
    const converted = htmlToMarkdown(value);
    if (!converted) {
      toast.error(t('Md-Nothing-To-Convert'));
      return;
    }
    write(converted, [0, 0]);
    setMode('markdown');
    toast.success(t('Md-Converted'));
  };

  const copy = async () => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t('Tools-Copied'));
    } catch {
      toast.error(t('Tools-Copy-Failed'));
    }
  };

  return (
    <div className='flex min-h-0 flex-1 flex-col gap-2.5'>
      {/* 工具条 */}
      <div className='flex shrink-0 flex-wrap items-center gap-1 border-b border-border/60 pb-2.5'>
        <div
          role='tablist'
          aria-label={t('Md-Title')}
          className='flex items-center gap-1'
        >
          {(
            [
              ['markdown', 'MD'],
              ['html', 'HTML'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type='button'
              role='tab'
              aria-selected={mode === id}
              onClick={() => setMode(id)}
              className={cn(
                'h-7 w-11 rounded-md text-xs font-medium transition-colors',
                mode === id
                  ? 'bg-muted text-foreground shadow-sm ring-1 ring-border/60 ring-inset'
                  : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === 'markdown' && (
          <div className='flex items-center gap-0.5'>
            {ACTIONS.map((action) => (
              <button
                key={action.id}
                type='button'
                title={t(action.label)}
                aria-label={t(action.label)}
                onClick={() => apply(action)}
                className='flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-hover-70 hover:text-foreground'
              >
                <action.icon
                  className='size-3.5'
                  strokeWidth={1.7}
                  aria-hidden='true'
                />
              </button>
            ))}
          </div>
        )}

        <div className='ml-auto flex shrink-0 items-center gap-1'>
          {mode === 'html' && (
            <Button size='xs' className='gap-1 text-xs' onClick={onConvert}>
              <WandSparkles className='size-3' />
              {t('Md-Convert')}
            </Button>
          )}
          <Button
            size='xs'
            variant='ghost'
            className='gap-1 text-xs'
            disabled={!value}
            onClick={() => write(normalizeMarkdown(value))}
          >
            <FileCode2 className='size-3' />
            {t('Md-Tidy')}
          </Button>
          <Button
            size='xs'
            variant='ghost'
            className='gap-1 text-xs'
            disabled={!value}
            onClick={copy}
          >
            <ClipboardCopy className='size-3' />
            {t('Tools-Copy')}
          </Button>
          <Button
            size='xs'
            variant='ghost'
            className='gap-1 text-xs'
            disabled={!value}
            onClick={() => write('')}
          >
            <Eraser className='size-3' />
            {t('Tools-Clear')}
          </Button>
        </div>
      </div>

      {/* 两栏 */}
      <div className='grid min-h-0 flex-1 grid-cols-2 gap-2.5'>
        <div className='flex min-h-0 flex-col overflow-hidden rounded-xl bg-surface-35'>
          <header className='flex shrink-0 items-center justify-between px-2.5 py-1.5'>
            <h3 className='text-[0.6875rem] font-semibold text-muted-foreground'>
              {mode === 'html' ? 'HTML' : 'Markdown'}
            </h3>
            <span className='font-mono text-[0.625rem] text-muted-foreground/60 tabular-nums'>
              {value.length}
            </span>
          </header>
          <Textarea
            ref={textareaRef}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder={
              mode === 'html'
                ? t('Md-Html-Placeholder')
                : t('Md-Markdown-Placeholder')
            }
            spellCheck={false}
            aria-label={mode === 'html' ? 'HTML' : 'Markdown'}
            className='scrollbar-hidden min-h-0 flex-1 resize-none rounded-none border-0 bg-transparent px-2.5 pb-2 font-mono text-[0.6875rem] leading-relaxed field-sizing-fixed focus-visible:ring-0'
          />
        </div>

        <div className='flex min-h-0 flex-col overflow-hidden'>
          {mode === 'html' ? (
            <pre className='scrollbar-hidden min-h-0 flex-1 overflow-auto whitespace-pre-wrap rounded-xl bg-surface-35 p-2.5 font-mono text-[0.6875rem] leading-relaxed break-all'>
              {markdownPreview || (
                <span className='text-muted-foreground/60'>
                  {t('Md-Empty')}
                </span>
              )}
            </pre>
          ) : (
            <div className={PREVIEW_CLASS}>
              {value.trim() ? (
                <Markdown remarkPlugins={[remarkGfm]}>{value}</Markdown>
              ) : (
                <span className='text-muted-foreground/60'>
                  {t('Md-Empty')}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
