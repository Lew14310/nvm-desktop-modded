/**
 * Markdown 预览代码块：右上角一键复制整块文本（读取渲染后的 pre.innerText，保留换行）。
 */
import { Check, Copy } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

export function IdeMarkdownCodeBlock({ children }: { children?: ReactNode }) {
  const { t } = useTranslation();
  const preRef = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);

  const copy = () => {
    const text = preRef.current?.innerText ?? '';
    if (!text) return;
    const done = () => {
      setCopied(true);
      toast.success(t('WebIde-Copy-Code-Done'), { duration: 1200 });
      window.setTimeout(() => setCopied(false), 1400);
    };
    void navigator.clipboard
      ?.writeText(text)
      .then(done)
      .catch(() => {
        toast.error(t('WebIde-Copy-Code-Failed'));
      });
  };

  return (
    <div className='nvmd-ide-md-pre-wrap'>
      <button
        type='button'
        className='nvmd-ide-md-copy'
        title={t('WebIde-Copy-Code')}
        aria-label={t('WebIde-Copy-Code')}
        onClick={copy}
      >
        {copied ? <Check aria-hidden='true' /> : <Copy aria-hidden='true' />}
      </button>
      <pre ref={preRef}>{children}</pre>
    </div>
  );
}
