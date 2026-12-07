import {
  ArrowRightLeft,
  ClipboardCopy,
  Eraser,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Button, Textarea } from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  CONVERSIONS,
  convert,
  type ConversionId,
  type ConversionResult,
  type ConversionSide,
} from '@/lib/encode-decode';

const EMPTY: ConversionResult = { output: '', url: null, error: null };

const SIDES: { id: ConversionSide; label: string }[] = [
  { id: 'encode', label: 'Codec-Encode' },
  { id: 'decode', label: 'Codec-Decode' },
];

/** 库里的错误都是 i18n key，原生异常才原样抛出 */
const describe = (error: string, translate: (key: string) => string): string =>
  error.startsWith('Codec-Err-') ? translate(error) : error;

export function EncodeDecodeTool() {
  const { t } = useTranslation();
  const [side, setSide] = useState<ConversionSide>('encode');
  const [method, setMethod] = useState<ConversionId>('base64Encode');
  const [input, setInput] = useState('');
  const [result, setResult] = useState<ConversionResult>(EMPTY);

  useEffect(() => {
    let cancelled = false;
    // 每次敲键都跑一遍 md5/base64 太浪费，攒 120ms 再算
    const timer = setTimeout(() => {
      void convert(method, input).then((next) => {
        if (!cancelled) setResult(next);
      });
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [method, input]);

  const options = CONVERSIONS.filter((option) => option.side === side);
  const picked =
    CONVERSIONS.find((option) => option.id === method) ?? CONVERSIONS[0];
  // i18n 的 t 签名比 (key: string) => string 宽，这里收窄一份给 describe 用
  const translate = (key: string): string => `${t(key)}`;

  const copy = async () => {
    const value = result.output || (result.url ? result.url.url : '');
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
      <div className='grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_15rem] gap-2.5'>
        {/* 左：输入 + 结果 */}
        <div className='flex min-h-0 flex-col gap-2.5'>
          <div className='flex min-h-0 flex-[0.9] flex-col overflow-hidden rounded-xl bg-surface-35'>
            <header className='flex shrink-0 items-center justify-between px-2.5 py-1.5'>
              <h3 className='text-[0.6875rem] font-semibold text-muted-foreground'>
                {t('Codec-Source')}
              </h3>
              <span className='font-mono text-[0.625rem] text-muted-foreground/60'>
                TEXT
              </span>
            </header>
            <Textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={t('Codec-Source-Placeholder')}
              spellCheck={false}
              aria-label={t('Codec-Source')}
              className='scrollbar-hidden min-h-0 flex-1 resize-none rounded-none border-0 bg-transparent px-2.5 pb-2 font-mono text-[0.6875rem] leading-relaxed field-sizing-fixed focus-visible:ring-0'
            />
          </div>

          <div className='flex min-h-0 flex-[1.1] flex-col overflow-hidden rounded-xl bg-surface-35'>
            <header className='flex shrink-0 items-center gap-1.5 px-2.5 py-1.5'>
              <h3 className='text-[0.6875rem] font-semibold text-muted-foreground'>
                {t('Codec-Result')}
              </h3>
              {result.output && (
                <span className='font-mono text-[0.625rem] text-muted-foreground/60 tabular-nums'>
                  {result.output.length}
                </span>
              )}
              <div className='ml-auto flex items-center gap-1'>
                <Button
                  size='xs'
                  variant='ghost'
                  className='gap-1 text-xs'
                  onClick={copy}
                  disabled={!result.output && !result.url}
                >
                  <ClipboardCopy className='size-3' />
                  {t('Tools-Copy')}
                </Button>
                <Button
                  size='xs'
                  variant='ghost'
                  className='gap-1 text-xs'
                  onClick={() => {
                    setInput('');
                    setResult(EMPTY);
                  }}
                  disabled={!input}
                >
                  <Eraser className='size-3' />
                  {t('Tools-Clear')}
                </Button>
              </div>
            </header>

            {result.error ? (
              <p className='mx-2.5 mb-2 rounded-lg bg-destructive/10 px-2 py-1 text-[0.6875rem] text-destructive'>
                {describe(result.error, translate)}
              </p>
            ) : result.url ? (
              <div className='scrollbar-hidden min-h-0 flex-1 overflow-auto px-2.5 pb-2'>
                <dl className='space-y-0.5 text-[0.625rem]'>
                  {[
                    ['Codec-Url-Protocol', result.url.protocol],
                    ['Codec-Url-Host', result.url.hostname],
                    ['Codec-Url-Path', result.url.pathname],
                  ].map(([key, value]) => (
                    <div key={key} className='flex items-baseline gap-2'>
                      <dt className='w-16 shrink-0 text-muted-foreground'>
                        {t(key)}
                      </dt>
                      <dd className='min-w-0 flex-1 truncate font-mono'>
                        {value || '—'}
                      </dd>
                    </div>
                  ))}
                </dl>
                {result.url.params.length > 0 && (
                  <table className='mt-1.5 w-full table-fixed text-[0.625rem]'>
                    <thead>
                      <tr className='text-left text-muted-foreground'>
                        <th className='w-1/3 pb-0.5 font-medium'>
                          {t('Codec-Url-Param-Key')}
                        </th>
                        <th className='pb-0.5 font-medium'>
                          {t('Codec-Url-Param-Value')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.url.params.map(([key, value], index) => (
                        <tr
                          key={`${key}-${index}`}
                          className='border-t border-border/40'
                        >
                          <td className='truncate py-0.5 pr-2 font-mono text-muted-foreground'>
                            {key}
                          </td>
                          <td className='truncate py-0.5 font-mono'>{value}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            ) : (
              <pre className='scrollbar-hidden min-h-0 flex-1 overflow-auto whitespace-pre-wrap px-2.5 pb-2 font-mono text-[0.6875rem] leading-relaxed break-all'>
                {result.output || (
                  <span className='text-muted-foreground/50'>
                    {t('Codec-Waiting')}
                  </span>
                )}
              </pre>
            )}
          </div>
        </div>

        {/* 右：转换方式 */}
        <aside className='scrollbar-hidden flex min-h-0 flex-col gap-2 overflow-y-auto rounded-xl bg-surface-35 p-2.5'>
          <div className='flex shrink-0 items-center gap-1'>
            {SIDES.map((item) => (
              <button
                key={item.id}
                type='button'
                aria-pressed={side === item.id}
                onClick={() => {
                  setSide(item.id);
                  const first = CONVERSIONS.find(
                    (option) => option.side === item.id,
                  );
                  if (first) setMethod(first.id);
                }}
                className={cn(
                  'h-6 flex-1 rounded-md text-[0.6875rem] font-medium transition-colors',
                  side === item.id
                    ? 'bg-muted text-foreground shadow-sm ring-1 ring-border/60 ring-inset'
                    : 'bg-inset-50 text-muted-foreground hover:bg-surface-hover-70 hover:text-foreground',
                )}
              >
                {t(item.label)}
              </button>
            ))}
          </div>

          <div className='space-y-0.5'>
            {options.map((option) => {
              const selected = method === option.id;
              return (
                <button
                  key={option.id}
                  type='button'
                  aria-pressed={selected}
                  onClick={() => setMethod(option.id)}
                  className={cn(
                    'flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left transition-colors',
                    selected
                      ? 'bg-muted ring-1 ring-border/60 ring-inset'
                      : 'hover:bg-surface-hover-70',
                  )}
                >
                  <ArrowRightLeft
                    className={cn(
                      'size-2.5 shrink-0',
                      selected ? 'text-primary' : 'text-muted-foreground/50',
                    )}
                    aria-hidden='true'
                  />
                  <span
                    className={cn(
                      'min-w-0 flex-1 truncate text-[0.6875rem]',
                      selected ? 'font-medium' : '',
                    )}
                  >
                    {t(option.label)}
                  </span>
                  <span className='shrink-0 font-mono text-[0.5625rem] text-muted-foreground/60'>
                    {option.hint}
                  </span>
                </button>
              );
            })}
          </div>

          <p className='flex items-start gap-1 rounded-md bg-inset-40 px-1.5 py-1 text-[0.5625rem] leading-relaxed text-muted-foreground'>
            <ShieldCheck
              className='mt-px size-2.5 shrink-0'
              aria-hidden='true'
            />
            {t('Codec-Local-Hint', { method: t(picked.label) })}
          </p>
        </aside>
      </div>
    </div>
  );
}
