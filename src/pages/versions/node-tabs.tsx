import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';

import { GlobalEnvironment } from '@/components/global-environment';
import { cn } from '@/lib/utils';
import {
  groupList,
  installedList,
  projectList,
  versionList,
} from '@/services/cmds';

const NODE_TABS = [
  //所有版本
  { path: '/versions', key: 'versions', label: 'Versions' },
  //已经安装
  { path: '/installed', key: 'installed', label: 'Installed' },
  //项目
  { path: '/projects', key: 'projects', label: 'Projects' },
  //分组
  { path: '/groups', key: 'groups', label: 'Groups' },
] as const;

export type NodeTabKey = (typeof NODE_TABS)[number]['key'];

type NodeTabCounts = Partial<Record<NodeTabKey, number>>;

/**
 * 模块级缓存：各 Node 子页各自挂一份 NodeTabs，切页重挂时先用上次的计数
 * 直接渲染，避免角标「消失 → 重新出现」闪一下；后台再刷新最新值。
 */
let cachedCounts: NodeTabCounts = {};
let inflight: Promise<NodeTabCounts> | null = null;

function loadCounts() {
  if (inflight) return inflight;
  const count = (value: unknown) =>
    Array.isArray(value) ? value.length : undefined;
  inflight = Promise.allSettled([
    versionList(),
    installedList(),
    projectList(),
    groupList(),
  ])
    .then(([versions, installed, projects, groups]) => {
      const next: NodeTabCounts = { ...cachedCounts };
      const take = (key: NodeTabKey, result: PromiseSettledResult<unknown>) => {
        if (result.status !== 'fulfilled') return; // 单项失败保留旧值
        const value = count(result.value);
        if (value !== undefined) next[key] = value;
      };
      take('versions', versions);
      take('installed', installed);
      take('projects', projects);
      take('groups', groups);
      cachedCounts = next;
      return cachedCounts;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

const sameCounts = (a: NodeTabCounts, b: NodeTabCounts) =>
  (Object.keys(b) as NodeTabKey[]).every((key) => a[key] === b[key]);

type NodeTabsProps = {
  /** 当前页实时维护的数量；其余分页由组件自己拉取，切页也不会丢角标 */
  counts?: NodeTabCounts;
  /** 右侧操作；默认只放全局运行环境版本 */
  actions?: ReactNode;
  className?: string;
};

/**
 * Node 运行时的分页（版本/已安装/项目/分组）。
 * 版式对齐设计稿：分段控件 + 右侧操作区；四个分页的总数始终显示在标签后。
 */
export function NodeTabs({ counts, actions, className }: NodeTabsProps) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const [autoCounts, setAutoCounts] = useState<NodeTabCounts>(cachedCounts);

  useEffect(() => {
    let alive = true;
    void loadCounts()
      .then((next) => {
        if (!alive) return;
        setAutoCounts((prev) => (sameCounts(prev, next) ? prev : next));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [pathname]);

  const mergedCounts: NodeTabCounts = { ...autoCounts, ...counts };

  return (
    <div className={cn('flex shrink-0 items-center gap-2 pt-2.5', className)}>
      <div className='nvmd-seg-scroll flex-1'>
        <div
          role='tablist'
          aria-label={t('Versions')}
          className='nvmd-seg-tabs'
        >
          {NODE_TABS.map(({ key, label, path }) => {
            const selected = pathname === path;
            const value = mergedCounts[key];
            return (
              <Link
                key={key}
                to={path}
                role='tab'
                aria-selected={selected}
                aria-current={selected ? 'page' : undefined}
                aria-label={t(label)}
                className={cn('nvmd-seg-tab', selected && 'on')}
              >
                {t(label)}
                {typeof value === 'number' && (
                  <span className='nvmd-seg-count'>{value}</span>
                )}
              </Link>
            );
          })}
        </div>
      </div>
      <div className='flex shrink-0 items-center gap-2'>
        {actions ?? <GlobalEnvironment />}
      </div>
    </div>
  );
}
