import {
  ChevronDown,
  ChevronRight,
  Copy,
  Radio,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { listen } from '@tauri-apps/api/event';
import { toast } from 'sonner';

import { PAGE_HEADER_CLASS } from '@/components/page-header';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  netlogAddTarget,
  netlogClear,
  netlogDays,
  netlogHits,
  netlogPort,
  netlogRemoveTarget,
  netlogTargets,
} from '@/services/cmds';

/** 后端每记一条都会发这个事件 */
const CHANGED_EVENT = 'nvmd-netlog-changed';

/** 四种方法各给一个固定色相；底色用 color-mix 兑出来，浅色深色主题都压得住 */
const METHOD_HUE: Record<string, string> = {
  GET: 'oklch(0.62 0.17 245)',
  POST: 'oklch(0.6 0.15 155)',
  PUT: 'oklch(0.66 0.15 70)',
  PATCH: 'oklch(0.62 0.17 305)',
  DELETE: 'oklch(0.6 0.21 22)',
};

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function dayKey(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function clock(ms: number) {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** `a=1&b=2` → `{ a: '1', b: '2' }`，同名参数收成数组 */
function formParams(raw: string) {
  if (!raw) return undefined;
  const result: Record<string, string | string[]> = {};
  for (const [key, value] of new URLSearchParams(raw)) {
    const prev = result[key];
    if (prev === undefined) result[key] = value;
    else if (Array.isArray(prev)) prev.push(value);
    else result[key] = [prev, value];
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

/** 只有确实是 JSON 才拆，免得把一段普通文本也当结构渲染 */
function parseJson(text: string | null, isJsonType: boolean) {
  if (!text) return undefined;
  const trimmed = text.trim();
  if (!isJsonType && !trimmed.startsWith('{') && !trimmed.startsWith('[')) {
    return undefined;
  }
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return undefined;
  }
}

type Group = {
  key: string;
  method: string;
  host: string;
  path: string;
  hits: Nvmd.NetHit[];
};

function MethodBadge({ method }: { method: string }) {
  const hue = METHOD_HUE[method];
  return (
    <span
      className={cn(
        'inline-flex h-4 w-12 shrink-0 items-center justify-center rounded-[3px] font-mono text-[9px] font-semibold tracking-wide uppercase',
        !hue && 'bg-muted text-muted-foreground',
      )}
      style={
        hue
          ? {
              color: hue,
              backgroundColor: `color-mix(in oklab, ${hue} 15%, transparent)`,
            }
          : undefined
      }
    >
      {method}
    </span>
  );
}

/** 递归渲染 JSON：对象/数组可折叠，标量按类型上色 */
function JsonNode({
  name,
  value,
  depth,
}: {
  name?: string;
  value: unknown;
  depth: number;
}) {
  const [open, setOpen] = useState(depth < 3);

  const entries: [string, unknown][] | undefined = Array.isArray(value)
    ? value.map((item, index) => [String(index), item])
    : value !== null && typeof value === 'object'
      ? Object.entries(value as Record<string, unknown>)
      : undefined;

  if (!entries) {
    return (
      <div className='flex gap-1 whitespace-pre-wrap break-all'>
        {name !== undefined && (
          <span className='shrink-0 text-muted-foreground'>{name}:</span>
        )}
        {value === null ? (
          <span className='text-muted-foreground/50 italic'>null</span>
        ) : typeof value === 'string' ? (
          <span className='text-foreground'>{`"${value}"`}</span>
        ) : typeof value === 'number' || typeof value === 'boolean' ? (
          <span className='text-primary'>{String(value)}</span>
        ) : (
          <span className='text-muted-foreground'>{JSON.stringify(value)}</span>
        )}
      </div>
    );
  }

  const summary = Array.isArray(value)
    ? `[${entries.length}]`
    : `{${entries.length}}`;

  return (
    <div>
      <button
        type='button'
        onClick={() => setOpen((prev) => !prev)}
        className='flex w-full items-center gap-0.5 text-left'
      >
        {entries.length > 0 ? (
          open ? (
            <ChevronDown
              className='size-2.5 shrink-0 text-muted-foreground/60'
              aria-hidden='true'
            />
          ) : (
            <ChevronRight
              className='size-2.5 shrink-0 text-muted-foreground/60'
              aria-hidden='true'
            />
          )
        ) : (
          <span className='w-2.5 shrink-0' />
        )}
        {name !== undefined && (
          <span className='shrink-0 text-muted-foreground'>{name}:</span>
        )}
        <span className='text-muted-foreground/60'>{summary}</span>
      </button>
      {open && entries.length > 0 && (
        <div className='ml-[5px] border-l border-border/40 pl-2'>
          {entries.map(([key, item]) => (
            <JsonNode key={key} name={key} value={item} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

/** 请求体 / 响应体：JSON 拆成结构，表单拆成键值，其余按原文 */
function BodyView({
  text,
  type,
  truncated,
  empty,
}: {
  text: string | null;
  type: string | null;
  truncated: boolean;
  empty: string;
}) {
  const { t } = useTranslation();
  if (!text) {
    return <span className='text-muted-foreground/50'>{empty}</span>;
  }

  const contentType = (type ?? '').toLowerCase();
  const parsed =
    parseJson(text, contentType.includes('json')) ??
    (contentType.includes('x-www-form-urlencoded')
      ? formParams(text)
      : undefined);

  return (
    <div className='space-y-0.5 font-mono text-[10.5px] leading-4'>
      {parsed !== undefined ? (
        <JsonNode value={parsed} depth={0} />
      ) : (
        <pre className='max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono text-[10.5px] text-muted-foreground'>
          {text}
        </pre>
      )}
      {truncated && (
        <p className='text-[10px] text-muted-foreground/70'>
          {t('Netlog-Truncated')}
        </p>
      )}
    </div>
  );
}

function Section({
  title,
  meta,
  onCopy,
  children,
}: {
  title: string;
  meta: string;
  onCopy: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className='min-w-0'>
      <div className='mb-1 flex items-center gap-1.5'>
        <span className='shrink-0 text-[10px] font-medium text-muted-foreground'>
          {title}
        </span>
        {meta && (
          <span className='min-w-0 truncate font-mono text-[9.5px] text-muted-foreground/60'>
            {meta}
          </span>
        )}
        <button
          type='button'
          onClick={onCopy}
          className='ml-auto grid size-4 shrink-0 place-items-center rounded-sm text-muted-foreground/60 transition-colors hover:bg-muted hover:text-foreground'
        >
          <Copy className='size-2.5' aria-hidden='true' />
        </button>
      </div>
      <div className='max-h-56 overflow-auto rounded-md border border-border/40 bg-background/60 px-1.5 py-1'>
        {children}
      </div>
    </div>
  );
}

/** 一条请求：点开看它的请求参数与返回参数 */
function HitRow({ hit }: { hit: Nvmd.NetHit }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  const query = formParams(hit.query);
  const reqMeta = [hit.reqType, query ? `query ${hit.query}` : '']
    .filter(Boolean)
    .join(' · ');

  const copy = useCallback(
    async (text: string) => {
      if (!text) return;
      try {
        await navigator.clipboard.writeText(text);
        toast.success(t('Netlog-Copied-Body'));
      } catch (error) {
        toast.error(t('Netlog-Failed', { error: String(error) }));
      }
    },
    [t],
  );

  return (
    <div className='border-t border-border/20 first:border-t-0'>
      <button
        type='button'
        onClick={() => setOpen((prev) => !prev)}
        className='flex w-full items-center gap-2 px-2 py-1 text-left font-mono text-[10.5px] transition-colors hover:bg-muted/40'
      >
        {open ? (
          <ChevronDown
            className='size-2.5 shrink-0 text-muted-foreground/60'
            aria-hidden='true'
          />
        ) : (
          <ChevronRight
            className='size-2.5 shrink-0 text-muted-foreground/60'
            aria-hidden='true'
          />
        )}
        <span className='shrink-0 text-muted-foreground'>{clock(hit.at)}</span>
        <span className='w-10 shrink-0 text-[10px] text-muted-foreground/80'>
          {hit.method}
        </span>
        <span
          className={cn(
            'shrink-0',
            hit.status >= 200 && hit.status < 400
              ? 'text-muted-foreground'
              : 'text-destructive',
          )}
        >
          {hit.status || 'ERR'}
        </span>
        <span className='min-w-0 flex-1 truncate text-muted-foreground/70'>
          {hit.query ? `?${hit.query}` : (hit.error ?? '')}
        </span>
        <span className='shrink-0 text-muted-foreground/60'>{hit.ms}ms</span>
      </button>

      {open && (
        <div className='space-y-2 border-t border-border/20 bg-muted/10 px-2 py-1.5'>
          {hit.error && (
            <p className='font-mono text-[10.5px] break-all text-destructive'>
              {hit.error}
            </p>
          )}
          <div className='grid gap-2 lg:grid-cols-2'>
            <Section
              title={t('Netlog-Req')}
              meta={reqMeta}
              onCopy={() => void copy(hit.reqBody ?? '')}
            >
              <div className='space-y-0.5'>
                {query && <JsonNode name='query' value={query} depth={0} />}
                {(hit.reqBody || !query) && (
                  <BodyView
                    text={hit.reqBody}
                    type={hit.reqType}
                    truncated={hit.reqTruncated}
                    empty={t('Netlog-No-Body')}
                  />
                )}
              </div>
            </Section>
            <Section
              title={t('Netlog-Res')}
              meta={hit.resType ?? ''}
              onCopy={() => void copy(hit.resBody ?? '')}
            >
              <BodyView
                text={hit.resBody}
                type={hit.resType}
                truncated={hit.resTruncated}
                empty={t('Netlog-No-Body')}
              />
            </Section>
          </div>
        </div>
      )}
    </div>
  );
}

const NetlogPage = () => {
  const { t } = useTranslation();

  const [port, setPort] = useState(0);
  const [targets, setTargets] = useState<Nvmd.NetTarget[]>([]);
  const [days, setDays] = useState<string[]>([]);
  /** 渲染里不调 Date.now()：挂载时取一次，跨天由事件刷新兜住 */
  const [today] = useState(() => dayKey(Date.now()));
  const [day, setDay] = useState(today);
  const [hits, setHits] = useState<Nvmd.NetHit[]>([]);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  /** 端口、目标、有记录的日期：事件回调里也会调，跨天时补上新的一天 */
  const refreshMeta = useCallback(async () => {
    try {
      const [nextPort, nextTargets, nextDays] = await Promise.all([
        netlogPort(),
        netlogTargets(),
        netlogDays(),
      ]);
      setPort(nextPort);
      setTargets(nextTargets);
      // 今天永远可选，哪怕还没有记录
      const merged = [...new Set([today, ...nextDays])];
      merged.sort((a, b) => (a < b ? 1 : -1));
      setDays(merged);
    } catch (error) {
      toast.error(t('Netlog-Failed', { error: String(error) }));
    }
  }, [t, today]);

  useEffect(() => {
    let alive = true;
    Promise.all([netlogPort(), netlogTargets(), netlogDays()])
      .then(([nextPort, nextTargets, nextDays]) => {
        if (!alive) return;
        setPort(nextPort);
        setTargets(nextTargets);
        const merged = [...new Set([today, ...nextDays])];
        merged.sort((a, b) => (a < b ? 1 : -1));
        setDays(merged);
      })
      .catch((error) => {
        if (alive) toast.error(t('Netlog-Failed', { error: String(error) }));
      });
    return () => {
      alive = false;
    };
  }, [t, today]);

  // 当天记录：切日期、有新请求都重拉；同时顺带对一次日期清单
  useEffect(() => {
    let alive = true;
    const pull = () => {
      netlogHits(day)
        .then((next) => {
          if (alive) setHits(next);
        })
        .catch((error) => {
          if (alive) toast.error(t('Netlog-Failed', { error: String(error) }));
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    };

    pull();
    const off = listen(CHANGED_EVENT, () => {
      pull();
      void refreshMeta();
    });
    return () => {
      alive = false;
      void off.then((stop) => stop());
    };
  }, [day, refreshMeta, t]);

  const add = useCallback(async () => {
    const base = draft.trim();
    if (!base) return;
    try {
      setTargets(await netlogAddTarget(base));
      setDraft('');
    } catch (error) {
      toast.error(t('Netlog-Failed', { error: String(error) }));
    }
  }, [draft, t]);

  const remove = useCallback(
    async (id: string) => {
      try {
        setTargets(await netlogRemoveTarget(id));
      } catch (error) {
        toast.error(t('Netlog-Failed', { error: String(error) }));
      }
    },
    [t],
  );

  const copyEntry = useCallback(async () => {
    if (!port) return;
    const base = targets[0]?.base ?? '';
    const entry = `http://127.0.0.1:${port}/g/${base}`;
    try {
      await navigator.clipboard.writeText(entry);
      toast.success(t('Netlog-Copied'));
    } catch (error) {
      toast.error(t('Netlog-Failed', { error: String(error) }));
    }
  }, [port, targets, t]);

  const clearDay = useCallback(async () => {
    try {
      await netlogClear(day);
      setHits([]);
      toast.success(t('Netlog-Cleared'));
    } catch (error) {
      toast.error(t('Netlog-Failed', { error: String(error) }));
    }
  }, [day, t]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return hits;
    return hits.filter((hit) =>
      `${hit.method} ${hit.host}${hit.path}?${hit.query} ${hit.status} ${hit.reqBody ?? ''} ${hit.resBody ?? ''}`
        .toLowerCase()
        .includes(q),
    );
  }, [hits, query]);

  // 按「方法 + 地址」拆接口：GET /users 和 POST /users 是两个接口
  const groups = useMemo(() => {
    const map = new Map<string, Group>();
    for (const hit of filtered) {
      const key = `${hit.method} ${hit.host}${hit.path}`;
      const group = map.get(key);
      if (group) group.hits.push(hit);
      else
        map.set(key, {
          key,
          method: hit.method,
          host: hit.host,
          path: hit.path,
          hits: [hit],
        });
    }
    // hits 已经是新 → 旧，取每组第一条的时间排序
    return [...map.values()].sort((a, b) => b.hits[0].at - a.hits[0].at);
  }, [filtered]);

  const toggle = useCallback((key: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const dayLabel = useCallback(
    (key: string) => {
      if (key === today) return t('Netlog-Today');
      const yesterday = dayKey(Date.now() - 86_400_000);
      if (key === yesterday) return t('Netlog-Yesterday');
      return key.replace(/-/g, '/');
    },
    [t, today],
  );

  return (
    <div className='flex h-full min-h-0 flex-col gap-2'>
      <div className={PAGE_HEADER_CLASS}>
        <div className='flex min-w-0 items-center gap-2'>
          <h1 className='truncate text-sm font-semibold'>{t('netlog')}</h1>
          <span className='hidden truncate text-[11px] text-muted-foreground sm:inline'>
            {t('Netlog-Desc')}
          </span>
        </div>
        <div className='flex shrink-0 items-center gap-1.5'>
          <button
            type='button'
            onClick={() => void copyEntry()}
            title={t('Netlog-Copy-Entry')}
            className='flex h-6 items-center gap-1 rounded-md border border-border/60 bg-background/60 px-1.5 font-mono text-[10.5px] text-muted-foreground transition-colors hover:bg-muted/70'
          >
            <Radio
              className={cn(
                'size-3',
                port ? 'text-primary' : 'text-muted-foreground/50',
              )}
              aria-hidden='true'
            />
            {port ? `127.0.0.1:${port}` : t('Netlog-Offline')}
            <Copy className='size-3 opacity-60' aria-hidden='true' />
          </button>
          <Button
            size='xs'
            variant='ghost'
            className='h-6 text-muted-foreground'
            onClick={() => void clearDay()}
            title={t('Netlog-Clear')}
          >
            <Trash2 aria-hidden='true' />
          </Button>
        </div>
      </div>

      {/* 要监听的地址：只有保存过的目标才会被转发和记录 */}
      <div className='flex shrink-0 flex-col gap-1.5 rounded-xl border border-border/50 bg-card/50 p-2'>
        <div className='flex items-center gap-1.5'>
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void add();
            }}
            placeholder={t('Netlog-Target-Placeholder')}
            spellCheck={false}
            className='h-7 min-w-0 flex-1 rounded-md border border-border/60 bg-background/70 px-2 font-mono text-[11.5px] outline-none placeholder:font-sans focus-visible:border-ring'
          />
          <Button size='xs' className='h-6' onClick={() => void add()}>
            {t('Netlog-Add')}
          </Button>
        </div>

        <div className='flex flex-wrap items-center gap-1'>
          {targets.length === 0 ? (
            <span className='text-[11px] text-muted-foreground'>
              {t('Netlog-No-Target')}
            </span>
          ) : (
            targets.map((target) => (
              <span
                key={target.id}
                className='flex h-5 items-center gap-1 rounded-md bg-secondary/70 pr-0.5 pl-1.5 font-mono text-[10.5px]'
              >
                <span className='max-w-[22rem] truncate'>{target.base}</span>
                <button
                  type='button'
                  onClick={() => void remove(target.id)}
                  title={t('Clipboard-Delete')}
                  className='grid size-4 place-items-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground'
                >
                  <X className='size-3' aria-hidden='true' />
                </button>
              </span>
            ))
          )}
        </div>
        <p className='flex flex-wrap items-center gap-1 text-[10.5px] text-muted-foreground/80'>
          <span>{t('Netlog-Hint')}</span>
          <code className='rounded-sm bg-muted/60 px-1 font-mono text-[10px]'>
            {port ? `http://127.0.0.1:${port}/g/` : t('Netlog-Offline')}
          </code>
        </p>
      </div>

      <div className='flex min-h-0 flex-1 gap-2'>
        {/* 日期：只列有记录的日子，今天永远在 */}
        <aside className='flex min-h-0 w-32 shrink-0 flex-col rounded-xl border border-border/50 bg-card/50 p-1.5'>
          <span className='px-1.5 pt-0.5 pb-1 text-[10px] font-medium text-muted-foreground'>
            {t('Netlog-Days')}
          </span>
          <nav className='min-h-0 flex-1 space-y-0.5 overflow-y-auto'>
            {days.map((key) => (
              <button
                key={key}
                type='button'
                onClick={() => setDay(key)}
                className={cn(
                  'flex w-full items-center rounded-md px-1.5 py-1 text-left text-[11.5px] transition-colors hover:bg-background/60',
                  day === key && 'bg-background font-medium shadow-sm',
                )}
              >
                <span className='truncate'>{dayLabel(key)}</span>
              </button>
            ))}
          </nav>
        </aside>

        <section className='flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border/50 bg-card/50'>
          <div className='flex h-9 shrink-0 items-center gap-1.5 border-b border-border/40 px-2'>
            <Search
              className='size-3.5 shrink-0 text-muted-foreground'
              aria-hidden='true'
            />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('Netlog-Search')}
              spellCheck={false}
              className='h-full min-w-0 flex-1 bg-transparent text-[11.5px] outline-none placeholder:text-muted-foreground/70'
            />
            <span className='shrink-0 text-[10.5px] text-muted-foreground'>
              {t('Netlog-Count', { n: filtered.length })}
            </span>
          </div>

          <div className='min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2'>
            {loading ? null : groups.length === 0 ? (
              <div className='grid h-full place-items-center text-[11.5px] text-muted-foreground'>
                {t('Netlog-Empty')}
              </div>
            ) : (
              groups.map((group) => {
                const open = !collapsed.has(group.key);
                return (
                  <div
                    key={group.key}
                    className='overflow-hidden rounded-lg border border-border/40 bg-background/40'
                  >
                    <button
                      type='button'
                      onClick={() => toggle(group.key)}
                      className='flex w-full items-center gap-1.5 px-2 py-1.5 text-left transition-colors hover:bg-muted/50'
                    >
                      {open ? (
                        <ChevronDown
                          className='size-3 shrink-0 text-muted-foreground'
                          aria-hidden='true'
                        />
                      ) : (
                        <ChevronRight
                          className='size-3 shrink-0 text-muted-foreground'
                          aria-hidden='true'
                        />
                      )}
                      <MethodBadge method={group.method} />
                      <span className='min-w-0 flex-1 truncate font-mono text-[11.5px]'>
                        <span className='text-muted-foreground'>
                          {group.host}
                        </span>
                        {group.path}
                      </span>
                      <span className='shrink-0 text-[10.5px] text-muted-foreground'>
                        {t('Netlog-Count', { n: group.hits.length })}
                      </span>
                      <span className='shrink-0 font-mono text-[10.5px] text-muted-foreground/70'>
                        {clock(group.hits[0].at)}
                      </span>
                    </button>

                    {open && (
                      <div className='border-t border-border/30'>
                        {group.hits.map((hit) => (
                          <HitRow key={hit.id} hit={hit} />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

export const Component = NetlogPage;
export default NetlogPage;
