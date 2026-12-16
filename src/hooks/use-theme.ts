import { useCallback, useEffect, useRef } from 'react';
import { getCurrent } from '@/services/api';
import { applyTheme } from '@/lib/utils';
import {
  animateThemeIcon,
  isThemeSwitchInFlight,
  runThemeSwitch,
} from '@/lib/theme-transition';
import { SystemTheme, Themes } from '@/types';
import { getSystemTheme } from '@/services/cmds';

export function useTheme(theme: Themes, defaultSysTheme: SystemTheme) {
  const sysTheme = useRef<SystemTheme>(defaultSysTheme);
  const appliedRef = useRef<SystemTheme | null>(null);
  const mountedRef = useRef(false);

  /** 首次直接落盘不播动画；之后的每次切换统一走随机遮罩动效 */
  const applyResolved = useCallback((next: SystemTheme) => {
    const root = document.documentElement;
    // 顶栏按钮已经用动画把 DOM 改好了，这里只同步记录，避免二次转场
    if (
      root.classList.contains(next) ||
      appliedRef.current === next ||
      isThemeSwitchInFlight()
    ) {
      appliedRef.current = next;
      return;
    }
    if (!mountedRef.current || appliedRef.current === null) {
      applyTheme(next);
      appliedRef.current = next;
      return;
    }
    appliedRef.current = next;
    runThemeSwitch({
      nextIsDark: next === SystemTheme.Dark,
      mutate: () => {
        applyTheme(next);
        animateThemeIcon();
      },
    });
  }, []);

  useEffect(() => {
    const webviewWindow = getCurrent();
    mountedRef.current = true;

    if (theme !== Themes.System) {
      applyResolved(theme as unknown as SystemTheme);
      // update the theme of the window
      webviewWindow.setTheme(theme);
      return;
    }

    let cancelled = false;
    const applyFromSystemTheme = async () => {
      const systemTheme = await getSystemTheme();
      if (cancelled) return;
      if (
        systemTheme === SystemTheme.Light ||
        systemTheme === SystemTheme.Dark
      ) {
        applyResolved(systemTheme);
      }
      // update the theme of the window
      webviewWindow.setTheme(null);
    };

    applyFromSystemTheme();
    return () => {
      cancelled = true;
    };
  }, [theme, applyResolved]);

  // theme change listener
  useEffect(() => {
    if (theme !== Themes.System) return;

    const webviewWindow = getCurrent();
    const listener = webviewWindow.onThemeChanged((e) => {
      const newSysTheme = e.payload as SystemTheme;
      sysTheme.current = newSysTheme;
      if (document.documentElement.classList.contains(newSysTheme)) return;
      runThemeSwitch({
        nextIsDark: newSysTheme === SystemTheme.Dark,
        mutate: () => {
          applyTheme(newSysTheme);
          animateThemeIcon();
        },
      });
    });

    return () => {
      listener.then((fn) => fn());
    };
  }, [theme]);
}
