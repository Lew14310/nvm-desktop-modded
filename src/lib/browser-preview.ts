// 纯浏览器打开 Vite dev server 时没有 Tauri 运行时：装一层最小 mock 让界面能渲染。
// 只在 DEV 且页面里不存在 `__TAURI_INTERNALS__` 时由 main.tsx 动态引入，不进生产包。
// 只读命令优先从 dev server 的 /__nvmd__ 中间件拉真实数据（scripts/nvmd-preview-plugin.mjs），
// 中间件不可用时退回下面的空数据，页面仍能正常渲染。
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
  memo_read: () => '',
  clipboard_list: () => [],
  novel_list: () => [],
  netlog_port: () => 4789,
  netlog_projects: () => [],
  netlog_days: () => [],
  netlog_hits: () => [],
  get_data_dir_info: () =>
    ({ current: '', default: '' }) satisfies Nvmd.DataDirInfo,
  shortcut_status: () => null,
  install_tasks: () => [],
  background_video_list: () => [],
  background_cover_fill: () => [],
};

/** 这些只在浏览器本地算，不用去问 dev server */
const LOCAL_ONLY = new Set([
  'get_system_theme',
  'plugin:window|theme',
  'plugin:window|set_theme',
  'launcher_search',
  'panel_mode',
]);

/** 去 dev server 中间件读真实数据；404 / 断连返回 undefined，调用方回退空数据 */
async function fetchLive(
  command: string,
  payload: Record<string, unknown> | undefined,
) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(payload ?? {})) {
    // 只读命令的参数都是原始值；数组等复杂参数只在写入命令里用，不参与查询
    if (
      typeof value !== 'string' &&
      typeof value !== 'number' &&
      typeof value !== 'boolean'
    ) {
      continue;
    }
    search.set(key, String(value));
  }
  const query = search.toString();
  const suffix = query ? `?${query}` : '';
  const response = await fetch(`/__nvmd__/${command}${suffix}`, {
    cache: 'no-store',
  });
  if (!response.ok) return undefined;
  return response.json() as Promise<unknown>;
}

export function installBrowserPreview() {
  mockWindows('main');
  mockConvertFileSrc(
    navigator.userAgent.includes('Windows') ? 'windows' : 'linux',
  );

  // 本地文件（背景封面/本地背景视频）改走 dev 中间件，浏览器才读得到
  const internals = (
    window as unknown as {
      __TAURI_INTERNALS__?: {
        convertFileSrc?: (path: string, protocol?: string) => string;
      };
    }
  ).__TAURI_INTERNALS__;
  if (internals) {
    internals.convertFileSrc = (filePath: string) =>
      filePath.startsWith('/__nvmd__/')
        ? filePath
        : `/__nvmd__/file?path=${encodeURIComponent(filePath)}`;
  }

  // shouldMockEvents 让 listen()/emit() 走内存实现，页面里绑定的事件不会报错
  mockIPC(
    async (command, payload) => {
      if (command in readOnly && !LOCAL_ONLY.has(command)) {
        try {
          const live = await fetchLive(
            command,
            payload as Record<string, unknown> | undefined,
          );
          if (live !== undefined) return live;
        } catch {
          // dev 中间件不在（例如静态预览）就用空数据兜底
        }
      }
      const handler = readOnly[command];
      if (handler) return handler();
      // 写入类命令没有预览语义，抛错让页面 toast 说明，而不是假装成功
      throw new Error(`浏览器预览模式不支持该操作：${command}`);
    },
    { shouldMockEvents: true },
  );
}
