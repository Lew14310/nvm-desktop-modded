import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';

import { vCurrent } from '@/services/cmds';

// 子页切换时组件会重挂：缓存上次的版本号直接显示，避免先掉回「—」再跳回来
let cachedCurrent = '';
let currentPending: Promise<string> | null = null;

function loadCurrent() {
  if (currentPending) return currentPending;
  currentPending = vCurrent()
    .then((version) => {
      cachedCurrent = version;
      return version;
    })
    .finally(() => {
      currentPending = null;
    });
  return currentPending;
}

/**
 * Plain-text runtime summary pinned to the right of the workspace tabs.
 * No icon or surface: at this width the chrome was louder than the value.
 */
export function GlobalEnvironment() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const [current, setCurrent] = useState(cachedCurrent);

  useEffect(() => {
    let alive = true;
    loadCurrent()
      .then((version) => {
        if (alive) setCurrent(version);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [pathname]);

  return (
    <p
      className='text-xs whitespace-nowrap text-muted-foreground'
      aria-label={t('Current-Environment')}
    >
      {t('Current-Environment')}
      <strong className='ml-1.5 font-mono font-medium text-foreground'>
        {current ? `v${current}` : '—'}
      </strong>
    </p>
  );
}
