import { Copy, RotateCcw, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import { codeSnippets, matchGroupEntries, testRegex } from '@/lib/regex-tool';
import {
  REGEX_PRESET_GROUPS,
  REGEX_PRESETS,
  type RegexPreset,
} from '@/lib/regex-presets';

const FLAGS: { flag: string; label: string }[] = [
  { flag: 'g', label: 'Regex-Flag-G' },
  { flag: 'i', label: 'Regex-Flag-I' },
  { flag: 'm', label: 'Regex-Flag-M' },
  { flag: 's', label: 'Regex-Flag-S' },
  { flag: 'u', label: 'Regex-Flag-U' },
  { flag: 'y', label: 'Regex-Flag-Y' },
];

const SAMPLE_TEXT = `联系方式：张三 13800138000，邮箱 zhangsan@example.com
李四 13912345678，邮箱 lisi@163.com
座机 010-88886666，官网 https://fehelper.com/regexp`;

/** 从 `/body/flags` 里拆出 pattern 与 flags；不是字面量就当整段是 pattern */
const presetPattern = (
  preset: RegexPreset,
): { body: string; flags: string } => {
  const literal = /^\/(.+)\/([a-z]*)$/s.exec(preset.patterns.javascript.trim());
  if (!literal) return { body: preset.patterns.javascript, flags: 'g' };
  return { body: literal[1], flags: literal[2] || 'g' };
};

export function RegexTool() {
  const { t } = useTranslation();
  const [presetId, setPresetId] = useState('');
  const [body, setBody] = useState('');
  const [flags, setFlags] = useState('g');
  const [text, setText] = useState(SAMPLE_TEXT);
  const [active, setActive] = useState(0);

  const result = useMemo(
    () => testRegex(body, flags, text),
    [body, flags, text],
  );
  const preset = REGEX_PRESETS.find((item) => item.id === presetId) ?? null;
  const snippets = useMemo(
    () => (body ? codeSnippets(body, flags) : []),
    [body, flags],
  );

  const toggleFlag = (flag: string) => {
    setFlags((previous) =>
      previous.includes(flag)
        ? previous.replaceAll(flag, '')
        : `${previous}${flag}`,
    );
  };

  const onPreset = (id: string) => {
    setPresetId(id);
    const picked = REGEX_PRESETS.find((item) => item.id === id);
    if (!picked) return;
    const { body: nextBody, flags: nextFlags } = presetPattern(picked);
    setBody(nextBody);
    setFlags(nextFlags);
    setActive(0);
  };

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t('Tools-Copied'));
    } catch {
      toast.error(t('Tools-Copy-Failed'));
    }
  };

  const current = result.matches[active] ?? null;

  return (
    <div className='flex min-h-0 flex-1 flex-col gap-2.5'>
      {/* ------------------------------ pattern ------------------------------ */}
      <div className='flex shrink-0 flex-col gap-2 border-b border-border/60 pb-2.5'>
        <div className='flex items-center gap-1.5'>
          <span className='shrink-0 rounded-md bg-inset-70 px-1.5 py-1 font-mono text-[0.6875rem] text-muted-foreground'>
            /
          </span>
          <Input
            value={body}
            onChange={(event) => {
              setBody(event.target.value);
              setActive(0);
            }}
            placeholder={t('Regex-Pattern')}
            spellCheck={false}
            aria-label={t('Regex-Pattern')}
            className='h-7 min-w-0 flex-1 border-0 bg-inset-70 font-mono text-xs'
          />
          <span className='shrink-0 rounded-md bg-inset-70 px-1.5 py-1 font-mono text-[0.6875rem] text-muted-foreground'>
            /{flags}
          </span>
          <div className='ml-1 flex shrink-0 items-center gap-0.5'>
            {FLAGS.map(({ flag, label }) => (
              <button
                key={flag}
                type='button'
                title={t(label)}
                aria-pressed={flags.includes(flag)}
                onClick={() => toggleFlag(flag)}
                className={cn(
                  'size-6 rounded-md font-mono text-[0.6875rem] transition-colors',
                  flags.includes(flag)
                    ? 'bg-primary/15 text-primary ring-1 ring-primary/30 ring-inset'
                    : 'text-muted-foreground hover:bg-surface-hover-70 hover:text-foreground',
                )}
              >
                {flag}
              </button>
            ))}
          </div>
        </div>

        <div className='flex items-center gap-1.5'>
          <Select
            items={REGEX_PRESETS.map((item) => ({
              value: item.id,
              label: `${item.title} · ${item.category}`,
            }))}
            value={presetId}
            onValueChange={(value) => {
              if (value === null) return;
              onPreset(value);
            }}
          >
            <SelectTrigger
              className='h-7 w-56 shrink-0 border-0 bg-inset-70 text-xs'
              aria-label={t('Regex-Preset')}
            >
              <SelectValue placeholder={t('Regex-Preset')} />
            </SelectTrigger>
            <SelectContent
              alignItemWithTrigger={false}
              align='start'
              className='max-h-[min(20rem,var(--available-height))]'
            >
              {REGEX_PRESET_GROUPS.map((group) => (
                <SelectGroup key={group.category}>
                  <SelectLabel>{group.category}</SelectLabel>
                  {group.items.map((item) => (
                    <SelectItem
                      key={item.id}
                      value={item.id}
                      className='text-xs'
                    >
                      {item.title}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
          <p className='min-w-0 flex-1 truncate text-[0.625rem] text-muted-foreground'>
            {preset ? preset.description : t('Regex-Preset-Hint')}
          </p>
          <Button
            size='xs'
            variant='ghost'
            className='shrink-0 gap-1 text-xs'
            onClick={() => {
              setBody('');
              setFlags('g');
              setPresetId('');
              setActive(0);
            }}
          >
            <RotateCcw className='size-3' />
            {t('Tools-Reset')}
          </Button>
        </div>
      </div>

      {/* ------------------------------ 状态 ------------------------------ */}
      {result.error ? (
        <p className='shrink-0 rounded-lg bg-destructive/10 px-2 py-1 text-[0.6875rem] text-destructive'>
          <span className='font-semibold'>Tips：</span>
          {result.error}
        </p>
      ) : (
        <p className='shrink-0 text-[0.6875rem] text-muted-foreground'>
          {result.matches.length
            ? t('Regex-Count', { count: result.matches.length })
            : t('Regex-No-Match')}
          {result.truncated && (
            <span className='text-amber-600 dark:text-amber-400'>
              {' '}
              {t('Regex-Truncated')}
            </span>
          )}
        </p>
      )}

      {/* ------------------------------ 两栏 ------------------------------ */}
      <div className='grid min-h-0 flex-1 grid-cols-2 gap-2.5'>
        <div className='flex min-h-0 flex-col overflow-hidden rounded-xl bg-surface-35'>
          <Textarea
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setActive(0);
            }}
            placeholder={t('Regex-Text-Placeholder')}
            spellCheck={false}
            aria-label={t('Regex-Text')}
            className='scrollbar-hidden min-h-0 flex-1 resize-none rounded-xl border-0 bg-transparent px-3 py-2 font-mono text-[0.6875rem] leading-relaxed field-sizing-fixed focus-visible:ring-0'
          />
        </div>

        <div className='flex min-h-0 flex-col gap-2.5'>
          {/* 高亮预览 */}
          <div className='scrollbar-hidden min-h-0 flex-1 overflow-auto rounded-xl bg-surface-35 p-2 font-mono text-[0.6875rem] leading-relaxed'>
            <p className='whitespace-pre-wrap break-all'>
              {result.segments.map((segment, index) =>
                segment.matchIndex === null ? (
                  <span key={index}>{segment.text}</span>
                ) : (
                  <button
                    key={index}
                    type='button'
                    onClick={() => setActive(segment.matchIndex ?? 0)}
                    className={cn(
                      'cursor-pointer rounded-xs transition-colors',
                      segment.matchIndex === active
                        ? 'bg-primary/40 text-foreground ring-1 ring-primary/50'
                        : 'bg-primary/20 text-foreground/85',
                    )}
                  >
                    {segment.text || '\u200b'}
                  </button>
                ),
              )}
              {!result.segments.length && !result.error && (
                <span className='text-muted-foreground/60'>
                  {t('Regex-Highlight-Empty')}
                </span>
              )}
            </p>
          </div>

          {/* 匹配明细 */}
          <section className='flex max-h-[42%] min-h-0 shrink-0 flex-col overflow-hidden rounded-xl bg-surface-35'>
            <header className='flex shrink-0 items-center gap-2 px-2.5 py-1.5'>
              <strong className='text-[0.6875rem] font-semibold'>
                {t('Regex-Matches')}
              </strong>
              <span className='text-[0.625rem] text-muted-foreground tabular-nums'>
                {result.matches.length}
              </span>
            </header>
            <ul className='scrollbar-hidden min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-1.5'>
              {result.matches.map((match, index) => (
                <li key={index}>
                  <button
                    type='button'
                    onClick={() => setActive(index)}
                    className={cn(
                      'flex w-full cursor-pointer items-baseline gap-1.5 rounded-md px-1.5 py-0.5 text-left text-[0.625rem] transition-colors',
                      index === active
                        ? 'bg-inset-40 ring-1 ring-border/60'
                        : 'hover:bg-surface-hover-70',
                    )}
                  >
                    <span className='shrink-0 font-mono text-muted-foreground tabular-nums'>
                      #{index + 1}
                    </span>
                    <span className='shrink-0 font-mono text-muted-foreground/70 tabular-nums'>
                      {match.index}–{match.end}
                    </span>
                    <code className='min-w-0 flex-1 truncate font-mono text-foreground/90'>
                      {match.value || '∅'}
                    </code>
                  </button>
                </li>
              ))}
              {!result.matches.length && (
                <li className='px-1.5 py-1 text-[0.625rem] text-muted-foreground/60'>
                  {result.error ? '—' : t('Regex-No-Match')}
                </li>
              )}
            </ul>
          </section>

          {/* 捕获组 */}
          {current && matchGroupEntries(current).length > 0 && (
            <section className='scrollbar-hidden max-h-[26%] shrink-0 overflow-y-auto rounded-xl bg-surface-35 p-2'>
              <h3 className='mb-1 text-[0.6875rem] font-semibold text-muted-foreground'>
                {t('Regex-Groups')}
              </h3>
              <div className='space-y-0.5'>
                {matchGroupEntries(current).map((group) => (
                  <div
                    key={group.label}
                    className='flex items-baseline gap-1.5 text-[0.625rem]'
                  >
                    <code className='shrink-0 font-mono text-muted-foreground'>
                      {group.label}
                    </code>
                    <code className='min-w-0 flex-1 truncate font-mono'>
                      {group.value ?? (
                        <span className='text-muted-foreground/50'>
                          undefined
                        </span>
                      )}
                    </code>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* ------------------------------ 多语言写法 ------------------------------ */}
      {snippets.length > 0 && (
        <section className='shrink-0 rounded-xl bg-surface-35 p-2'>
          <h3 className='mb-1 flex items-center gap-1.5 text-[0.6875rem] font-semibold text-muted-foreground'>
            <Search className='size-3' />
            {t('Regex-Codegen')}
            {preset && (
              <span className='font-normal text-muted-foreground/70'>
                · {preset.title}
              </span>
            )}
          </h3>
          <div className='grid grid-cols-2 gap-1'>
            {snippets.map((snippet) => (
              <button
                key={snippet.language}
                type='button'
                onClick={() => copy(snippet.code)}
                title={t('Regex-Copy-Snippet')}
                className='group flex items-center gap-1.5 rounded-md bg-inset-40 px-1.5 py-0.5 text-left transition-colors hover:bg-surface-hover-70'
              >
                <span className='shrink-0 text-[0.5625rem] font-medium text-muted-foreground'>
                  {snippet.language}
                </span>
                <code className='min-w-0 flex-1 truncate font-mono text-[0.625rem] text-foreground/80'>
                  {snippet.code}
                </code>
                <Copy className='size-2.5 shrink-0 text-muted-foreground/50 group-hover:text-foreground' />
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
