import { startTransition, useEffect, useState } from 'react';

import { markUiPreferenceChange } from '@/lib/ui-stamp';

type AppColor = {
  baseColor: string;
  theme: string;
  radius: string;
};

/** First-launch appearance, also used by the theme panel reset button. */
export const DEFAULT_COLOR: AppColor = {
  baseColor: 'neutral',
  theme: '',
  radius: '',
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

  // base color
  useEffect(() => {
    document.body.classList.forEach((className) => {
      if (className.match(/^color.*/)) {
        document.body.classList.remove(className);
      }
    });

    if (color.baseColor) {
      return document.body.classList.add(`color-${color.baseColor}`);
    }
  }, [color.baseColor]);

  // theme
  useEffect(() => {
    document.body.classList.forEach((className) => {
      if (className.match(/^theme.*/)) {
        document.body.classList.remove(className);
      }
    });

    if (color.theme) {
      return document.body.classList.add(`theme-${color.theme}`);
    }
  }, [color.theme]);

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
