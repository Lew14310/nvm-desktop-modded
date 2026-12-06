import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';

import { vCurrent } from '@/services/cmds';

/**
 * Plain-text runtime summary pinned to the right of the workspace tabs.
 * No icon or surface: at this width the chrome was louder than the value.
 */
export function GlobalEnvironment() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const [current, setCurrent] = useState('');

  useEffect(() => {
    let alive = true;
    vCurrent()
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
