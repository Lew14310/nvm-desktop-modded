import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';

import { cn } from '@/lib/utils';

/**
 * 「设置」的二级菜单 + 页头（面包屑 / 标题 / 一句说明）。
 * 设置/主题/提示/配置原来是四个并列的一级导航，现在收进「设置」一项里，
 * 用这下划线标签切换；路由保持独立，所以深链和面包屑（pathname）都还有意义。
 * `actions` 给页面右上的额外操作（例如主题页的重置）。
 */
const SETTING_TABS = [
  { path: '/setting', key: 'Setting', desc: 'Page-Desc-Setting' },
  { path: '/translation', key: 'Translation', desc: 'Page-Desc-Translation' },
  { path: '/theme', key: 'Theme', desc: 'Page-Desc-Theme' },
  { path: '/tip', key: 'Tip', desc: 'Guide-Description' },
  {
    path: '/configuration',
    key: 'Configuration',
    desc: 'Page-Desc-Configuration',
  },
  { path: '/mcp', key: 'MCP', desc: 'MCP-Desc-Short' },
  { path: '/launcher', key: 'Launcher-Config', desc: 'Launcher-Desc-Short' },
  { path: '/menu', key: 'Nav-Config', desc: 'Nav-Desc' },
] as const;

export function SettingTabs({ actions }: { actions?: ReactNode } = {}) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const current =
    SETTING_TABS.find((tab) => tab.path === pathname) ?? SETTING_TABS[0];

  return (
    <>
      <header className='nvmd-page-head'>
        <div className='min-w-0'>
          <div className='nvmd-crumb'>
            <span>nvm-desktop</span>
            <i>/</i>
            <span>{t(current.key)}</span>
          </div>
          <h1>{t(current.key)}</h1>
          <p>{t(current.desc)}</p>
        </div>
        {actions ? <div className='nvmd-page-head-acts'>{actions}</div> : null}
      </header>
      <nav role='tablist' aria-label={t('Setting')} className='nvmd-tabs2'>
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
              className={cn('nvmd-tab2', selected && 'on')}
            >
              {t(key)}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
