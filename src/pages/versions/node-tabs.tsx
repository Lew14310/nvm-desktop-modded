import { Folder, FolderTree, HardDrive, Layers } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';

import { GlobalEnvironment } from '@/components/global-environment';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';

const NODE_TABS = [
  //所有版本
  { path: '/versions', icon: Layers, key: 'Versions', label: 'Versions' },
  //已经安装
  { path: '/installed', icon: HardDrive, key: 'Installed', label: 'Installed' },
  //项目
  { path: '/projects', icon: Folder, key: 'Projects', label: 'Projects' },
  //分组
  { path: '/groups', icon: FolderTree, key: 'Groups', label: 'Groups' },
] as const;

/**
 * Node 运行时的分页（版本/已安装/项目/分组）。
 * 放在各页自己的标题行下面，保证和 JDK 页一样的「标题在上、分页在下」结构。
 */
export function NodeTabs() {
  const { t } = useTranslation();
  const { pathname } = useLocation();

  return (
    <div className='flex shrink-0 flex-wrap items-center gap-2 pt-2.5'>
      <div
        role='tablist'
        aria-label={t('Versions')}
        className='flex min-w-0 items-center gap-1'
      >
        {NODE_TABS.map(({ key, label, icon: Icon, path }) => {
          const selected = pathname === path;
          return (
            <Link
              key={key}
              to={path}
              aria-label={t(label)}
              aria-current={selected ? 'page' : undefined}
            >
              <Button
                role='tab'
                aria-selected={selected}
                data-state={selected ? 'active' : 'inactive'}
                variant='ghost'
                size='sm'
                className={cn(
                  'h-7 min-w-11 gap-1.5 px-2 text-xs font-medium tracking-wide transition-colors motion-reduce:transition-none',
                  selected
                    ? 'bg-muted text-foreground shadow-sm ring-1 ring-border/60 ring-inset hover:bg-muted'
                    : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                )}
              >
                <Icon className='size-4' strokeWidth={1.7} aria-hidden='true' />
                {t(label)}
              </Button>
            </Link>
          );
        })}
      </div>
      <div className='ml-auto shrink-0'>
        <GlobalEnvironment />
      </div>
    </div>
  );
}
