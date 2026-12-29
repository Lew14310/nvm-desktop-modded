import { Suspense, lazy, useEffect, useState } from 'react';

import { isDarkTheme } from '@/lib/theme-transition';

// three 体积不小，拆成独立 chunk 延迟加载，不拖慢首屏
const Hyperspeed = lazy(() => import('./hyperspeed'));

/**
 * 首页环境流光：铺在玻璃外壳之后，透过半透明面板显出霓虹色流光。
 * 跟随明暗主题切换配色；网页 IDE 打开时由首页不挂载；系统减少动态效果时由组件自身降速。
 */
export function FlowBackground() {
  const [dark, setDark] = useState(isDarkTheme);

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setDark(isDarkTheme());
    const observer = new MutationObserver(sync);
    observer.observe(root, {
      attributes: true,
      attributeFilter: ['class', 'data-theme'],
    });
    sync();
    return () => observer.disconnect();
  }, []);

  return (
    <Suspense fallback={null}>
      <Hyperspeed
        className='nvmd-flow-bg'
        theme={dark ? 'dark' : 'light'}
        interactive={false}
      />
    </Suspense>
  );
}
