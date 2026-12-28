import {
  Braces,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  NotebookPen,
  Star,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { listen } from '@tauri-apps/api/event';
import { toast } from 'sonner';

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui';
import {
  detectClipKind,
  formatClipJson,
  type ClipKind,
} from '@/lib/clipboard-kind';
import { cn } from '@/lib/utils';
import {
  clipboardClearDay,
  clipboardCopy,
  clipboardCopyText,
  clipboardDelete,
  clipboardList,
  clipboardStar,
  memoSave,
} from '@/services/cmds';

/** 后端每次记录都会发这个事件，页面靠它刷新，不轮询 */
const CHANGED_EVENT = 'nvmd-clipboard-changed';

/** 类型标签配色：淡底 + 对应文字色，跟随明暗主题 */
const KIND_STYLE: Record<Exclude<ClipKind, 'text'>, string> = {
  json: 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/12 dark:text-emerald-300',
  url: 'bg-sky-500/12 text-sky-700 dark:bg-sky-400/12 dark:text-sky-300',
  code: 'bg-violet-500/12 text-violet-700 dark:bg-violet-400/12 dark:text-violet-300',
};

/** 类型标签文案 key：i18n key 首字母大写，不能直接拼 ClipKind 小写值 */
const KIND_LABEL: Record<Exclude<ClipKind, 'text'>, string> = {
  json: 'Clipboard-Kind-Json',
  url: 'Clipboard-Kind-Url',
  code: 'Clipboard-Kind-Code',
};

/** 本地自然日 key，和 Rust 侧 `day_key` 对齐（额度按这个算） */
function dayKey(ms: number) {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 条目上的时间：年月日时分秒 */
function stamp(ms: number) {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** 日历格子：补上前后两个月的空位，保证整周对齐 */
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

/** 备忘录名字里不能有 Windows 非法字符，冒号换成点 */
function memoName(ms: number) {
  return `剪贴板 ${stamp(ms).replace(/:/g, '.')}`;
}

export const Component: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [items, setItems] = useState<Nvmd.ClipItem[]>([]);
  const [day, setDay] = useState(() => dayKey(Date.now()));
  const [loading, setLoading] = useState(true);
  const [pendingClear, setPendingClear] = useState<string | null>(null);
  /** 「今天/昨天」的基准时间：渲染里不调 Date.now()，刷新时再对一次表 */
  const [anchor, setAnchor] = useState(() => Date.now());
  /** 日历弹层：选择任意一天，默认停在当前选中的月份 */
  const [calOpen, setCalOpen] = useState(false);
  const [view, setView] = useState(() => {
    const d = new Date(anchor);
    return { year: d.getFullYear(), month: d.getMonth() };
  });

  const refresh = useCallback(async () => {
    try {
      setItems(await clipboardList());
    } catch (error) {
      toast.error(t('Clipboard-Load-Failed', { error: String(error) }));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    let alive = true;
    clipboardList()
      .then((list) => {
        if (alive) setItems(list);
      })
      .catch((error) => {
        if (alive)
          toast.error(t('Clipboard-Load-Failed', { error: String(error) }));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    // 后台线程每记一条就发事件；这里只负责刷新，跨天也能跟着换「今天」
    const off = listen(CHANGED_EVENT, () => {
      setAnchor(Date.now());
      void refresh();
    });
    return () => {
      alive = false;
      void off.then((unlisten) => unlisten());
    };
  }, [refresh, t]);

  /** 每个自然日有多少条（星标也占额度），日历上的小圆点用它 */
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      const key = dayKey(item.at);
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [items]);

  /** 日历表头跟随界面语言。i18n 存的是 zh_CN 这种下划线写法，
   *  Intl 只认 zh-CN，直接传会抛 Invalid language tag */
  const intlLocale = i18n.language.replace('_', '-');

  const weekdays = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(intlLocale, { weekday: 'narrow' });
    // 2024-01-01 是周一，正好对上 monthCells 的列序
    return Array.from({ length: 7 }, (_, i) =>
      fmt.format(new Date(2024, 0, 1 + i)),
    );
  }, [intlLocale]);

  const cells = useMemo(
    () => monthCells(view.year, view.month),
    [view.year, view.month],
  );

  const today = dayKey(anchor);
  const yesterday = dayKey(anchor - 86_400_000);

  const dayLabel = useCallback(
    (key: string) => {
      if (key === today) return t('Clipboard-Today');
      if (key === yesterday) return t('Clipboard-Yesterday');
      return key.replace(/-/g, '/');
    },
    [t, today, yesterday],
  );

  const visible = useMemo(
    () => items.filter((item) => dayKey(item.at) === day),
    [day, items],
  );

  /** 当天条目的类型标签：JSON / URL / 代码，其余按纯文本不显示 */
  const kinds = useMemo(
    () => new Map(visible.map((item) => [item.id, detectClipKind(item.text)])),
    [visible],
  );

  const copyBack = useCallback(
    async (item: Nvmd.ClipItem) => {
      try {
        await clipboardCopy(item.id);
        toast.success(t('Clipboard-Copied'));
      } catch (error) {
        toast.error(t('Clipboard-Action-Failed', { error: String(error) }));
      }
    },
    [t],
  );

  /** JSON 条目：格式化后写入剪贴板，不污染历史记录 */
  const copyFormatted = useCallback(
    async (item: Nvmd.ClipItem) => {
      const formatted = formatClipJson(item.text);
      if (!formatted) return;
      try {
        await clipboardCopyText(formatted);
        toast.success(t('Clipboard-Formatted-Copied'));
      } catch (error) {
        toast.error(t('Clipboard-Action-Failed', { error: String(error) }));
      }
    },
    [t],
  );

  const toggleStar = useCallback(
    async (item: Nvmd.ClipItem) => {
      const next = !item.starred;
      // 先动本地状态，点星标不该有等待感；失败再回滚
      setItems((prev) =>
        prev.map((it) => (it.id === item.id ? { ...it, starred: next } : it)),
      );
      try {
        await clipboardStar(item.id, next);
      } catch (error) {
        setItems((prev) =>
          prev.map((it) =>
            it.id === item.id ? { ...it, starred: item.starred } : it,
          ),
        );
        toast.error(t('Clipboard-Action-Failed', { error: String(error) }));
      }
    },
    [t],
  );

  const remove = useCallback(
    async (item: Nvmd.ClipItem) => {
      setItems((prev) => prev.filter((it) => it.id !== item.id));
      try {
        await clipboardDelete(item.id);
      } catch (error) {
        await refresh();
        toast.error(t('Clipboard-Action-Failed', { error: String(error) }));
      }
    },
    [refresh, t],
  );

  const toMemo = useCallback(
    async (item: Nvmd.ClipItem) => {
      const name = memoName(item.at);
      try {
        await memoSave(name, item.text);
        toast.success(t('Clipboard-Memo-Created', { name }));
      } catch (error) {
        toast.error(t('Clipboard-Action-Failed', { error: String(error) }));
      }
    },
    [t],
  );

  const clearDay = useCallback(async () => {
    const target = pendingClear;
    if (!target) return;
    try {
      await clipboardClearDay(target);
      await refresh();
      toast.success(t('Clipboard-Cleared'));
    } catch (error) {
      toast.error(t('Clipboard-Action-Failed', { error: String(error) }));
    } finally {
      setPendingClear(null);
    }
  }, [pendingClear, refresh, t]);

  return (
    <div className='flex h-full min-h-0 gap-3 overflow-hidden'>
      {/* 右栏：当天记录，新 → 旧 */}
      <section className='nvmd-panel-card relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden'>
        <div className='flex h-10 shrink-0 items-center gap-2 px-3'>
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
            <PopoverTrigger className='flex h-7 min-w-0 items-center gap-1 rounded px-1.5 text-xs font-medium transition-colors hover:bg-muted/60'>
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
                    {counts.has(cell.key) && cell.key !== day && (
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
                  {t('Clipboard-Today')}
                </Button>
              </div>
            </PopoverContent>
          </Popover>
          <span className='shrink-0 text-[10px] text-muted-foreground/70'>
            {visible.length}
          </span>
          <Button
            size='sm'
            variant='ghost'
            className='ml-auto h-7 px-2 text-xs'
            disabled={!visible.length}
            onClick={() => setPendingClear(day)}
          >
            {t('Clipboard-Clear-Day')}
          </Button>
        </div>

        <div className='min-h-0 flex-1 space-y-1.5 overflow-y-auto px-2 pb-3'>
          {visible.map((item) => {
            const kind = kinds.get(item.id) ?? 'text';
            return (
              <div key={item.id} className='nvmd-node-card group px-2.5 py-2'>
                <div className='flex items-center gap-1'>
                  <span className='text-[10px] tabular-nums text-muted-foreground/70'>
                    {stamp(item.at)}
                  </span>
                  {kind !== 'text' && (
                    <span
                      className={cn(
                        'rounded px-1 py-px text-[10px] leading-4 font-medium',
                        KIND_STYLE[kind],
                      )}
                    >
                      {t(KIND_LABEL[kind])}
                    </span>
                  )}
                  <span className='ml-auto flex shrink-0 items-center gap-0.5'>
                    <Button
                      size='icon'
                      variant='ghost'
                      className='size-6'
                      title={
                        item.starred
                          ? t('Clipboard-Unstar')
                          : t('Clipboard-Star')
                      }
                      onClick={() => void toggleStar(item)}
                    >
                      <Star
                        className={cn(
                          'size-3.5',
                          item.starred
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-muted-foreground',
                        )}
                        aria-hidden='true'
                      />
                    </Button>
                    <Button
                      size='icon'
                      variant='ghost'
                      className='size-6'
                      title={t('Clipboard-ToMemo')}
                      onClick={() => void toMemo(item)}
                    >
                      <NotebookPen
                        className='size-3.5 text-muted-foreground'
                        aria-hidden='true'
                      />
                    </Button>
                    {kind === 'json' && (
                      <Button
                        size='icon'
                        variant='ghost'
                        className='size-6'
                        title={t('Clipboard-Format-Copy')}
                        onClick={() => void copyFormatted(item)}
                      >
                        <Braces
                          className='size-3.5 text-muted-foreground'
                          aria-hidden='true'
                        />
                      </Button>
                    )}
                    <Button
                      size='icon'
                      variant='ghost'
                      className='size-6'
                      title={t('Clipboard-Copy')}
                      onClick={() => void copyBack(item)}
                    >
                      <Copy
                        className='size-3.5 text-muted-foreground'
                        aria-hidden='true'
                      />
                    </Button>
                    <Button
                      size='icon'
                      variant='ghost'
                      className='size-6'
                      title={t('Clipboard-Delete')}
                      onClick={() => void remove(item)}
                    >
                      <Trash2
                        className='size-3.5 text-muted-foreground'
                        aria-hidden='true'
                      />
                    </Button>
                  </span>
                </div>
                <button
                  type='button'
                  onClick={() => void copyBack(item)}
                  className='mt-1 line-clamp-15 w-full text-left text-xs leading-5 break-words whitespace-pre-wrap overflow-auto'
                >
                  {item.text}
                </button>
              </div>
            );
          })}

          {!loading && visible.length === 0 && (
            <p className='px-3 py-12 text-center text-xs leading-6 text-muted-foreground'>
              {t('Clipboard-Day-Empty')}
              <br />
              <span className='text-[11px] text-muted-foreground/70'>
                {t('Clipboard-Hint')}
              </span>
            </p>
          )}
        </div>
      </section>

      <AlertDialog
        open={pendingClear !== null}
        onOpenChange={(open) => {
          if (!open) setPendingClear(null);
        }}
      >
        <AlertDialogContent
          size='sm'
          onBackdropClick={() => setPendingClear(null)}
        >
          <AlertDialogTitle>{t('Clipboard-Clear-Title')}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('Clipboard-Clear-Desc', {
              day: pendingClear ? dayLabel(pendingClear) : '',
            })}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('Cancel')}</AlertDialogCancel>
            <Button variant='destructive' onClick={() => void clearDay()}>
              {t('Clipboard-Clear-Day')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

Component.displayName = 'Clipboard';
