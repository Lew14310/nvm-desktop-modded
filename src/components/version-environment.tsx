import { cn } from '@/lib/utils';
import { Terminal } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

export function VersionEnvironment({
  current,
  installedCount,
  releaseCount,
  compact = false,
  dense = false,
  showStats = true,
  action,
}: {
  compact?: boolean;
  dense?: boolean;
  showStats?: boolean;
  current: string;
  installedCount: number;
  releaseCount?: number;
  /** 右侧操作槽位，渲染在统计块之后 */
  action?: ReactNode;
}) {
  const { t } = useTranslation();
  if (dense) return null;

  const stats = [
    { key: 'installed', value: installedCount, label: t('Installed') },
    ...(releaseCount === undefined
      ? []
      : [{ key: 'releases', value: releaseCount, label: t('Versions') }]),
  ];

  return (
    <section
      className={cn(
        'mt-2 flex shrink-0 flex-wrap items-center rounded-xl bg-surface-40 bg-linear-to-br from-primary/10 via-primary/3 to-transparent dark:from-primary/15 dark:via-primary/5',
        compact ? 'min-h-12 gap-2 px-3 py-2' : 'gap-3 p-4 lg:gap-4.5',
      )}
      aria-label={t('Current-Environment')}
    >
      <div
        className={cn(
          'grid shrink-0 place-items-center rounded-xl bg-background text-foreground shadow-xs',
          compact ? 'size-8' : 'size-11.5',
        )}
      >
        <Terminal
          className={compact ? 'size-4' : 'size-5.5'}
          strokeWidth={1.5}
        />
      </div>
      <div
        className={cn(
          'flex-1',
          compact ? 'flex min-w-0 items-center gap-2' : 'min-w-30',
        )}
      >
        <span
          className={cn(
            'text-xs whitespace-nowrap text-muted-foreground',
            !compact && 'mb-1.5 block',
          )}
        >
          {t('Current-Environment')}
        </span>
        <div className={cn('flex items-center', compact ? 'gap-2' : 'gap-3')}>
          <strong
            className={cn(
              'font-mono tracking-tight',
              compact
                ? 'text-base font-semibold'
                : 'text-2xl font-medium sm:text-3xl',
            )}
          >
            {current ? `v${current}` : '—'}
          </strong>
          {current && (
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-md bg-primary/8 text-[0.6875rem] whitespace-nowrap text-primary',
                compact ? 'h-5 px-1.5' : 'gap-1.5 px-2 py-0.5 text-xs',
              )}
            >
              <span className='size-1 rounded-full bg-current' />
              {t('Current')}
            </span>
          )}
        </div>
      </div>
      {showStats &&
        stats.map(({ key, value, label }) => (
          <div
            key={key}
            className={cn(
              'flex shrink-0 rounded-lg bg-card/80',
              compact
                ? 'h-8 items-center gap-1.5 px-2.5'
                : 'min-w-14 flex-col gap-1 px-4 py-2 lg:min-w-22 lg:px-6',
            )}
          >
            <strong
              className={cn(
                'font-medium tabular-nums',
                compact ? 'text-sm font-semibold' : 'text-2xl',
              )}
            >
              {value}
            </strong>
            <span className='text-xs text-muted-foreground'>{label}</span>
          </div>
        ))}
      {action}
    </section>
  );
}
