import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';

import { cn } from '@/lib/utils';

/**
 * 「设置」的二级菜单。
 * 设置/主题/提示/配置原来是四个并列的一级导航，现在收进「设置」一项里，
 * 用这排标签切换；路由保持独立，所以深链和面包屑（pathname）都还有意义。
 * 和 NodeTabs 同一套分段样式：标签放在页头下面、滚动区外面，切标签时外层的
 * 整页入场动画不会重演（`activeNav` 都是 'setting'）。
 */
const SETTING_TABS = [
  { path: '/setting', key: 'Setting' },
  { path: '/translation', key: 'Translation' },
  { path: '/theme', key: 'Theme' },
  { path: '/tip', key: 'Tip' },
  { path: '/configuration', key: 'Configuration' },
  { path: '/mcp', key: 'MCP' },
  { path: '/launcher', key: 'Launcher-Config' },
  { path: '/menu', key: 'Nav-Config' },
] as const;

export function SettingTabs() {
  const { t } = useTranslation();
  const { pathname } = useLocation();

  return (
    // 不换行：窗口窄时横向滚动，避免标签折成两行把页头下面的高度顶开
    <div className='nvmd-seg-scroll min-w-0 shrink-0'>
      <div role='tablist' aria-label={t('Setting')} className='nvmd-seg-tabs'>
        {SETTING_TABS.map(({ path, key }) => {
          const selected = pathname === path;
          return (
            <Link
              key={key}
              to={path}
              role='tab'
              aria-selected={selected}
              aria-current={selected ? 'page' : undefined}
              aria-label={t(key)}
              className={cn('nvmd-seg-tab', selected && 'on')}
            >
              {t(key)}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
