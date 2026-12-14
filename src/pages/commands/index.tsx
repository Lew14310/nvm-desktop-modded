import { BookMarked, Copy, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { PageHeader } from '@/components/page-header';
import { Input } from '@/components/ui';
import { cn } from '@/lib/utils';
import {
  COMMAND_SECTIONS,
  matchCommand,
  type CommandGroup,
  type CommandSection,
} from './data';

type TabId = 'all' | CommandSection['id'];

/** 单个分组：卡头 + 一行一条命令 */
function GroupCard({
  title,
  groups,
  onCopy,
}: {
  title?: string;
  groups: CommandGroup[];
  onCopy: (cmd: string) => void;
}) {
  return (
    <div className='flex flex-col gap-2'>
      {title && (
        <h3 className='flex items-center gap-2 text-xs font-semibold text-foreground'>
          {title}
          <span className='font-mono text-[10px] font-normal text-muted-foreground'>
            {groups.reduce((sum, g) => sum + g.items.length, 0)}
          </span>
        </h3>
      )}
      <div className='grid items-start gap-2 lg:grid-cols-2'>
        {groups.map((group) => {
          // 组级已标平台就只在组头显示；混排组才逐条标，省得整组重复
          const inlinePlatform =
            !group.platform && group.items.some((item) => item.platform);
          return (
            <section
              key={group.title}
              className='rounded-xl border border-border/50 bg-card/40 p-2 shadow-xs'
            >
              <p className='flex items-center gap-1.5 px-1.5 pt-0.5 pb-1.5 text-[11px] font-medium text-muted-foreground'>
                <span className='truncate'>{group.title}</span>
                {group.platform && (
                  <span className='shrink-0 rounded-sm bg-muted px-1 py-px font-mono text-[9px] uppercase'>
                    {group.platform === 'win' ? 'Windows' : 'macOS'}
                  </span>
                )}
              </p>
              <div className='flex flex-col'>
                {group.items.map((item) => (
                  <button
                    key={item.cmd}
                    type='button'
                    title={`${item.cmd}\n${item.desc}`}
                    onClick={() => onCopy(item.cmd)}
                    className='group flex items-center gap-2 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-muted/70'
                  >
                    {inlinePlatform && (
                      <span
                        className='w-5 shrink-0 font-mono text-[9px] uppercase text-muted-foreground/70'
                        aria-hidden='true'
                      >
                        {item.platform === 'win' ? 'win' : 'mac'}
                      </span>
                    )}
                    <code className='min-w-0 flex-1 truncate font-mono text-[11.5px] leading-5 text-foreground'>
                      {item.cmd}
                    </code>
                    <span className='max-w-[42%] shrink-0 truncate text-right text-[11px] text-muted-foreground'>
                      {item.desc}
                    </span>
                    <Copy
                      className='size-3 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100'
                      aria-hidden='true'
                    />
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/**
 * 命令大全：一条命令一行，点整行复制。
 *
 * 搜索跨全部工具命中，tab 上带命中数，所以在 npm 里搜 `publish` 也能看见
 * Git 有几条；「全部」视图按工具分区，找东西不用来回切。
 */
function CommandsPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<TabId>('all');
  const [query, setQuery] = useState('');
  const q = query.trim();

  /** 每个工具在当前搜索词下的命中数 */
  const counted = useMemo(
    () =>
      COMMAND_SECTIONS.map((section) => ({
        section,
        groups: section.groups
          .map((group) => ({
            ...group,
            items: group.items.filter((item) =>
              matchCommand(item, section, q, group),
            ),
          }))
          .filter((group) => group.items.length > 0),
        count: section.groups.reduce(
          (sum, group) =>
            sum +
            group.items.filter((i) => matchCommand(i, section, q, group))
              .length,
          0,
        ),
      })),
    [q],
  );

  const total = counted.reduce((sum, entry) => sum + entry.count, 0);
  const visible =
    tab === 'all' ? counted : counted.filter((c) => c.section.id === tab);

  const copy = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      toast.success(t('Commands-Copied'));
    } catch {
      toast.error(t('Commands-Copy-Failed'));
    }
  };

  const tabs: { id: TabId; label: string; hint: string; count: number }[] = [
    { id: 'all', label: t('Commands-All'), hint: '', count: total },
    ...counted.map(({ section, count }) => ({
      id: section.id as TabId,
      label: section.label,
      hint: section.hint,
      count,
    })),
  ];

  return (
    <div className='flex h-full min-h-0 flex-col gap-2.5'>
      <PageHeader
        icon={BookMarked}
        title={t('commands')}
        description={t('Commands-Desc')}
        actions={
          <div className='relative w-52 shrink-0'>
            <Search
              className='pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground'
              aria-hidden='true'
            />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('Commands-Search')}
              aria-label={t('Commands-Search')}
              className='h-6 pl-7 text-xs'
            />
          </div>
        }
      />

      <div
        role='tablist'
        aria-label={t('commands')}
        className='scrollbar-hidden flex shrink-0 items-center gap-1 overflow-x-auto'
      >
        {tabs.map(({ id, label, hint, count }) => {
          const selected = tab === id;
          // 搜索时隐藏零命中的工具，省得在空标签间来回点
          if (q && count === 0) return null;
          return (
            <button
              key={id}
              type='button'
              role='tab'
              aria-selected={selected}
              title={hint || undefined}
              onClick={() => setTab(id)}
              className={cn(
                'flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors',
                selected
                  ? 'bg-muted text-foreground shadow-sm ring-1 ring-border/60 ring-inset'
                  : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
              )}
            >
              {label}
              {q && (
                <span className='rounded-sm bg-background/70 px-1 font-mono text-[10px] text-muted-foreground'>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className='min-h-0 flex-1 overflow-y-auto pr-1'>
        {total === 0 ? (
          <div className='mx-auto mt-6 flex max-w-sm flex-col items-center gap-1.5 rounded-xl border border-dashed border-border/70 bg-card/40 px-6 py-8 text-center'>
            <p className='text-sm font-medium text-foreground'>
              {t('Commands-Empty')}
            </p>
            <p className='text-xs text-muted-foreground'>
              {t('Commands-Empty-Hint')}
            </p>
          </div>
        ) : tab === 'all' ? (
          <div className='flex flex-col gap-4 pb-2'>
            {visible
              .filter((entry) => entry.groups.length > 0)
              .map((entry) => (
                <GroupCard
                  key={entry.section.id}
                  title={entry.section.label}
                  groups={entry.groups}
                  onCopy={copy}
                />
              ))}
          </div>
        ) : (
          <div className='pb-2'>
            <GroupCard groups={visible[0]?.groups ?? []} onCopy={copy} />
          </div>
        )}
      </div>
    </div>
  );
}

export const Component = CommandsPage;
export default CommandsPage;
