import { startTransition, useEffect, useRef, useState } from 'react';

import { applyAccent, resolveAccent, type Accent } from '@/lib/accent';
import { applyPalette, DEFAULT_PALETTE_ID, findPalette } from '@/lib/palettes';
import { runAccentSwitch } from '@/lib/theme-transition';
import { markUiPreferenceChange } from '@/lib/ui-stamp';

type AppColor = {
  baseColor: string;
  theme: string;
  radius: string;
  palette?: string;
};

/** First-launch appearance, also used by the theme panel reset button. */
export const DEFAULT_COLOR: AppColor = {
  baseColor: 'neutral',
  theme: '',
  radius: '',
  palette: DEFAULT_PALETTE_ID,
};

function useColor({
  defaultColor = DEFAULT_COLOR,
  storageKey = 'nvmd-ui-theme',
}: {
  defaultColor?: AppColor;
  storageKey?: string;
} = {}) {
  const [color, setColor] = useState<AppColor>(() => {
    try {
      const storageStr = localStorage.getItem(storageKey);
      return storageStr ? JSON.parse(storageStr) : { ...defaultColor };
    } catch {
      return { ...defaultColor };
    }
  });

  // accent: 旧版 color.baseColor / full-theme 不再挂 body 类，
  // 统一折算成 data-accent 交给 design.css 的 5 套强调色
  const accentRef = useRef<Accent | null>(null);
  useEffect(() => {
    const next = resolveAccent(color.theme);
    const prev = accentRef.current;
    accentRef.current = next;
    if (prev === null) {
      applyAccent(next);
      return;
    }
    if (prev === next) return;
    if (document.documentElement.dataset.accent === next) return;
    runAccentSwitch({ mutate: () => applyAccent(next) });
  }, [color.theme]);

  // 配色预设：覆盖 --nv-accent-* 变量（默认 amber 直接用 design.css 原有变量）
  useEffect(() => {
    applyPalette(findPalette(color.palette ?? DEFAULT_PALETTE_ID));
  }, [color.palette]);

  // radius
  useEffect(() => {
    document.body.classList.forEach((className) => {
      if (className.match(/^radius.*/)) {
        document.body.classList.remove(className);
      }
    });

    if (color.radius) {
      return document.body.classList.add(`radius-${color.radius}`);
    }
  }, [color.radius]);

  // 外部进程（MCP）改了配色：设置已经落进 localStorage，这里只需重新读一次，
  // 让 React 把新的 color-*/theme-*/radius-* 类挂上去
  useEffect(() => {
    const onExternalChange = () => {
      try {
        const storageStr = localStorage.getItem(storageKey);
        if (storageStr) setColor(JSON.parse(storageStr));
      } catch {
        // 存储不可用时保持现状
      }
    };
    window.addEventListener('nvmd-color-change', onExternalChange);
    return () =>
      window.removeEventListener('nvmd-color-change', onExternalChange);
  }, [storageKey]);

  const updateColor = (newColor: Partial<AppColor>) => {
    startTransition(() => {
      setColor((prev) => {
        const nextColor = {
          ...prev,
          ...newColor,
        };
        localStorage.setItem(storageKey, JSON.stringify(nextColor));
        // 界面里改了配色，记下时间，避免下次启动被旧的设置覆盖
        markUiPreferenceChange();
        return nextColor;
      });
    });
  };

  return {
    color,
    updateColor,
  };
}

export { useColor, type AppColor };
