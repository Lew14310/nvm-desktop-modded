import {
  Bot,
  Info,
  ListOrdered,
  Palette,
  Settings2,
  Share2Icon,
  Star,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';

import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';

/**
 * 「设置」的二级菜单。
 * 设置/主题/提示/配置原来是四个并列的一级导航，现在收进「设置」一项里，
 * 用这排标签切换；路由保持独立，所以深链和面包屑（pathname）都还有意义。
 * 和 NodeTabs 同一套做法：标签放在页头下面、滚动区外面，切标签时外层的
 * 整页入场动画不会重演（`activeNav` 都是 'setting'）。
 */
const SETTING_TABS = [
  { path: '/setting', icon: Settings2, key: 'Setting' },
  { path: '/theme', icon: Palette, key: 'Theme' },
  { path: '/tip', icon: Info, key: 'Tip' },
  { path: '/configuration', icon: Share2Icon, key: 'Configuration' },
  { path: '/mcp', icon: Bot, key: 'MCP' },
  { path: '/launcher', icon: Star, key: 'Launcher-Config' },
  { path: '/menu', icon: ListOrdered, key: 'Nav-Config' },
] as const;

export function SettingTabs() {
  const { t } = useTranslation();
  const { pathname } = useLocation();

  return (
    // 不换行：窗口窄时横向滚动，避免 7 个标签折成两行把页头下面的高度顶开
    <div className='scrollbar-hidden flex h-7 shrink-0 items-center gap-2 overflow-x-auto'>
      <div
        role='tablist'
        aria-label={t('Setting')}
        className='flex min-w-0 items-center gap-1'
      >
        {SETTING_TABS.map(({ path, icon: Icon, key }) => {
          const selected = pathname === path;
          return (
            <Link
              key={key}
              to={path}
              aria-label={t(key)}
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
                {t(key)}
              </Button>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
