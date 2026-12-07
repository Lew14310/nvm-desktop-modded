import {
  AlertTriangle,
  LoaderCircle,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui';
import { cn, getSystem } from '@/lib/utils';
import { fehelperInfo } from '@/services/cmds';

import {
  FEHELPER_CATALOG,
  FEHELPER_CATEGORIES,
  type FeHelperCategory,
  type FeHelperMeta,
} from './catalog';

// 扩展页面走 Rust 侧注册的 fhx 协议（直接读 Chrome profile 里的扩展目录），
// 与宿主应用、dev server 完全隔离。
const IFRAME_BASE = ['macos', 'linux'].includes(getSystem())
  ? 'fhx://localhost'
  : 'http://fhx.localhost';

/** 工具栏折叠状态，重开应用后保持 */
const COLLAPSE_KEY = 'nvmd.fehelper.collapsed';

export const Component: React.FC = () => {
  const { t } = useTranslation();
  const [info, setInfo] = useState<Nvmd.FeHelperInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem(COLLAPSE_KEY) === '1',
  );
  /** bump to re-scan the extension folder */
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0');
  }, [collapsed]);

  useEffect(() => {
    let cancelled = false;
    fehelperInfo()
      .then((next) => {
        if (cancelled) return;
        setInfo(next);
        setError(null);
        setActive((current) => {
          if (current && next.tools.some((tool) => tool.key === current)) {
            return current;
          }
          const first = FEHELPER_CATALOG.find((meta) =>
            next.tools.some((tool) => tool.key === meta.key),
          );
          return first?.key ?? next.tools[0]?.key ?? null;
        });
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setInfo(null);
        setError(String(reason));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const reload = useCallback(() => {
    setLoading(true);
    setReloadKey((key) => key + 1);
  }, []);

  /** 目录里能真正打开的工具（color-picker 这类内容脚本工具没有独立页面） */
  const groups = useMemo(() => {
    if (!info) return [];
    const available = new Set(info.tools.map((tool) => tool.key));
    const known = new Set(FEHELPER_CATALOG.map((meta) => meta.key));
    const extras: FeHelperMeta[] = info.tools
      .filter((tool) => !known.has(tool.key))
      .map((tool) => ({
        key: tool.key,
        name: tool.title,
        tip: '',
        badge: tool.key.slice(0, 2).toUpperCase(),
        category: 'other' as FeHelperCategory,
      }));
    const all = [...FEHELPER_CATALOG, ...extras].filter((meta) =>
      available.has(meta.key),
    );
    const keyword = query.trim().toLowerCase();
    const matched = keyword
      ? all.filter(
          (meta) =>
            meta.name.toLowerCase().includes(keyword) ||
            meta.tip.toLowerCase().includes(keyword) ||
            meta.key.includes(keyword),
        )
      : all;

    return FEHELPER_CATEGORIES.map((category) => ({
      ...category,
      tools: matched.filter((meta) => meta.category === category.key),
    })).filter((category) => category.tools.length > 0);
  }, [info, query]);

  const total = groups.reduce((sum, group) => sum + group.tools.length, 0);
  const activeMeta = useMemo(
    () => FEHELPER_CATALOG.find((meta) => meta.key === active),
    [active],
  );

  return (
    <div className='flex h-full min-h-0 gap-2'>
      {collapsed ? (
        <aside className='flex w-9 min-h-0 shrink-0 flex-col items-center gap-1 rounded-lg border border-border/60 bg-background/40 py-1'>
          <Button
            size='icon'
            variant='ghost'
            className='size-7'
            title={t('FeHelper-Expand')}
            onClick={() => setCollapsed(false)}
          >
            <PanelLeftOpen className='size-3.5' aria-hidden='true' />
          </Button>
          <Button
            size='icon'
            variant='ghost'
            className='size-7'
            title={t('FeHelper-Rescan')}
            onClick={reload}
          >
            <RefreshCw className='size-3.5' aria-hidden='true' />
          </Button>
          <span className='mt-1 text-[10px] leading-none text-muted-foreground/70 [writing-mode:vertical-rl]'>
            {loading
              ? t('FeHelper-Detecting')
              : t('FeHelper-Count', { count: total })}
          </span>
        </aside>
      ) : (
        <aside className='flex w-52 min-h-0 shrink-0 flex-col rounded-lg border border-border/60 bg-background/40'>
          <div className='flex h-8 items-center gap-1 border-b border-border/50 px-2'>
            <span className='text-xs font-medium text-muted-foreground'>
              FeHelper
            </span>
            <span className='text-[10px] text-muted-foreground/70'>
              {loading
                ? t('FeHelper-Detecting')
                : t('FeHelper-Count', { count: total })}
            </span>
            <Button
              size='icon'
              variant='ghost'
              className='ml-auto size-7'
              title={t('FeHelper-Rescan')}
              onClick={reload}
            >
              <RefreshCw className='size-3.5' aria-hidden='true' />
            </Button>
            <Button
              size='icon'
              variant='ghost'
              className='size-7'
              title={t('FeHelper-Collapse')}
              onClick={() => setCollapsed(true)}
            >
              <PanelLeftClose className='size-3.5' aria-hidden='true' />
            </Button>
          </div>

          <div className='border-b border-border/50 p-1.5'>
            <div className='flex items-center gap-1 rounded-md border border-border/60 bg-background/60 px-1.5'>
              <Search
                className='size-3 shrink-0 text-muted-foreground'
                aria-hidden='true'
              />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('FeHelper-Search')}
                aria-label={t('FeHelper-Search-Label')}
                className='h-6 min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground/70'
              />
            </div>
          </div>

          <nav className='min-h-0 flex-1 overflow-y-auto p-1'>
            {loading && (
              <div className='flex items-center justify-center gap-2 p-4 text-xs text-muted-foreground'>
                <LoaderCircle
                  className='size-3.5 animate-spin'
                  aria-hidden='true'
                />
                {t('FeHelper-Loading')}
              </div>
            )}

            {!loading && error && (
              <div className='flex flex-col gap-2 p-2 text-[11px] leading-5 text-muted-foreground'>
                <span className='flex items-center gap-1 text-amber-600 dark:text-amber-400'>
                  <AlertTriangle className='size-3.5' aria-hidden='true' />
                  {t('FeHelper-Missing')}
                </span>
                <p>{t('FeHelper-Missing-Hint')}</p>
                <p className='break-all text-[10px] opacity-70'>{error}</p>
              </div>
            )}

            {!loading &&
              !error &&
              groups.map((group) => (
                <div key={group.key} className='mb-1'>
                  <div className='px-2 pt-1 pb-0.5 text-[10px] font-medium tracking-wide text-muted-foreground/70'>
                    {t(`FeHelper-Cat-${group.key}`, {
                      defaultValue: group.label,
                    })}
                  </div>
                  {group.tools.map((meta) => (
                    <button
                      key={meta.key}
                      type='button'
                      title={meta.tip || meta.name}
                      onClick={() => setActive(meta.key)}
                      className={cn(
                        'flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left transition-colors',
                        'hover:bg-muted/60',
                        active === meta.key && 'bg-muted text-foreground',
                      )}
                    >
                      <span
                        className={cn(
                          'grid size-5 shrink-0 place-items-center rounded text-[9px] font-semibold',
                          active === meta.key
                            ? 'bg-primary/15 text-primary'
                            : 'bg-muted/70 text-muted-foreground',
                        )}
                        aria-hidden='true'
                      >
                        {meta.badge.slice(0, 3)}
                      </span>
                      <span className='min-w-0 flex-1 truncate text-xs'>
                        {meta.name}
                      </span>
                    </button>
                  ))}
                </div>
              ))}

            {!loading && !error && groups.length === 0 && (
              <div className='p-4 text-center text-xs text-muted-foreground'>
                {t('FeHelper-No-Match')}
              </div>
            )}
          </nav>
        </aside>
      )}

      <section className='flex min-h-0 min-w-0 flex-1 flex-col rounded-lg border border-border/60 bg-background/40'>
        <div className='flex h-8 shrink-0 items-center gap-2 border-b border-border/50 px-2'>
          <span className='truncate text-xs font-medium'>
            {activeMeta?.name ?? t('FeHelper-Toolbox')}
          </span>
          {activeMeta?.tip && (
            <span className='truncate text-[10px] text-muted-foreground'>
              {activeMeta.tip}
            </span>
          )}
          {info && (
            <span className='ml-auto shrink-0 text-[10px] text-muted-foreground/70'>
              v{info.version}
            </span>
          )}
        </div>
        <div className='relative min-h-0 flex-1 overflow-hidden rounded-b-lg'>
          {active ? (
            <iframe
              key={active}
              src={`${IFRAME_BASE}/${active}/index.html`}
              title={activeMeta?.name ?? active}
              className='absolute inset-0 size-full border-0 bg-white'
            />
          ) : (
            <div className='grid h-full place-items-center p-6 text-center text-xs leading-6 text-muted-foreground'>
              {t('FeHelper-Pick')}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

Component.displayName = 'FeHelper';
