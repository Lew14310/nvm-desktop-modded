import { createContext, useContext, useEffect, useRef } from 'react';
import { listen } from '@tauri-apps/api/event';
import {
  useColor,
  useI18n,
  useSettings,
  useTheme,
  type AppColor,
} from './hooks';

import { getSettings } from '@/services/cmds';
import { applyUiPreferences } from '@/lib/ui-preferences';
import { SystemTheme } from '@/types';

type AppContextType = {
  color: AppColor;
  settings: Nvmd.Setting;
  updateColor: (color: Partial<AppColor>) => void;
  updateSetting: (setting: Nvmd.Setting) => Promise<void>;
};

export const AppProviderContext = createContext<AppContextType | null>(null);

export function AppProvider({
  settings: defaultSettings,
  sysTheme: defaultSysTheme,
  children,
}: {
  settings: Nvmd.Setting;
  sysTheme: SystemTheme;
  children?: React.ReactNode;
}) {
  /// app settings
  const { settings, updateSetting, replaceSettings } =
    useSettings(defaultSettings);

  /// 面板每次唤出、以及后端发现 setting.json 被 MCP 改过时，都对一次账：
  /// 否则「AI 已经改成英文/换了配色」后界面还是旧的。后者带轮询，所以面板
  /// 开着的时候改也当场生效，不用收起再唤出。
  const latestSettings = useRef(settings);
  latestSettings.current = settings;

  useEffect(() => {
    let disposed = false;
    const disposers: Array<() => void> = [];

    const syncFromDisk = async () => {
      try {
        const next = await getSettings();
        if (disposed) return;
        if (JSON.stringify(next) === JSON.stringify(latestSettings.current)) {
          return;
        }
        // 外观（配色/圆角/透明度/模糊）在设置文件里，先落盘再通知界面重读，
        // 否则只有 i18n 和明暗会变，颜色要等重启
        applyUiPreferences(next.ui);
        window.dispatchEvent(new Event('nvmd-color-change'));
        replaceSettings(next);
      } catch {
        // 浏览器预览 / 测试环境没有 Tauri 事件，忽略
      }
    };

    const bind = (event: string) => {
      void listen(event, syncFromDisk)
        .then((unlisten) => {
          if (disposed) unlisten();
          else disposers.push(unlisten);
        })
        .catch(() => {});
    };

    bind('nvmd-panel-shown');
    bind('nvmd-settings-changed');

    return () => {
      disposed = true;
      disposers.forEach((unlisten) => unlisten());
    };
  }, [replaceSettings]);
  /// app color
  const { color, updateColor } = useColor();
  /// app theme
  useTheme(settings.theme, defaultSysTheme);
  /// app i18n
  useI18n(settings.locale);

  return (
    <AppProviderContext
      value={{
        color,
        settings,
        updateColor,
        updateSetting,
      }}
    >
      {children}
    </AppProviderContext>
  );
}

export function useAppContext() {
  const context = useContext(AppProviderContext);
  if (!context) {
    // this is especially useful in TypeScript so you don't need to be checking for null all the time
    throw new Error(
      'You have forgot to use AppContext.Provider, shame on you.',
    );
  }
  return context;
}
