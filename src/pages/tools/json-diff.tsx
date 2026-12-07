import {
  ChevronDown,
  ChevronUp,
  Eraser,
  GitCompareArrows,
  WandSparkles,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, Textarea } from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  DIFF_OP_LABELS,
  compareJsonValues,
  compareTextLines,
  jsonErrorPosition,
  matchesPath,
  previewValue,
  renderJsonLines,
  type DiffEntry,
  type JsonLine,
  type TextDiffResult,
} from '@/lib/json-diff';
import {
  JSON_EXAMPLES,
  TEXT_EXAMPLES,
  exampleText,
  type DiffExample,
} from './json-diff-examples';

type Mode = 'json' | 'text';
type Side = 'left' | 'right';

interface Issue {
  sides: 'left' | 'right' | 'both';
  message: string;
}

interface Row {
  text: string;
  depth: number;
  hit: boolean;
}

interface JsonResult {
  entries: DiffEntry[];
  left: Row[];
  right: Row[];
}

/** 摘要每页条数，和旧版一致 */
const SUMMARY_PAGE_SIZE = 100;

/** 稳定的空数组，避免 `?? []` 每次渲染都换引用把 useMemo 的依赖搅乱 */
const NO_ENTRIES: DiffEntry[] = [];

const toRows = (lines: JsonLine[], paths: ReadonlySet<string>): Row[] =>
  lines.map((line) => ({
    text: line.text,
    depth: line.depth,
    hit: matchesPath(paths, line.path),
  }));

/** JSON 模式：改动都算左侧「被删/被改」、右侧「新增/被改」 */
function pathsBySide(entries: DiffEntry[]) {
  const removed = new Set<string>();
  const added = new Set<string>();
  for (const entry of entries) {
    if (entry.op === 'remove' || entry.op === 'replace')
      removed.add(entry.path);
    if (entry.op === 'add' || entry.op === 'replace') added.add(entry.path);
  }
  return { removed, added };
}

const describeError = (text: string, error: unknown) => {
  const base = error instanceof Error ? error.message : String(error);
  const position = jsonErrorPosition(text, error);
  return position
    ? `${base}（第 ${position.line} 行第 ${position.column} 列）`
    : base;
};

function DiffPane({
  side,
  editing,
  value,
  placeholder,
  onChange,
  rows,
}: {
  side: Side;
  editing: boolean;
  value: string;
  placeholder: string;
  onChange: (next: string) => void;
  rows: Row[] | null;
}) {
  const removed = side === 'left';
  return (
    <div className='flex min-h-0 flex-col overflow-hidden rounded-xl bg-surface-35'>
      <div className='flex min-h-0 flex-1 flex-col'>
        {editing || !rows ? (
          <Textarea
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder={placeholder}
            wrap='off'
            spellCheck={false}
            aria-label={placeholder}
            className='scrollbar-hidden min-h-0 flex-1 resize-none rounded-xl border-0 bg-transparent px-3 py-2 font-mono text-[0.6875rem] leading-relaxed field-sizing-fixed focus-visible:ring-0'
          />
        ) : (
          <div className='scrollbar-hidden min-h-0 flex-1 overflow-auto'>
            <div className='min-w-full font-mono text-[0.6875rem] leading-[1.5]'>
              {rows.map((row, index) => (
                <div
                  key={index}
                  className={cn(
                    'flex',
                    row.hit &&
                      (removed
                        ? 'bg-destructive/12 text-destructive'
                        : 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/12 dark:text-emerald-300'),
                  )}
                >
                  <span className='w-8 shrink-0 select-none pr-1.5 text-right text-muted-foreground/40 tabular-nums'>
                    {index + 1}
                  </span>
                  <span
                    className='whitespace-pre-wrap pr-2 break-all'
                    style={{ paddingLeft: row.depth * 14 }}
                  >
                    {row.text || '\u00A0'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function TextLines({
  lines,
  changed,
  tone,
}: {
  lines: string[];
  changed: number[];
  tone: 'removed' | 'added';
}) {
  const marks = new Set(changed);
  return (
    <div className='scrollbar-hidden min-h-0 flex-1 overflow-auto rounded-xl bg-surface-35'>
      <div className='min-w-full font-mono text-[0.6875rem] leading-[1.5]'>
        {lines.map((line, index) => (
          <div
            key={index}
            className={cn(
              'flex',
              marks.has(index) &&
                (tone === 'removed'
                  ? 'bg-destructive/12 text-destructive'
                  : 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/12 dark:text-emerald-300'),
            )}
          >
            <span className='w-8 shrink-0 select-none pr-1.5 text-right text-muted-foreground/40 tabular-nums'>
              {index + 1}
            </span>
            <span className='whitespace-pre-wrap pr-2 break-all'>
              {line || '\u00A0'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function JsonDiffTool() {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>('json');
  const [left, setLeft] = useState('');
  const [right, setRight] = useState('');
  const [editing, setEditing] = useState(true);
  const [issue, setIssue] = useState<Issue | null>(null);
  const [jsonResult, setJsonResult] = useState<JsonResult | null>(null);
  const [textResult, setTextResult] = useState<TextDiffResult | null>(null);
  const [page, setPage] = useState(0);
  const [summaryOpen, setSummaryOpen] = useState(true);

  const examples = mode === 'json' ? JSON_EXAMPLES : TEXT_EXAMPLES;
  const entries = jsonResult?.entries ?? NO_ENTRIES;
  const pageCount = Math.max(1, Math.ceil(entries.length / SUMMARY_PAGE_SIZE));
  const visible = useMemo(
    () =>
      entries.slice(page * SUMMARY_PAGE_SIZE, (page + 1) * SUMMARY_PAGE_SIZE),
    [entries, page],
  );

  const resetResult = () => {
    setIssue(null);
    setJsonResult(null);
    setTextResult(null);
    setPage(0);
    setSummaryOpen(true);
  };

  const runCompare = (leftText: string, rightText: string, nextMode: Mode) => {
    setIssue(null);
    setPage(0);
    setSummaryOpen(true);

    if (!leftText.trim() || !rightText.trim()) {
      setEditing(true);
      setJsonResult(null);
      setTextResult(null);
      setIssue({
        sides:
          !leftText.trim() && !rightText.trim()
            ? 'both'
            : !leftText.trim()
              ? 'left'
              : 'right',
        message: t('Diff-Err-Empty'),
      });
      return;
    }

    if (nextMode === 'text') {
      setJsonResult(null);
      setTextResult(compareTextLines(leftText, rightText));
      setEditing(false);
      return;
    }

    let leftValue: unknown;
    let rightValue: unknown;
    try {
      leftValue = JSON.parse(leftText);
    } catch (error) {
      setEditing(true);
      setJsonResult(null);
      setTextResult(null);
      setIssue({ sides: 'left', message: describeError(leftText, error) });
      return;
    }
    try {
      rightValue = JSON.parse(rightText);
    } catch (error) {
      setEditing(true);
      setJsonResult(null);
      setTextResult(null);
      setIssue({ sides: 'right', message: describeError(rightText, error) });
      return;
    }

    const diffEntries = compareJsonValues(leftValue, rightValue);
    const paths = pathsBySide(diffEntries);
    setTextResult(null);
    setJsonResult({
      entries: diffEntries,
      left: toRows(renderJsonLines(leftValue), paths.removed),
      right: toRows(renderJsonLines(rightValue), paths.added),
    });
    setEditing(false);
  };

  const onExample = (example: DiffExample) => {
    const leftText = exampleText(example.left);
    const rightText = exampleText(example.right);
    setLeft(leftText);
    setRight(rightText);
    runCompare(leftText, rightText, mode);
  };

  const onFormat = () => {
    setIssue(null);
    try {
      setLeft(JSON.stringify(JSON.parse(left), null, 2));
    } catch (error) {
      setIssue({ sides: 'left', message: describeError(left, error) });
      return;
    }
    try {
      setRight(JSON.stringify(JSON.parse(right), null, 2));
    } catch (error) {
      setIssue({ sides: 'right', message: describeError(right, error) });
    }
  };

  const onClear = () => {
    setLeft('');
    setRight('');
    setEditing(true);
    resetResult();
  };

  const onModeChange = (next: Mode) => {
    if (next === mode) return;
    setMode(next);
    setEditing(true);
    resetResult();
  };

  const hasContent = Boolean(left.trim() || right.trim());
  const changed = jsonResult
    ? jsonResult.entries.length
    : (textResult?.changeCount ?? 0);
  const same = !editing && changed === 0;

  return (
    <div className='flex min-h-0 flex-1 flex-col gap-2.5'>
      {/* ------------------------------ 工具条 ------------------------------ */}
      <div className='flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border/60 pb-2.5'>
        <div
          role='tablist'
          aria-label={t('Tools-Tab-Diff')}
          className='flex items-center gap-1'
        >
          {(['json', 'text'] as const).map((id) => (
            <button
              key={id}
              type='button'
              role='tab'
              aria-selected={mode === id}
              onClick={() => onModeChange(id)}
              className={cn(
                'h-7 rounded-md px-2 text-xs font-medium transition-colors',
                mode === id
                  ? 'bg-muted text-foreground shadow-sm ring-1 ring-border/60 ring-inset'
                  : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
              )}
            >
              {t(id === 'json' ? 'Diff-Mode-Json' : 'Diff-Mode-Text')}
            </button>
          ))}
        </div>

        <div className='ml-auto flex shrink-0 items-center gap-1'>
          {!editing && (
            <Button
              size='xs'
              variant='ghost'
              className='text-xs'
              onClick={() => {
                setEditing(true);
                setIssue(null);
              }}
            >
              {t('Diff-Edit-Original')}
            </Button>
          )}
          <Button
            size='xs'
            variant='ghost'
            className='gap-1 text-xs'
            disabled={mode !== 'json' || editing || !hasContent}
            onClick={onFormat}
          >
            <WandSparkles className='size-3' />
            {t('Diff-Beautify')}
          </Button>
          <Button
            size='xs'
            variant='ghost'
            className='gap-1 text-xs'
            disabled={!hasContent}
            onClick={onClear}
          >
            <Eraser className='size-3' />
            {t('Diff-Clear')}
          </Button>
          <Button
            size='xs'
            className='gap-1 text-xs'
            onClick={() => runCompare(left, right, mode)}
          >
            <GitCompareArrows className='size-3' />
            {t('Diff-Compare')}
          </Button>
        </div>
      </div>

      {/* ------------------------------ 示例 ------------------------------ */}
      {editing && (
        <div className='flex shrink-0 flex-wrap items-center gap-1 text-[0.625rem] text-muted-foreground'>
          <span>{t('Diff-Examples')}</span>
          {examples.map((example) => (
            <button
              key={example.key}
              type='button'
              onClick={() => onExample(example)}
              className='rounded-md bg-inset-70 px-1.5 py-0.5 transition-colors hover:bg-surface-hover-70 hover:text-foreground'
            >
              {t(example.label)}
            </button>
          ))}
        </div>
      )}

      {/* ------------------------------ 状态 ------------------------------ */}
      {issue ? (
        <p className='shrink-0 rounded-lg bg-destructive/10 px-2 py-1 text-[0.6875rem] text-destructive'>
          <span className='font-semibold'>Tips：</span>
          {issue.sides === 'both'
            ? t('Diff-Side-Both')
            : issue.sides === 'left'
              ? t('Diff-Side-Left')
              : t('Diff-Side-Right')}
          {issue.message}
        </p>
      ) : !editing ? (
        <p className='shrink-0 text-[0.6875rem] text-muted-foreground'>
          {same ? t('Diff-Same') : t('Diff-Changed-Count', { count: changed })}
          {mode === 'text' && textResult && (
            <span className='text-muted-foreground/60'>
              {' '}
              ·{' '}
              {t(
                textResult.algorithm === 'lcs'
                  ? 'Diff-Algorithm-Lcs'
                  : 'Diff-Algorithm-Position',
              )}
            </span>
          )}
        </p>
      ) : null}

      {/* ------------------------------ 结构化差异 ------------------------------ */}
      {!editing && summaryOpen && entries.length > 0 && (
        <section className='flex max-h-[38%] min-h-0 shrink-0 flex-col overflow-hidden rounded-xl bg-surface-35'>
          <header className='flex shrink-0 items-center gap-2 px-2.5 py-1.5'>
            <strong className='text-[0.6875rem] font-semibold'>
              {t('Diff-Summary')}
            </strong>
            <span className='text-[0.625rem] text-muted-foreground tabular-nums'>
              {t('Diff-Summary-Count', { count: entries.length })}
            </span>
            {pageCount > 1 && (
              <div className='ml-auto flex items-center gap-1'>
                <Button
                  size='icon-xs'
                  variant='ghost'
                  aria-label={t('Diff-Prev')}
                  disabled={page === 0}
                  onClick={() =>
                    setPage((previous) => Math.max(0, previous - 1))
                  }
                >
                  <ChevronUp className='size-3' />
                </Button>
                <span className='text-[0.625rem] text-muted-foreground tabular-nums'>
                  {page + 1}/{pageCount}
                </span>
                <Button
                  size='icon-xs'
                  variant='ghost'
                  aria-label={t('Diff-Next')}
                  disabled={page + 1 >= pageCount}
                  onClick={() =>
                    setPage((previous) => Math.min(pageCount - 1, previous + 1))
                  }
                >
                  <ChevronDown className='size-3' />
                </Button>
              </div>
            )}
            <Button
              size='icon-xs'
              variant='ghost'
              className={cn(pageCount <= 1 && 'ml-auto')}
              aria-label={t('Diff-Summary-Close')}
              onClick={() => setSummaryOpen(false)}
            >
              <X className='size-3' />
            </Button>
          </header>
          <ul className='scrollbar-hidden min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-1.5'>
            {visible.map((entry, index) => (
              <li
                key={`${entry.path}-${entry.op}-${index}`}
                className='flex items-baseline gap-1.5 rounded-md bg-inset-40 px-1.5 py-0.5 text-[0.625rem]'
              >
                <span
                  className={cn(
                    'shrink-0 rounded-xs px-1 py-px font-medium',
                    entry.op === 'add' &&
                      'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
                    entry.op === 'remove' &&
                      'bg-destructive/12 text-destructive',
                    entry.op === 'replace' &&
                      'bg-amber-500/14 text-amber-700 dark:text-amber-300',
                  )}
                >
                  {t(DIFF_OP_LABELS[entry.op])}
                </span>
                <code className='shrink-0 font-mono text-muted-foreground'>
                  {entry.path || '/'}
                </code>
                {entry.op !== 'remove' && (
                  <code className='min-w-0 truncate font-mono text-foreground/80'>
                    {entry.op === 'replace' ? '→ ' : ''}
                    {previewValue(entry.value)}
                  </code>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ------------------------------ 两栏 ------------------------------ */}
      <div className='grid min-h-0 flex-1 grid-cols-2 gap-2.5'>
        {mode === 'text' && textResult && !editing ? (
          <>
            <TextLines
              lines={textResult.leftLines}
              changed={textResult.leftChanged}
              tone='removed'
            />
            <TextLines
              lines={textResult.rightLines}
              changed={textResult.rightChanged}
              tone='added'
            />
          </>
        ) : (
          <>
            <DiffPane
              side='left'
              editing={editing}
              value={left}
              placeholder={t('Diff-Left-Placeholder')}
              onChange={setLeft}
              rows={editing ? null : (jsonResult?.left ?? null)}
            />
            <DiffPane
              side='right'
              editing={editing}
              value={right}
              placeholder={t('Diff-Right-Placeholder')}
              onChange={setRight}
              rows={editing ? null : (jsonResult?.right ?? null)}
            />
          </>
        )}
      </div>
    </div>
  );
}
