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

const systemTheme = () =>
  window.matchMedia('(prefers-color-scheme: dark)').matches
    ? SystemTheme.Dark
    : SystemTheme.Light;

/** 只读命令：预览模式给空数据，各页能正常渲染、不弹错误 */
const readOnly: Record<string, () => unknown> = {
  read_settings: () => settings,
  get_system_theme: systemTheme,
  'plugin:window|theme': systemTheme,
  // 浏览器里没有原生窗口主题可设，吞掉即可
  'plugin:window|set_theme': () => null,
  launcher_overview: () => overview,
  panel_mode: () => false,
  launcher_search: () => [],

  // NODE / JDK
  current: () => '',
  version_list: () => [],
  installed_list: () => [],
  jdk_version_list: () => [],
  jdk_downloaded: () => [],
  jdk_download_dir: () => '',

  // 项目 / 分组
  project_list: () => [],
  group_list: () => [],

  // Git / 云端拉取
  git_status: () => ({ available: false }) satisfies Nvmd.GitStatus,
  git_config_get: () => ({ root: '', accounts: [] }) satisfies Nvmd.GitConfig,
  git_workspace_list: () => [],
  git_remote_repos: () => [],

  // 其他只读列表
  bookmark_list: () => [],
  memo_list: () => [],
  clipboard_list: () => [],
  novel_list: () => [],
  netlog_port: () => 4789,
  netlog_projects: () => [],
  netlog_days: () => [],
  netlog_hits: () => [],
  get_data_dir_info: () =>
    ({ current: '', default: '' }) satisfies Nvmd.DataDirInfo,
  shortcut_status: () => null,
  background_video_list: () => [],
  background_cover_fill: () => [],
};

export function installBrowserPreview() {
  mockWindows('main');
  mockConvertFileSrc(
    navigator.userAgent.includes('Windows') ? 'windows' : 'linux',
  );

  // shouldMockEvents 让 listen()/emit() 走内存实现，页面里绑定的事件不会报错
  mockIPC(
    (command) => {
      const handler = readOnly[command];
      if (handler) return handler();
      // 写入类命令没有预览语义，抛错让页面 toast 说明，而不是假装成功
      throw new Error(`浏览器预览模式不支持该操作：${command}`);
    },
    { shouldMockEvents: true },
  );
}
