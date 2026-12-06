import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';

import { VersionEnvironment } from '@/components/version-environment';
import { installedList, vCurrent } from '@/services/cmds';

/**
 * Global runtime summary, pinned to the right of the workspace tabs.
 * Only reads local state (`vCurrent` / `installedList`) so it stays cheap.
 */
export function GlobalEnvironment() {
  const { pathname } = useLocation();
  const [current, setCurrent] = useState('');
  const [installedCount, setInstalledCount] = useState(0);

  useEffect(() => {
    let alive = true;
    Promise.all([vCurrent(), installedList()])
      .then(([version, list]) => {
        if (!alive) return;
        setCurrent(version);
        setInstalledCount(list.length);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [pathname]);

  return (
    <VersionEnvironment
      compact
      showStats={false}
      current={current}
      installedCount={installedCount}
    />
  );
}
