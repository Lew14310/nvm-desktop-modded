import {
  Braces,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  FolderTree,
  Plus,
  Radar,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { listen } from '@tauri-apps/api/event';
import { toast } from 'sonner';

import {
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  netlogAddBase,
  netlogAddProject,
  netlogClear,
  netlogDays,
  netlogHits,
  netlogImportProjects,
  netlogPort,
  netlogProjects,
  netlogRemoveBase,
  netlogRemoveProject,
  netlogReplay,
  projectList,
} from '@/services/cmds';

/** 后端每记一条都会发这个事件 */
const CHANGED_EVENT = 'nvmd-netlog-changed';

/** 固定的四种方法：不管当天有没有请求都摆在这儿 */
const METHODS = ['ALL', 'GET', 'POST', 'PUT', 'DELETE'] as const;
type MethodKey = (typeof METHODS)[number];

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

/** 日历格子：补上前后两个月的空位，保证整周对齐（和剪贴板页同一套日期选择器） */
type Cell = { key: string; day: number; inMonth: boolean };

function monthCells(year: number, month: number): Cell[] {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7; // 周一排第一列
  const total = new Date(year, month + 1, 0).getDate();
  const cells: Cell[] = [];
  const push = (d: Date, inMonth: boolean) =>
    cells.push({ key: dayKey(d.getTime()), day: d.getDate(), inMonth });
  for (let i = lead; i > 0; i -= 1) push(new Date(year, month, 1 - i), false);
  for (let d = 1; d <= total; d += 1) push(new Date(year, month, d), true);
  for (let d = 1; cells.length % 7 !== 0; d += 1)
    push(new Date(year, month + 1, d), false);
  return cells;
}

/** 同名键收成数组，header 与 query 都可能有重复键 */
function pairMap(pairs: [string, string][]) {
  const result: Record<string, string | string[]> = {};
  for (const [key, value] of pairs) {
    const prev = result[key];
    if (prev === undefined) result[key] = value;
    else if (Array.isArray(prev)) prev.push(value);
    else result[key] = [prev, value];
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

/** `a=1&b=2` → `{ a: '1', b: '2' }` */
function formParams(raw: string) {
  if (!raw) return undefined;
  return pairMap([...new URLSearchParams(raw)]);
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

/** 请求体/响应体：JSON 拆成结构、表单拆成键值，其余原样返回（复制 JSON 时也用它） */
function bodyValue(text: string | null, type: string | null) {
  if (!text) return undefined;
  const contentType = (type ?? '').toLowerCase();
  const parsed =
    parseJson(text, contentType.includes('json')) ??
    (contentType.includes('x-www-form-urlencoded')
      ? formParams(text)
      : undefined);
  return parsed ?? text;
}

/** 去掉空项，复制出去的 JSON 才干净 */
function compact(input: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) out[key] = value;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** 只剩 body 一项时直接摊开，省掉一层没有意义的 body 包裹 */
function bodyOnly(value: Record<string, unknown> | undefined) {
  if (!value) return undefined;
  const keys = Object.keys(value);
  return keys.length === 1 && keys[0] === 'body' ? value.body : value;
}

/** 地址栏窄，去掉协议头能多露几个字符 */
function prettyBase(base: string) {
  return base.replace(/^https?:\/\//, '');
}

/** 记录属于哪个项目：新记录带 id，旧记录按地址前缀猜 */
function belongsTo(hit: Nvmd.NetHit, project: Nvmd.NetProject) {
  if (hit.projectId) return hit.projectId === project.id;
  return project.bases.some((base) => hit.url.startsWith(base.base));
}

/** 命中的地址前缀，用来把 https://host/businessApi 这段藏掉 */
function baseOf(hit: Nvmd.NetHit, project: Nvmd.NetProject | null) {
  return project?.bases.find((base) => {
    if (!hit.url.startsWith(base.base)) return false;
    const rest = hit.url.slice(base.base.length);
    return rest === '' || rest.startsWith('/') || rest.startsWith('?');
  })?.base;
}

/** 接口路径：去掉项目地址前缀，只留 /patient/list 这段 */
function relPath(hit: Nvmd.NetHit, project: Nvmd.NetProject | null) {
  const base = baseOf(hit, project);
  const rest = base ? hit.url.slice(base.length) : `${hit.host}${hit.path}`;
  const pathOnly = rest.split('?')[0];
  return pathOnly || '/';
}

type Group = {
  key: string;
  method: string;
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
  // headers 一屏都是样板值，默认收着；其余到第三层为止敞开
  const [open, setOpen] = useState(depth < 3);

  const entries: [string, unknown][] | undefined = Array.isArray(value)
    ? value.map((item, index) => [String(index), item])
    : value !== null && typeof value === 'object'
      ? Object.entries(value as Record<string, unknown>)
      : undefined;

  if (!entries) {
    // 多行原文单独成块：塞在 flex 行里会把整行撑歪
    if (typeof value === 'string' && value.includes('\n')) {
      return (
        <div>
          {name !== undefined && (
            <span className='text-muted-foreground'>{name}:</span>
          )}
          <pre className='max-h-40 overflow-auto break-all whitespace-pre-wrap text-muted-foreground'>
            {value}
          </pre>
        </div>
      );
    }
    return (
      <div className='flex gap-1 break-all whitespace-pre-wrap'>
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
          <span
            className={cn(
              'shrink-0 text-muted-foreground',
              // query / body / headers 是分区名，比字段名亮一点
              depth === 1 && 'font-medium text-foreground/80',
            )}
          >
            {name}:
          </span>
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

/** 参数区：query / body 合成一棵树（跟「复制成 JSON」出来的结构一致） */
function ParamsView({
  value,
  truncated,
  empty,
}: {
  value: unknown;
  truncated: boolean;
  empty: string;
}) {
  const { t } = useTranslation();
  if (value === undefined) {
    return <span className='text-muted-foreground/50'>{empty}</span>;
  }

  // 只有 query 或只有 body 时，省掉那层只有一项的 `{1}`
  const entries =
    value !== null && typeof value === 'object' && !Array.isArray(value)
      ? Object.entries(value as Record<string, unknown>)
      : [];
  const single = entries.length === 1 ? entries[0] : undefined;

  return (
    <div className='space-y-0.5 font-mono text-[10.5px] leading-4'>
      {single ? (
        <JsonNode name={single[0]} value={single[1]} depth={0} />
      ) : (
        <JsonNode value={value} depth={0} />
      )}
      {truncated && (
        <p className='text-[10px] text-muted-foreground/70'>
          {t('Netlog-Truncated')}
        </p>
      )}
    </div>
  );
}

/** 请求头 / 响应头：单独一块，扁平列出来，不再套一层 `{n}` */
function HeaderBlock({
  title,
  value,
  onCopy,
}: {
  title: string;
  value: Record<string, string | string[]>;
  onCopy: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className='space-y-0.5 font-mono text-[10.5px] leading-4'>
      <div className='flex items-center gap-1'>
        <span className='text-[10px] font-medium text-muted-foreground'>
          {title}
        </span>
        <span className='text-[9.5px] text-muted-foreground/60'>
          {Object.keys(value).length}
        </span>
        <button
          type='button'
          onClick={onCopy}
          title={t('Netlog-Copy-Json')}
          className='ml-auto flex h-4 shrink-0 items-center gap-0.5 rounded-sm px-1 text-muted-foreground/60 transition-colors hover:bg-muted hover:text-foreground'
        >
          <Braces className='size-2.5' aria-hidden='true' />
          <span className='font-mono text-[9px]'>JSON</span>
        </button>
      </div>
      {Object.entries(value).map(([key, item]) => (
        <JsonNode key={key} name={key} value={item} depth={1} />
      ))}
    </div>
  );
}

function Section({
  title,
  meta,
  onCopy,
  onCopyJson,
  children,
}: {
  title: string;
  meta: string;
  onCopy: () => void;
  onCopyJson?: () => void;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className='flex min-w-0 flex-col'>
      <div className='mb-1 flex items-center gap-1.5'>
        <span className='shrink-0 text-[10px] font-medium text-muted-foreground'>
          {title}
        </span>
        {meta && (
          <span className='min-w-0 truncate font-mono text-[9.5px] text-muted-foreground/60'>
            {meta}
          </span>
        )}
        <div className='ml-auto flex shrink-0 items-center gap-0.5'>
          <button
            type='button'
            onClick={onCopy}
            title={t('Netlog-Copy-Raw')}
            className='grid size-4 place-items-center rounded-sm text-muted-foreground/60 transition-colors hover:bg-muted hover:text-foreground'
          >
            <Copy className='size-2.5' aria-hidden='true' />
          </button>
          {onCopyJson && (
            <button
              type='button'
              onClick={onCopyJson}
              title={t('Netlog-Copy-Json')}
              className='flex h-4 items-center gap-0.5 rounded-sm px-1 text-muted-foreground/60 transition-colors hover:bg-muted hover:text-foreground'
            >
              <Braces className='size-2.5' aria-hidden='true' />
              <span className='font-mono text-[9px]'>JSON</span>
            </button>
          )}
        </div>
      </div>
      <div className='max-h-56 flex-1 overflow-auto rounded-md border border-border/40 bg-background/60 px-1.5 py-1'>
        {children}
      </div>
    </div>
  );
}

/** 一条请求：点开看它的请求参数、自定义头与返回参数 */
function HitRow({ hit }: { hit: Nvmd.NetHit }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  const query = formParams(hit.query);
  const reqHeaders = pairMap(hit.reqHeaders);
  const resHeaders = pairMap(hit.resHeaders);
  // query 已经在树里了，标题后面只留 content-type，免得同一串出现两遍
  const reqMeta = hit.reqType ?? '';

  /** 参数（query + body）与头分开：树和「复制成 JSON」各用自己那份 */
  const reqParams = bodyOnly(
    compact({ query, body: bodyValue(hit.reqBody, hit.reqType) }),
  );
  const resParams = bodyOnly(
    compact({ body: bodyValue(hit.resBody, hit.resType) }),
  );

  const [replaying, setReplaying] = useState(false);

  /** 按这条记录的原样再发一次，新记录由后端落盘后推回来 */
  const replay = useCallback(async () => {
    setReplaying(true);
    try {
      const next = await netlogReplay(hit.id);
      if (next.status === 0) {
        toast.error(t('Netlog-Replay-Failed', { error: next.error ?? '' }));
      } else {
        toast.success(
          t('Netlog-Replayed', { status: next.status, ms: next.ms }),
        );
      }
    } catch (error) {
      toast.error(t('Netlog-Failed', { error: String(error) }));
    } finally {
      setReplaying(false);
    }
  }, [hit.id, t]);

  const copy = useCallback(
    async (text: string, asJson = false) => {
      if (!text) return;
      try {
        await navigator.clipboard.writeText(text);
        toast.success(t(asJson ? 'Netlog-Copied-Json' : 'Netlog-Copied-Body'));
      } catch (error) {
        toast.error(t('Netlog-Failed', { error: String(error) }));
      }
    },
    [t],
  );

  const copyJson = useCallback(
    (value: unknown) => {
      if (value === undefined) return;
      void copy(JSON.stringify(value, null, 2), true);
    },
    [copy],
  );

  return (
    <div className='border-t border-border/20 first:border-t-0'>
      <button
        type='button'
        onClick={() => setOpen((prev) => !prev)}
        className='flex w-full items-center gap-2 py-1 pr-2 pl-7 text-left font-mono text-[10.5px] transition-colors hover:bg-muted/40'
      >
        {open ? (
          <ChevronDown
            className='size-2.5 shrink-0 text-muted-foreground/50'
            aria-hidden='true'
          />
        ) : (
          <ChevronRight
            className='size-2.5 shrink-0 text-muted-foreground/50'
            aria-hidden='true'
          />
        )}
        <span className='shrink-0 text-muted-foreground'>{clock(hit.at)}</span>
        <span
          className={cn(
            'w-7 shrink-0',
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
        <span className='w-14 shrink-0 text-right text-muted-foreground/50'>
          {hit.ms}ms
        </span>
      </button>

      {open && (
        <div className='space-y-2 border-t border-border/20 bg-muted/10 px-2 py-2'>
          <div className='flex items-center gap-2'>
            {hit.error ? (
              <p
                title={hit.error}
                className='min-w-0 flex-1 truncate font-mono text-[10.5px] text-destructive'
              >
                {hit.error}
              </p>
            ) : (
              <span className='flex-1' />
            )}
            <Button
              variant='outline'
              size='xs'
              className='h-6 shrink-0'
              disabled={replaying}
              onClick={() => void replay()}
            >
              <RefreshCw
                className={cn('size-3', replaying && 'animate-spin')}
                aria-hidden='true'
              />
              {t('Netlog-Replay')}
            </Button>
          </div>
          <div className='grid gap-2 lg:grid-cols-2'>
            <Section
              title={t('Netlog-Req')}
              meta={reqMeta}
              onCopy={() => void copy(hit.reqBody ?? '')}
              onCopyJson={reqParams ? () => copyJson(reqParams) : undefined}
            >
              <div className='space-y-2'>
                <ParamsView
                  value={reqParams}
                  truncated={hit.reqTruncated}
                  empty={t('Netlog-No-Body')}
                />
                {reqHeaders && (
                  <div className='border-t border-border/60 pt-2'>
                    <HeaderBlock
                      title={t('Netlog-Req-Headers')}
                      value={reqHeaders}
                      onCopy={() => copyJson(reqHeaders)}
                    />
                  </div>
                )}
              </div>
            </Section>
            <Section
              title={t('Netlog-Res')}
              meta={hit.resType ?? ''}
              onCopy={() => void copy(hit.resBody ?? '')}
              onCopyJson={resParams ? () => copyJson(resParams) : undefined}
            >
              <div className='space-y-2'>
                <ParamsView
                  value={resParams}
                  truncated={hit.resTruncated}
                  empty={t('Netlog-No-Body')}
                />
                {resHeaders && (
                  <div className='border-t border-border/60 pt-2'>
                    <HeaderBlock
                      title={t('Netlog-Res-Headers')}
                      value={resHeaders}
                      onCopy={() => copyJson(resHeaders)}
                    />
                  </div>
                )}
              </div>
            </Section>
          </div>
        </div>
      )}
    </div>
  );
}

const NetlogPage = () => {
  const { t, i18n } = useTranslation();

  const [port, setPort] = useState(0);
  const [projects, setProjects] = useState<Nvmd.NetProject[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [days, setDays] = useState<string[]>([]);
  /** 渲染里不调 Date.now()：挂载时取一次，跨天由事件刷新兜住 */
  const [today] = useState(() => dayKey(Date.now()));
  const [day, setDay] = useState(today);
  const [hits, setHits] = useState<Nvmd.NetHit[]>([]);
  const [query, setQuery] = useState('');
  const [method, setMethod] = useState<MethodKey>('ALL');
  const [draft, setDraft] = useState('');
  const [projectDraft, setProjectDraft] = useState('');
  /** 新建面板里列出的 Node 项目名，点一下就拉过来 */
  const [nodeNames, setNodeNames] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  /** 地址输入框平时收着，选中项目后点一下才展开 */
  const [baseEditing, setBaseEditing] = useState(false);
  const baseRef = useRef<HTMLInputElement>(null);
  /** 日历弹层：和剪贴板页一致，可翻月份选任意一天 */
  const [calOpen, setCalOpen] = useState(false);
  const [view, setView] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });

  /** 日历表头跟随界面语言：i18n 存 zh_CN，Intl 只认 zh-CN */
  const intlLocale = i18n.language.replace('_', '-');
  const weekdays = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(intlLocale, { weekday: 'narrow' });
    return Array.from({ length: 7 }, (_, i) =>
      fmt.format(new Date(2024, 0, 1 + i)),
    );
  }, [intlLocale]);
  const cells = useMemo(
    () => monthCells(view.year, view.month),
    [view.year, view.month],
  );

  // 输入框只在编辑态存在，挂载 / 切项目后补一次焦点
  useEffect(() => {
    if (baseEditing) baseRef.current?.focus();
  }, [baseEditing, activeId]);

  /** 项目被删掉时自动落回第一个，不用额外 effect 纠正 */
  const active = useMemo(
    () =>
      projects.find((project) => project.id === activeId) ??
      projects[0] ??
      null,
    [projects, activeId],
  );

  /** 端口、项目、有记录的日期：事件回调里也会调，跨天时补上新的一天 */
  const refreshMeta = useCallback(async () => {
    try {
      const [nextPort, nextProjects, nextDays] = await Promise.all([
        netlogPort(),
        netlogProjects(),
        netlogDays(),
      ]);
      setPort(nextPort);
      setProjects(nextProjects);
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
    Promise.all([netlogPort(), netlogProjects(), netlogDays()])
      .then(([nextPort, nextProjects, nextDays]) => {
        if (!alive) return;
        setPort(nextPort);
        setProjects(nextProjects);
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

  const addBase = useCallback(async () => {
    const base = draft.trim();
    if (!base || !active) return;
    try {
      setProjects(await netlogAddBase(active.id, base));
      setDraft('');
      setBaseEditing(false);
    } catch (error) {
      // 地址不合法时保持编辑态，方便就地改
      toast.error(t('Netlog-Failed', { error: String(error) }));
    }
  }, [draft, active, t]);

  const removeBase = useCallback(
    async (baseId: string) => {
      if (!active) return;
      try {
        setProjects(await netlogRemoveBase(active.id, baseId));
      } catch (error) {
        toast.error(t('Netlog-Failed', { error: String(error) }));
      }
    },
    [active, t],
  );

  const createProject = useCallback(async () => {
    const name = projectDraft.trim();
    if (!name) return;
    try {
      const next = await netlogAddProject(name);
      setProjects(next);
      // 后端是 push 到末尾，新建的就在最后
      setActiveId(next[next.length - 1]?.id ?? null);
      setProjectDraft('');
      setCreating(false);
      setBaseEditing(true);
    } catch (error) {
      toast.error(t('Netlog-Failed', { error: String(error) }));
    }
  }, [projectDraft, t]);

  const removeProject = useCallback(
    async (id: string) => {
      try {
        setProjects(await netlogRemoveProject(id));
      } catch (error) {
        toast.error(t('Netlog-Failed', { error: String(error) }));
      }
    },
    [t],
  );

  /** Node 里还没拉过来的项目名，去重后摆进新建面板 */
  const importable = useMemo(() => {
    const have = new Set(projects.map((project) => project.name));
    return [...new Set(nodeNames)].filter((name) => name && !have.has(name));
  }, [nodeNames, projects]);

  /** 打开新建面板时顺手读一遍 Node 项目名；读不到就只留手工输入 */
  const toggleCreate = useCallback(async () => {
    if (creating) {
      setCreating(false);
      return;
    }
    setCreating(true);
    try {
      const list = await projectList();
      setNodeNames(list.map((item) => (item.alias ?? '').trim() || item.name));
    } catch {
      // 项目列表读不到不影响手工建
    }
  }, [creating]);

  const pullProjects = useCallback(
    async (names: string[]) => {
      if (names.length === 0) return;
      try {
        const next = await netlogImportProjects(names);
        setProjects(next);
        setCreating(false);
        setNodeNames([]);
        const picked = next.find((project) => names.includes(project.name));
        if (picked) setActiveId(picked.id);
        // 拉过来紧接着就是绑地址，直接展开地址输入
        setBaseEditing(true);
      } catch (error) {
        toast.error(t('Netlog-Failed', { error: String(error) }));
      }
    },
    [t],
  );

  const copyEntry = useCallback(async () => {
    if (!port) return;
    const base = active?.bases[0]?.base ?? '';
    const entry = `http://127.0.0.1:${port}/g/${base}`;
    try {
      await navigator.clipboard.writeText(entry);
      toast.success(t('Netlog-Copied'));
    } catch (error) {
      toast.error(t('Netlog-Failed', { error: String(error) }));
    }
  }, [port, active, t]);

  const clearDay = useCallback(async () => {
    try {
      await netlogClear(day, active?.id);
      setHits([]);
      toast.success(t('Netlog-Cleared'));
    } catch (error) {
      toast.error(t('Netlog-Failed', { error: String(error) }));
    }
  }, [day, active, t]);

  // 先按项目、再按搜索词筛；方法 tab 的计数基于这两层，切 tab 时数字不跳
  const searched = useMemo(() => {
    if (!active) return [];
    const q = query.trim().toLowerCase();
    return hits.filter((hit) => {
      if (!belongsTo(hit, active)) return false;
      if (!q) return true;
      return `${hit.method} ${hit.url} ${hit.status} ${hit.reqBody ?? ''} ${hit.resBody ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [hits, active, query]);

  const counts = useMemo(() => {
    const map: Record<string, number> = { ALL: searched.length };
    for (const item of searched) {
      map[item.method] = (map[item.method] ?? 0) + 1;
    }
    return map;
  }, [searched]);

  const filtered = useMemo(
    () =>
      method === 'ALL'
        ? searched
        : searched.filter((hit) => hit.method === method),
    [searched, method],
  );

  // 按「方法 + 接口路径」拆：GET /users 和 POST /users 是两个接口
  const groups = useMemo(() => {
    const map = new Map<string, Group>();
    for (const hit of filtered) {
      const path = relPath(hit, active);
      const key = `${hit.method} ${path}`;
      const group = map.get(key);
      if (group) group.hits.push(hit);
      else map.set(key, { key, method: hit.method, path, hits: [hit] });
    }
    // hits 已经是新 → 旧，取每组第一条的时间排序
    return [...map.values()].sort((a, b) => b.hits[0].at - a.hits[0].at);
  }, [filtered, active]);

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
      <div className='flex min-h-0 flex-1 gap-2'>
        {/* 左栏：项目（选中时展开地址）在上、本机入口与清空固定在底部 */}
        <aside className='flex min-h-0 w-48 shrink-0 flex-col gap-2 lg:w-56'>
          <div className='nvmd-panel-card flex min-h-0 flex-1 flex-col overflow-hidden'>
            <div className='flex h-8 shrink-0 items-center justify-between border-b border-border/40 px-2.5'>
              <span className='text-[10px] font-semibold tracking-wide text-muted-foreground'>
                {t('Netlog-Projects')}
              </span>
              <button
                type='button'
                onClick={() => void toggleCreate()}
                title={t('Netlog-New-Project')}
                className='grid size-4 place-items-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground'
              >
                <Plus className='size-3' aria-hidden='true' />
              </button>
            </div>

            {creating && (
              <div className='shrink-0 space-y-1 border-b border-border/40 bg-background/30 p-1.5'>
                <input
                  // eslint-disable-next-line jsx-a11y/no-autofocus
                  autoFocus
                  value={projectDraft}
                  onChange={(event) => setProjectDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void createProject();
                    if (event.key === 'Escape') setCreating(false);
                  }}
                  placeholder={t('Netlog-New-Project')}
                  className='h-6 w-full rounded-md border border-border/60 bg-background/70 px-1.5 text-[11px] outline-none focus-visible:border-ring'
                />

                {importable.length > 0 && (
                  <div className='rounded-md border border-border/50 bg-background/40 p-1'>
                    <div className='flex items-center gap-1 px-0.5 pb-1'>
                      <span className='min-w-0 flex-1 truncate text-[9.5px] text-muted-foreground'>
                        {t('Netlog-From-Node')}
                      </span>
                      <button
                        type='button'
                        onClick={() => void pullProjects(importable)}
                        className='shrink-0 text-[9.5px] text-primary hover:underline'
                      >
                        {t('Netlog-Import-All')}
                      </button>
                    </div>
                    <div className='max-h-24 space-y-px overflow-y-auto'>
                      {importable.map((name) => (
                        <button
                          key={name}
                          type='button'
                          onClick={() => void pullProjects([name])}
                          title={name}
                          className='flex w-full items-center gap-1 rounded-sm px-1 py-0.5 text-left transition-colors hover:bg-muted'
                        >
                          <span className='size-1 shrink-0 rounded-full bg-muted-foreground/40' />
                          <span className='min-w-0 flex-1 truncate text-[11px]'>
                            {name}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <nav className='min-h-0 flex-1 space-y-0.5 overflow-y-auto p-1.5'>
              {projects.length === 0 && !creating ? (
                <div className='flex flex-col items-center gap-2 px-2 py-6 text-center'>
                  <span className='grid size-8 place-items-center rounded-xl border border-dashed border-border/70 bg-background/40 text-muted-foreground/70'>
                    <FolderTree className='size-3.5' aria-hidden='true' />
                  </span>
                  <span className='text-[10.5px] leading-4 text-muted-foreground'>
                    {t('Netlog-Project-Empty')}
                  </span>
                </div>
              ) : (
                projects.map((project) => {
                  const current = active?.id === project.id;
                  return (
                    <div key={project.id}>
                      <div
                        className={cn(
                          'group flex items-center rounded-lg pr-0.5 transition-colors hover:bg-background/55',
                          current &&
                            'bg-primary/8 ring-1 ring-primary/15 ring-inset',
                        )}
                      >
                        <button
                          type='button'
                          onClick={() => {
                            setActiveId(project.id);
                            setBaseEditing(false);
                            setDraft('');
                          }}
                          title={project.name}
                          className={cn(
                            'min-w-0 flex-1 truncate px-2 py-1.5 text-left text-[11.5px]',
                            current && 'font-medium text-foreground',
                          )}
                        >
                          {project.name}
                        </button>
                        <button
                          type='button'
                          onClick={() => void removeProject(project.id)}
                          title={t('Netlog-Delete-Project')}
                          className='mr-0.5 grid size-5 shrink-0 place-items-center rounded-sm text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:bg-muted hover:text-foreground'
                        >
                          <X className='size-3' aria-hidden='true' />
                        </button>
                      </div>

                      {/* 只给当前项目展开地址，别的项目收着不占地方 */}
                      {current && (
                        <div className='mt-0.5 mb-1 space-y-1 border-l border-border/50 pr-0.5 pl-2'>
                          {project.bases.map((base) => (
                            <div
                              key={base.id}
                              className='group/base flex items-center gap-0.5'
                            >
                              <span
                                className='min-w-0 flex-1 truncate font-mono text-[10px] leading-4 text-muted-foreground'
                                title={base.base}
                              >
                                {prettyBase(base.base)}
                              </span>
                              <button
                                type='button'
                                onClick={() => void removeBase(base.id)}
                                title={t('Clipboard-Delete')}
                                className='grid size-3.5 shrink-0 place-items-center rounded-sm text-muted-foreground/60 opacity-0 transition-opacity group-hover/base:opacity-100 hover:bg-muted hover:text-foreground'
                              >
                                <X className='size-2.5' aria-hidden='true' />
                              </button>
                            </div>
                          ))}

                          {baseEditing ? (
                            <div className='flex items-center gap-1'>
                              <input
                                ref={baseRef}
                                value={draft}
                                onChange={(event) =>
                                  setDraft(event.target.value)
                                }
                                onKeyDown={(event) => {
                                  if (event.key === 'Enter') void addBase();
                                  if (event.key === 'Escape') {
                                    setDraft('');
                                    setBaseEditing(false);
                                  }
                                }}
                                placeholder={t('Netlog-Target-Placeholder')}
                                spellCheck={false}
                                className='h-6 min-w-0 flex-1 rounded-md border border-border/60 bg-background/70 px-1.5 font-mono text-[10px] outline-none placeholder:font-sans focus-visible:border-ring'
                              />
                              <button
                                type='button'
                                onClick={() => void addBase()}
                                title={t('Netlog-Add')}
                                className='grid size-4 shrink-0 place-items-center rounded-sm text-primary hover:bg-muted'
                              >
                                <Check className='size-3' aria-hidden='true' />
                              </button>
                              <button
                                type='button'
                                onClick={() => {
                                  setDraft('');
                                  setBaseEditing(false);
                                }}
                                title={t('Cancel')}
                                className='grid size-4 shrink-0 place-items-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground'
                              >
                                <X className='size-3' aria-hidden='true' />
                              </button>
                            </div>
                          ) : (
                            <button
                              type='button'
                              onClick={() => setBaseEditing(true)}
                              className='flex w-full items-center gap-1 rounded-md border border-dashed border-border/60 px-1.5 py-0.5 text-[10px] text-muted-foreground transition-colors hover:border-border hover:bg-background/60 hover:text-foreground'
                            >
                              <Plus className='size-2.5' aria-hidden='true' />
                              {t('Netlog-Add-Target')}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </nav>

            {/* 本机入口与清空固定收在左栏底部，不再单独占顶部一行 */}
            <div className='flex shrink-0 items-center gap-1 border-t border-border/40 bg-background/25 p-1.5'>
              <button
                type='button'
                onClick={() => void copyEntry()}
                title={t('Netlog-Copy-Entry')}
                className='flex h-6 min-w-0 flex-1 items-center gap-1 rounded-md border border-border/50 bg-background/55 px-1.5 font-mono text-[9.5px] text-muted-foreground transition-colors hover:border-border hover:bg-background hover:text-foreground'
              >
                <Radar
                  className={cn(
                    'size-3 shrink-0',
                    port ? 'text-primary' : 'text-muted-foreground/50',
                  )}
                  aria-hidden='true'
                />
                <span className='min-w-0 flex-1 truncate text-left'>
                  {port ? `127.0.0.1:${port}/g/` : t('Netlog-Offline')}
                </span>
                <Copy
                  className='size-3 shrink-0 opacity-60'
                  aria-hidden='true'
                />
              </button>
              <Button
                size='icon-xs'
                variant='ghost'
                className='size-6 shrink-0 text-muted-foreground hover:text-destructive'
                onClick={() => void clearDay()}
                title={t('Netlog-Clear')}
                aria-label={t('Netlog-Clear')}
              >
                <Trash2 className='size-3.5' aria-hidden='true' />
              </Button>
            </div>
          </div>
        </aside>

        <section className='nvmd-panel-card flex min-h-0 flex-1 flex-col overflow-hidden'>
          {/* 一行装下日期、方法筛选和搜索，窄窗口自动换行，不再各占一行 */}
          <div className='flex min-h-8 shrink-0 flex-wrap items-center gap-1.5 border-b border-border/40 px-2.5 py-1'>
            <Popover
              open={calOpen}
              onOpenChange={(open) => {
                if (open) {
                  const [year, month] = day.split('-').map(Number);
                  setView({ year, month: month - 1 });
                }
                setCalOpen(open);
              }}
            >
              <PopoverTrigger className='flex h-6 shrink-0 items-center gap-1 rounded px-1.5 text-xs font-medium transition-colors hover:bg-muted/60'>
                <CalendarDays
                  className='size-3.5 shrink-0 text-muted-foreground'
                  aria-hidden='true'
                />
                <span className='truncate'>{dayLabel(day)}</span>
                <ChevronDown
                  className='size-3 shrink-0 text-muted-foreground/70'
                  aria-hidden='true'
                />
              </PopoverTrigger>
              <PopoverContent align='start' className='w-64 p-2'>
                <div className='flex items-center justify-between'>
                  <Button
                    size='icon'
                    variant='ghost'
                    className='size-6'
                    onClick={() =>
                      setView(({ year, month }) =>
                        month === 0
                          ? { year: year - 1, month: 11 }
                          : { year, month: month - 1 },
                      )
                    }
                  >
                    <ChevronLeft className='size-3.5' aria-hidden='true' />
                  </Button>
                  <span className='text-xs font-medium'>
                    {view.year}/{String(view.month + 1).padStart(2, '0')}
                  </span>
                  <Button
                    size='icon'
                    variant='ghost'
                    className='size-6'
                    onClick={() =>
                      setView(({ year, month }) =>
                        month === 11
                          ? { year: year + 1, month: 0 }
                          : { year, month: month + 1 },
                      )
                    }
                  >
                    <ChevronRight className='size-3.5' aria-hidden='true' />
                  </Button>
                </div>

                <div className='mt-1 grid grid-cols-7 gap-0.5 text-center text-[10px] text-muted-foreground/70'>
                  {weekdays.map((weekday, index) => (
                    <span key={index} className='py-1'>
                      {weekday}
                    </span>
                  ))}
                </div>

                <div className='grid grid-cols-7 gap-0.5'>
                  {cells.map((cell) => (
                    <button
                      key={cell.key}
                      type='button'
                      onClick={() => {
                        setDay(cell.key);
                        setCalOpen(false);
                      }}
                      className={cn(
                        'relative flex h-7 items-center justify-center rounded text-xs transition-colors hover:bg-muted/60',
                        !cell.inMonth && 'text-muted-foreground/40',
                        cell.key === today && 'font-semibold text-primary',
                        cell.key === day &&
                          'bg-primary text-primary-foreground hover:bg-primary',
                      )}
                    >
                      {cell.day}
                      {days.includes(cell.key) && cell.key !== day && (
                        <span className='absolute bottom-0.5 size-1 rounded-full bg-primary/70' />
                      )}
                    </button>
                  ))}
                </div>

                <div className='mt-1 flex justify-end'>
                  <Button
                    size='sm'
                    variant='ghost'
                    className='h-6 px-2 text-[11px]'
                    onClick={() => {
                      setDay(today);
                      setCalOpen(false);
                    }}
                  >
                    {t('Netlog-Today')}
                  </Button>
                </div>
              </PopoverContent>
            </Popover>
            <span
              className='h-3.5 w-px shrink-0 bg-border/50'
              aria-hidden='true'
            />
            <div className='flex min-w-0 items-center gap-0.5 overflow-x-auto'>
              {METHODS.map((item) => (
                <button
                  key={item}
                  type='button'
                  onClick={() => setMethod(item)}
                  className={cn(
                    'flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 font-mono text-[10px] transition-colors',
                    method === item
                      ? 'bg-muted font-semibold text-foreground'
                      : 'text-muted-foreground hover:bg-muted/60',
                  )}
                >
                  {item === 'ALL' ? t('Netlog-Method-All') : item}
                  <span className='text-[9px] opacity-60'>
                    {counts[item] ?? 0}
                  </span>
                </button>
              ))}
            </div>
            <div className='flex h-6 min-w-[7rem] flex-1 items-center gap-1 rounded-md bg-muted/40 px-1.5 focus-within:bg-muted/60'>
              <Search
                className='size-3 shrink-0 text-muted-foreground/70'
                aria-hidden='true'
              />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('Netlog-Search')}
                spellCheck={false}
                className='h-full min-w-0 flex-1 bg-transparent text-[11px] outline-none placeholder:text-muted-foreground/60'
              />
            </div>
          </div>

          <div className='min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2'>
            {loading ? null : !active ? (
              <div className='grid h-full place-items-center px-6 text-center'>
                <div className='flex max-w-[16rem] flex-col items-center gap-2 text-muted-foreground'>
                  <span className='grid size-9 place-items-center rounded-xl border border-dashed border-border/70 bg-background/40'>
                    <FolderTree className='size-4' aria-hidden='true' />
                  </span>
                  <p className='text-[11px] leading-5'>
                    {t('Netlog-No-Project-Hint')}
                  </p>
                </div>
              </div>
            ) : active.bases.length === 0 ? (
              <div className='grid h-full place-items-center px-6'>
                <div className='flex max-w-[17rem] flex-col items-center gap-2 text-center'>
                  <span className='grid size-9 place-items-center rounded-xl border border-dashed border-border/70 bg-background/40 text-muted-foreground'>
                    <Plus className='size-4' aria-hidden='true' />
                  </span>
                  <p className='text-[11.5px] font-medium text-foreground/85'>
                    {t('Netlog-No-Target')}
                  </p>
                  <p className='text-[10.5px] leading-5 text-muted-foreground/75'>
                    {t('Netlog-Hint')}
                    <code className='ml-1 rounded-sm bg-muted/60 px-1 font-mono'>
                      {port
                        ? `http://127.0.0.1:${port}/g/`
                        : t('Netlog-Offline')}
                    </code>
                  </p>
                </div>
              </div>
            ) : groups.length === 0 ? (
              <div className='grid h-full place-items-center px-6 text-center'>
                <div className='flex flex-col items-center gap-2 text-muted-foreground'>
                  <span className='grid size-9 place-items-center rounded-xl border border-dashed border-border/70 bg-background/40'>
                    <Radar className='size-4' aria-hidden='true' />
                  </span>
                  <p className='text-[11px]'>{t('Netlog-Empty')}</p>
                </div>
              </div>
            ) : (
              groups.map((group) => {
                const open = !collapsed.has(group.key);
                return (
                  <div
                    key={group.key}
                    className='nvmd-panel-card overflow-hidden'
                  >
                    <button
                      type='button'
                      onClick={() => toggle(group.key)}
                      className='flex w-full items-center gap-1.5 px-2 py-1.5 text-left transition-colors hover:bg-muted/50'
                    >
                      {open ? (
                        <ChevronDown
                          className='size-3 shrink-0 text-muted-foreground/70'
                          aria-hidden='true'
                        />
                      ) : (
                        <ChevronRight
                          className='size-3 shrink-0 text-muted-foreground/70'
                          aria-hidden='true'
                        />
                      )}
                      <MethodBadge method={group.method} />
                      <span className='min-w-0 flex-1 truncate font-mono text-[11.5px]'>
                        {group.path}
                      </span>
                      <span className='w-14 shrink-0 text-right text-[10px] whitespace-nowrap text-muted-foreground/70'>
                        {t('Netlog-Count', { n: group.hits.length })}
                      </span>
                      <span className='w-14 shrink-0 text-right font-mono text-[10px] text-muted-foreground/50'>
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
