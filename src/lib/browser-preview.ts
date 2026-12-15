// 纯浏览器打开 Vite dev server 时没有 Tauri 运行时：装一层最小 mock 让界面能渲染。
// 只在 DEV 且页面里不存在 `__TAURI_INTERNALS__` 时由 main.tsx 动态引入，不进生产包。
import {
  mockConvertFileSrc,
  mockIPC,
  mockWindows,
} from '@tauri-apps/api/mocks';

import { Closer, NavPosition, SystemTheme, Themes } from '@/types';

const settings: Nvmd.Setting = {
  closer: Closer.Minimize,
  coder: 'code',
  directory: '',
  enable_silent_start: false,
  enable_autostart: false,
  locale: 'zh-CN',
  mirror: 'https://npmmirror.com/mirrors/node',
  theme: Themes.System,
  node_version_file: '.nvmdrc',
  nav_position: NavPosition.Left,
  proxy: { enabled: false, ip: '', port: '' },
  no_proxy: false,
};

/** 首页只读：常用软件为空，快捷键关掉也没影响 */
const overview: Nvmd.LauncherOverview = {
  hotkeys: true,
  globalHotkeys: false,
  apps: [],
};

export function installBrowserPreview() {
  mockWindows('main');
  mockConvertFileSrc(
    navigator.userAgent.includes('Windows') ? 'windows' : 'linux',
  );

  const systemTheme = () =>
    window.matchMedia('(prefers-color-scheme: dark)').matches
      ? SystemTheme.Dark
      : SystemTheme.Light;

  // shouldMockEvents 让 listen()/emit() 走内存实现，页面里绑定的事件不会报错
  mockIPC(
    (command) => {
      switch (command) {
        case 'read_settings':
          return settings;
        case 'get_system_theme':
          return systemTheme();
        case 'plugin:window|theme':
          return systemTheme();
        // 浏览器里没有原生窗口主题可设，吞掉即可
        case 'plugin:window|set_theme':
          return null;
        case 'launcher_overview':
          return overview;
        case 'panel_mode':
          return false;
        case 'launcher_search':
          return [];
        default:
          throw new Error(`[browser-preview] 未模拟的 Tauri 命令: ${command}`);
      }
    },
    { shouldMockEvents: true },
  );
}
