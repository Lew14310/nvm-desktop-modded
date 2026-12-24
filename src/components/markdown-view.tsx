/**
 * XMarkdown + CodeHighlighter 公共渲染组件：
 * 本地 AI 对话与备忘录查看/预览共用同一套 Markdown 排版与代码高亮/复制体验。
 */
import { CodeHighlighter } from '@ant-design/x';
import XMarkdown, {
  type ComponentProps as XMarkdownComponentProps,
  type StreamingOption,
  type XMarkdownProps,
} from '@ant-design/x-markdown';
import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';

const LANG_ALIASES: Record<string, string> = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'jsx',
  ts: 'typescript',
  tsx: 'tsx',
  py: 'python',
  py3: 'python',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  yml: 'yaml',
  md: 'markdown',
  html: 'markup',
  xml: 'markup',
  svg: 'markup',
  vue: 'markup',
  jsonc: 'json',
  cxx: 'cpp',
  'c++': 'cpp',
  cs: 'csharp',
  rs: 'rust',
  rb: 'ruby',
  kt: 'kotlin',
  golang: 'go',
  dockerfile: 'docker',
  db: 'sql',
};

function normalizeLang(lang?: string): string {
  const first = (lang ?? '').trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  if (!first) return '';
  return LANG_ALIASES[first] ?? first;
}

function nodeToText(children: ReactNode): string {
  if (typeof children === 'string') return children;
  if (typeof children === 'number') return String(children);
  if (Array.isArray(children)) return children.map(nodeToText).join('');
  if (children && typeof children === 'object' && 'props' in children) {
    const props = (children as { props?: { children?: ReactNode } }).props;
    return nodeToText(props?.children);
  }
  return '';
}

/** 默认外链降级为纯文字，防止 WebView 里点链接把整个应用导航走 */
function MarkdownLink(props: XMarkdownComponentProps) {
  const href = (props as { href?: unknown }).href;
  return (
    <span
      className='nvmd-ai-link'
      title={typeof href === 'string' ? href : undefined}
    >
      {props.children}
    </span>
  );
}

function MarkdownPre({ children }: XMarkdownComponentProps) {
  return <>{children}</>;
}

/** 代码块：交给 Ant Design X 的 CodeHighlighter 语法高亮，并保留复制按钮 */
function MarkdownCode({ block, lang, children }: XMarkdownComponentProps) {
  const { t } = useTranslation();
  const [, copyValue] = useCopyToClipboard();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    },
    [],
  );

  const text = nodeToText(children);
  if (!block) {
    return <code className='nvmd-ai-inline-code'>{children}</code>;
  }

  const language = normalizeLang(lang);
  const copy = async () => {
    if (!text) return;
    const ok = await copyValue(text);
    if (!ok) return;
    setCopied(true);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 1600);
  };

  const header = (
    <div className='nvmd-ai-code-head'>
      <span className='nvmd-ai-code-lang'>{language || 'code'}</span>
      <button
        type='button'
        className='nvmd-ai-code-copy'
        title={t('Llm-Copy-Code')}
        aria-label={t('Llm-Copy-Code')}
        onClick={() => void copy()}
      >
        {copied ? (
          <Check className='size-3' aria-hidden='true' />
        ) : (
          <Copy className='size-3' aria-hidden='true' />
        )}
        <span>{copied ? t('Llm-Copied') : t('Llm-Copy-Code')}</span>
      </button>
    </div>
  );

  if (!language) {
    return (
      <div className='nvmd-ai-code nvmd-ai-code-plain'>
        {header}
        <pre>
          <code>{text}</code>
        </pre>
      </div>
    );
  }

  return (
    <CodeHighlighter
      className='nvmd-ai-code'
      lang={language}
      header={header}
      prismLightMode={false}
    >
      {text}
    </CodeHighlighter>
  );
}

export const MARKDOWN_COMPONENTS: NonNullable<XMarkdownProps['components']> = {
  pre: MarkdownPre,
  code: MarkdownCode,
  a: MarkdownLink,
};

type MarkdownViewProps = {
  content: string;
  className?: string;
  streaming?: StreamingOption | false;
  /** 局部覆盖默认组件（例如备忘录需要可点击外链） */
  components?: XMarkdownProps['components'];
};

export function MarkdownView({
  content,
  className = 'nvmd-ai-md',
  streaming = false,
  components,
}: MarkdownViewProps) {
  return (
    <XMarkdown
      className={className}
      content={content}
      streaming={streaming}
      components={
        components
          ? { ...MARKDOWN_COMPONENTS, ...components }
          : MARKDOWN_COMPONENTS
      }
      disableDefaultStyles
    />
  );
}
