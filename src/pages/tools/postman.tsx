import {
  ArrowUpRight,
  Braces,
  ClipboardCopy,
  Plus,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  HEADER_SORTS,
  HTTP_METHODS,
  STATUS_TONE_CLASS,
  activePairs,
  blankRow,
  bodyKind,
  createRow,
  formatBytes,
  formatDuration,
  headerValue,
  isJsonText,
  methodHasBody,
  paramsFromJson,
  paramsToJson,
  prettyJson,
  resolveUrl,
  sortHeaders,
  splitUrl,
  statusTone,
} from '@/lib/postman';
import type { HeaderSort, HttpMethod, KeyValueRow } from '@/lib/postman';
import { httpRequest } from '@/services/cmds';
import type { HttpRequestResult } from '@/services/cmds';

type RequestTab = 'params' | 'headers' | 'body';
type ResponseTab = 'body' | 'headers';

const REQUEST_TABS: { id: RequestTab; label: string }[] = [
  { id: 'params', label: 'Post-Tab-Params' },
  { id: 'headers', label: 'Post-Tab-Headers' },
  { id: 'body', label: 'Post-Tab-Body' },
];

const RESPONSE_TABS: { id: ResponseTab; label: string }[] = [
  { id: 'body', label: 'Post-Tab-Response' },
  { id: 'headers', label: 'Post-Tab-Resp-Headers' },
];

const DEFAULT_HEADERS = [
  createRow('Accept', 'application/json'),
  createRow('User-Agent', 'nvm-desktop-modded/poston'),
];

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className='text-[0.6875rem] font-semibold tracking-wide text-muted-foreground'>
      {children}
    </h3>
  );
}

/** 键值表：参数和请求头共用一个编辑器，只是提示语不同 */
function KeyValueEditor({
  rows,
  onChange,
  keyPlaceholder,
  valuePlaceholder,
  addLabel,
  removeLabel,
}: {
  rows: KeyValueRow[];
  onChange: (rows: KeyValueRow[]) => void;
  keyPlaceholder: string;
  valuePlaceholder: string;
  addLabel: string;
  removeLabel: string;
}) {
  const patch = (id: string, next: Partial<KeyValueRow>) => {
    onChange(rows.map((row) => (row.id === id ? { ...row, ...next } : row)));
  };

  const remove = (id: string) => {
    const left = rows.filter((row) => row.id !== id);
    onChange(left.length ? left : [createRow()]);
  };

  return (
    <div className='scrollbar-hidden min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5'>
      {rows.map((row) => (
        <div key={row.id} className='group/row flex items-center gap-1'>
          <input
            type='checkbox'
            checked={row.enabled}
            onChange={(event) =>
              patch(row.id, { enabled: event.target.checked })
            }
            aria-label={keyPlaceholder}
            className='size-3 shrink-0 accent-primary'
          />
          <Input
            value={row.key}
            onChange={(event) => patch(row.id, { key: event.target.value })}
            placeholder={keyPlaceholder}
            spellCheck={false}
            className='h-6 min-w-0 flex-[0.9] border-0 bg-inset-70 px-1.5 font-mono text-[0.6875rem]'
          />
          <Input
            value={row.value}
            onChange={(event) => patch(row.id, { value: event.target.value })}
            placeholder={valuePlaceholder}
            spellCheck={false}
            className='h-6 min-w-0 flex-1 border-0 bg-inset-70 px-1.5 font-mono text-[0.6875rem]'
          />
          <button
            type='button'
            onClick={() => remove(row.id)}
            aria-label={removeLabel}
            className='shrink-0 rounded p-0.5 text-muted-foreground/40 transition-colors hover:text-destructive'
          >
            <X className='size-3' />
          </button>
        </div>
      ))}
      <button
        type='button'
        onClick={() => onChange(blankRow(rows))}
        className='flex h-6 w-full items-center gap-1 rounded-md px-1.5 text-[0.625rem] text-muted-foreground/70 transition-colors hover:bg-surface-hover-70 hover:text-foreground'
      >
        <Plus className='size-3' />
        {addLabel}
      </button>
    </div>
  );
}

export function PostmanTool() {
  const { t } = useTranslation();
  const [method, setMethod] = useState<HttpMethod>('GET');
  const [url, setUrl] = useState('https://httpbin.org/json');
  const [params, setParams] = useState<KeyValueRow[]>([createRow()]);
  const [headers, setHeaders] = useState<KeyValueRow[]>(DEFAULT_HEADERS);
  const [body, setBody] = useState('');
  const [requestTab, setRequestTab] = useState<RequestTab>('params');
  const [paramsJsonMode, setParamsJsonMode] = useState(false);
  const [paramsJson, setParamsJson] = useState('');
  const [paramsJsonError, setParamsJsonError] = useState<string | null>(null);

  const [response, setResponse] = useState<HttpRequestResult | null>(null);
  const [responseTab, setResponseTab] = useState<ResponseTab>('body');
  const [headerSort, setHeaderSort] = useState<HeaderSort>('none');
  const [rawBody, setRawBody] = useState(false);
  const [sending, setSending] = useState(false);

  /** URL 是唯一事实来源：改 URL 顺手刷新参数表，改参数表顺手回写 URL */
  const onUrlChange = (value: string) => {
    setUrl(value);
    const parts = splitUrl(value);
    const before = activePairs(params)
      .map(([key, item]) => `${key}=${item}`)
      .join('&');
    const after = parts.params.map(([key, item]) => `${key}=${item}`).join('&');
    if (before !== after) {
      setParams(
        blankRow(parts.params.map(([key, item]) => createRow(key, item))),
      );
    }
  };

  const onParamsChange = (rows: KeyValueRow[]) => {
    setParams(blankRow(rows));
    const parts = splitUrl(url);
    const pairs = rows.filter((row) => row.enabled && row.key.trim());
    setUrl(
      pairs.length
        ? `${parts.base}?${pairs
            .map(
              (row) =>
                `${encodeURIComponent(row.key.trim())}=${encodeURIComponent(row.value)}`,
            )
            .join('&')}${parts.hash}`
        : `${parts.base}${parts.hash}`,
    );
  };

  const openJsonMode = () => {
    setParamsJson(paramsToJson(params));
    setParamsJsonError(null);
    setParamsJsonMode(true);
  };

  const applyJsonMode = () => {
    const parsed = paramsFromJson(paramsJson);
    if (parsed.error) {
      setParamsJsonError(parsed.error);
      return;
    }
    setParamsJsonError(null);
    onParamsChange(parsed.rows);
    setParamsJsonMode(false);
  };

  const onSend = async () => {
    if (sending) return;
    const target = resolveUrl(url, params);
    if (!target) {
      toast.error(t('Post-Err-Url'));
      return;
    }
    setSending(true);
    try {
      const result = await httpRequest({
        method,
        url: target,
        headers: activePairs(headers),
        body: methodHasBody(method) && body.trim() ? body : undefined,
      });
      setResponse(result);
      setResponseTab('body');
      setUrl(target);
    } catch (thrown) {
      toast.error(thrown instanceof Error ? thrown.message : String(thrown));
    } finally {
      setSending(false);
    }
  };

  const copyBody = async () => {
    if (!response?.body) return;
    try {
      await navigator.clipboard.writeText(response.body);
      toast.success(t('Tools-Copied'));
    } catch {
      toast.error(t('Tools-Copy-Failed'));
    }
  };

  const responseText = response
    ? rawBody || !isJsonText(response.body)
      ? response.body
      : prettyJson(response.body)
    : '';
  const contentType = response
    ? headerValue(response.headers, 'content-type')
    : '';

  return (
    <div className='flex min-h-0 flex-1 flex-col gap-2'>
      {/* 地址栏 */}
      <div className='flex shrink-0 items-center gap-1.5 rounded-xl bg-surface-35 p-1.5'>
        <Select
          items={HTTP_METHODS.map((item) => ({ value: item, label: item }))}
          value={method}
          onValueChange={(value) => {
            if (value) setMethod(value as HttpMethod);
          }}
        >
          <SelectTrigger
            className='h-7 w-24 shrink-0 border-0 bg-inset-70 font-mono text-[0.6875rem] font-semibold'
            aria-label={t('Post-Method')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false} align='start'>
            {HTTP_METHODS.map((item) => (
              <SelectItem key={item} value={item} className='font-mono text-xs'>
                {item}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Input
          value={url}
          onChange={(event) => onUrlChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void onSend();
          }}
          placeholder={t('Post-Url-Placeholder')}
          spellCheck={false}
          aria-label={t('Post-Url')}
          className='h-7 min-w-0 flex-1 border-0 bg-inset-70 font-mono text-[0.6875rem]'
        />

        <Button
          size='sm'
          className='h-7 shrink-0 gap-1 px-2.5 text-xs'
          onClick={onSend}
          disabled={sending}
        >
          <Send className='size-3' />
          {sending ? t('Post-Sending') : t('Post-Send')}
        </Button>
      </div>

      <div className='grid min-h-0 flex-1 grid-cols-2 gap-2'>
        {/* 请求 */}
        <div className='flex min-h-0 flex-col overflow-hidden rounded-xl bg-surface-35'>
          <header className='flex shrink-0 items-center gap-1 px-2 py-1.5'>
            {REQUEST_TABS.map((tab) => (
              <button
                key={tab.id}
                type='button'
                role='tab'
                aria-selected={requestTab === tab.id}
                onClick={() => setRequestTab(tab.id)}
                className={cn(
                  'h-6 rounded px-1.5 text-[0.6875rem] font-medium transition-colors',
                  requestTab === tab.id
                    ? 'bg-muted text-foreground shadow-sm ring-1 ring-border/60 ring-inset'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {t(tab.label)}
                {tab.id === 'headers' && (
                  <span className='ml-1 font-mono text-[0.5625rem] opacity-60'>
                    {activePairs(headers).length}
                  </span>
                )}
                {tab.id === 'params' && (
                  <span className='ml-1 font-mono text-[0.5625rem] opacity-60'>
                    {activePairs(params).length}
                  </span>
                )}
              </button>
            ))}
            <div className='ml-auto flex items-center gap-1'>
              {requestTab === 'params' && (
                <Button
                  size='xs'
                  variant='ghost'
                  className='gap-1 text-[0.625rem]'
                  onClick={() =>
                    paramsJsonMode ? applyJsonMode() : openJsonMode()
                  }
                >
                  <Braces className='size-3' />
                  {paramsJsonMode ? t('Post-Json-Apply') : t('Post-Json-Edit')}
                </Button>
              )}
              {requestTab === 'body' && (
                <Button
                  size='xs'
                  variant='ghost'
                  className='gap-1 text-[0.625rem]'
                  onClick={() => setBody(prettyJson(body))}
                  disabled={!body.trim()}
                >
                  <Sparkles className='size-3' />
                  {t('Post-Beautify')}
                </Button>
              )}
            </div>
          </header>

          <div className='flex min-h-0 flex-1 flex-col px-2 pb-2'>
            {requestTab === 'params' &&
              (paramsJsonMode ? (
                <>
                  <Textarea
                    value={paramsJson}
                    onChange={(event) => setParamsJson(event.target.value)}
                    spellCheck={false}
                    placeholder={t('Post-Json-Placeholder')}
                    aria-label={t('Post-Json-Placeholder')}
                    className='scrollbar-hidden min-h-0 flex-1 resize-none rounded-md border-0 bg-inset-70 px-2 py-1.5 font-mono text-[0.6875rem] leading-relaxed field-sizing-fixed focus-visible:ring-0'
                  />
                  {paramsJsonError && (
                    <p className='mt-1 rounded bg-destructive/10 px-1.5 py-0.5 text-[0.5625rem] text-destructive'>
                      {t(paramsJsonError)}
                    </p>
                  )}
                </>
              ) : (
                <KeyValueEditor
                  rows={params}
                  onChange={onParamsChange}
                  keyPlaceholder={t('Post-Param-Key')}
                  valuePlaceholder={t('Post-Param-Value')}
                  addLabel={t('Post-Add-Row')}
                  removeLabel={t('Post-Remove-Row')}
                />
              ))}

            {requestTab === 'headers' && (
              <KeyValueEditor
                rows={headers}
                onChange={(rows) => setHeaders(blankRow(rows))}
                keyPlaceholder={t('Post-Header-Key')}
                valuePlaceholder={t('Post-Header-Value')}
                addLabel={t('Post-Add-Row')}
                removeLabel={t('Post-Remove-Row')}
              />
            )}

            {requestTab === 'body' && (
              <div className='flex min-h-0 flex-1 flex-col gap-1'>
                {!methodHasBody(method) && (
                  <p className='rounded bg-amber-500/12 px-1.5 py-0.5 text-[0.5625rem] text-amber-700 dark:text-amber-300'>
                    {t('Post-Body-NoMethod', { method })}
                  </p>
                )}
                <Textarea
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                  spellCheck={false}
                  placeholder={t('Post-Body-Placeholder')}
                  aria-label={t('Post-Tab-Body')}
                  className='scrollbar-hidden min-h-0 flex-1 resize-none rounded-md border-0 bg-inset-70 px-2 py-1.5 font-mono text-[0.6875rem] leading-relaxed field-sizing-fixed focus-visible:ring-0'
                />
              </div>
            )}
          </div>
        </div>

        {/* 响应 */}
        <div className='flex min-h-0 flex-col overflow-hidden rounded-xl bg-surface-35'>
          <header className='flex shrink-0 items-center gap-1.5 px-2 py-1.5'>
            {response ? (
              <>
                <span
                  className={cn(
                    'rounded px-1.5 py-px font-mono text-[0.625rem] font-semibold',
                    STATUS_TONE_CLASS[statusTone(response.status)],
                  )}
                >
                  {response.status}
                  {response.reason ? ` ${response.reason}` : ''}
                </span>
                <span className='font-mono text-[0.5625rem] text-muted-foreground tabular-nums'>
                  {formatDuration(response.durationMs)} ·{' '}
                  {formatBytes(response.size)}
                </span>
              </>
            ) : (
              <SectionTitle>{t('Post-Response')}</SectionTitle>
            )}
            {response && (
              <div className='ml-auto flex items-center gap-2'>
                {RESPONSE_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type='button'
                    role='tab'
                    aria-selected={responseTab === tab.id}
                    onClick={() => setResponseTab(tab.id)}
                    className={cn(
                      'h-6 rounded px-1.5 text-[0.625rem] font-medium transition-colors',
                      responseTab === tab.id
                        ? 'bg-muted text-foreground shadow-sm ring-1 ring-border/60 ring-inset'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {t(tab.label)}
                  </button>
                ))}
              </div>
            )}
          </header>

          {!response ? (
            <div className='flex min-h-0 flex-1 flex-col items-center justify-center gap-1 text-center'>
              <ArrowUpRight
                className='size-5 text-muted-foreground/40'
                strokeWidth={1.5}
                aria-hidden='true'
              />
              <p className='text-[0.6875rem] text-muted-foreground'>
                {t('Post-Response-Empty')}
              </p>
              <p className='text-[0.5625rem] text-muted-foreground/60'>
                {t('Post-Response-Empty-Hint')}
              </p>
            </div>
          ) : responseTab === 'body' ? (
            <>
              <div className='flex shrink-0 items-center gap-1 px-2 pb-1'>
                <span className='font-mono text-[0.5625rem] text-muted-foreground/60'>
                  {bodyKind(contentType, response.body)}
                </span>
                {response.truncated && (
                  <span className='rounded bg-amber-500/12 px-1 py-px text-[0.5625rem] text-amber-700 dark:text-amber-300'>
                    {t('Post-Truncated')}
                  </span>
                )}
                <div className='ml-auto flex items-center gap-1'>
                  <Button
                    size='xs'
                    variant='ghost'
                    className='h-5 gap-1 px-1 text-[0.5625rem]'
                    onClick={() => setRawBody((value) => !value)}
                  >
                    {rawBody ? t('Post-Pretty') : t('Post-Raw')}
                  </Button>
                  <Button
                    size='xs'
                    variant='ghost'
                    className='h-5 gap-1 px-1 text-[0.5625rem]'
                    onClick={copyBody}
                  >
                    <ClipboardCopy className='size-2.5' />
                    {t('Tools-Copy')}
                  </Button>
                </div>
              </div>
              <pre className='scrollbar-hidden min-h-0 flex-1 overflow-auto px-2 pb-2 font-mono text-[0.6875rem] leading-relaxed break-all whitespace-pre-wrap'>
                {responseText || (
                  <span className='text-muted-foreground/50'>
                    {t('Post-Body-Empty')}
                  </span>
                )}
              </pre>
            </>
          ) : (
            <>
              <div className='flex shrink-0 items-center gap-1 px-2 pb-1'>
                <span className='text-[0.5625rem] text-muted-foreground/60'>
                  {t('Post-Sort')}
                </span>
                <Select
                  items={HEADER_SORTS.map((item) => ({
                    value: item.id,
                    label: t(item.label),
                  }))}
                  value={headerSort}
                  onValueChange={(value) => {
                    if (value) setHeaderSort(value as HeaderSort);
                  }}
                >
                  <SelectTrigger
                    className='h-5 w-24 border-0 bg-inset-70 text-[0.5625rem]'
                    aria-label={t('Post-Sort')}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false} align='end'>
                    {HEADER_SORTS.map((item) => (
                      <SelectItem
                        key={item.id}
                        value={item.id}
                        className='text-xs'
                      >
                        {t(item.label)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <span className='ml-auto font-mono text-[0.5625rem] text-muted-foreground/60'>
                  {response.headers.length}
                </span>
              </div>
              <div className='scrollbar-hidden min-h-0 flex-1 overflow-auto px-2 pb-2'>
                <table className='w-full table-fixed text-[0.625rem]'>
                  <tbody>
                    {sortHeaders(response.headers, headerSort).map(
                      ([key, value], index) => (
                        <tr
                          key={`${key}-${index}`}
                          className='border-b border-border/30 last:border-0'
                        >
                          <td className='w-[38%] truncate py-0.5 pr-2 align-top font-mono text-muted-foreground'>
                            {key}
                          </td>
                          <td className='py-0.5 font-mono break-all'>
                            {value}
                          </td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
                {response.headers.length === 0 && (
                  <p className='text-[0.625rem] text-muted-foreground/60'>
                    {t('Post-No-Headers')}
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <p className='shrink-0 px-1 pb-1 text-[0.5625rem] leading-relaxed text-muted-foreground/70'>
        {t('Post-Local-Hint')}
      </p>
    </div>
  );
}
