// 纯浏览器打开 Vite dev server 时没有 Tauri 运行时：装一层最小 mock 让界面能渲染。
// 只在 DEV 且页面里不存在 `__TAURI_INTERNALS__` 时由 main.tsx 动态引入，不进生产包。
//
// 所有命令优先经 dev server 中间件转给运行中的桌面端窗口（src/lib/preview-bridge.ts），
// 由真实 Tauri 后端执行，下载 node、改配置、启动 vscode/webstorm 等操作与桌面端完全一致；
// 后端事件经 SSE 转发后回放到本页内存事件总线，listen() 照常收到。
// 桌面端没跑时：只读命令退回中间件直接读 ~/.nvmd 文件（或下面的空数据），写命令给出明确提示。
import { emit } from '@tauri-apps/api/event';
import {
  mockConvertFileSrc,
  mockIPC,
  mockWindows,
} from '@tauri-apps/api/mocks';

import { Closer, NavPosition, SystemTheme, Themes } from '@/types';
import { APP_VERSION } from './app-version';
import {
  APPEARANCE_EVENT,
  CONVERSATIONS_KEY,
  SKILLS_KEY,
  applyAppearance,
  flushAppearanceSync,
  installAppearanceSync,
  isBlankConversationStore,
  readAppearance,
  type AppearanceValues,
} from './appearance-prefs';
import { createSharedEventStream } from './shared-event-stream';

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

let previewMaximized = false;

/** 只读命令：桌面端没跑时的兜底（dev 中间件直读文件，再不行给空数据） */
const readOnly: Record<string, () => unknown> = {
  read_settings: () => settings,
  get_system_theme: systemTheme,
  'plugin:window|theme': systemTheme,
  'plugin:window|set_theme': () => null,
  'plugin:window|is_maximized': () => previewMaximized,
  'plugin:window|toggle_maximize': () => {
    previewMaximized = !previewMaximized;
    return null;
  },
  'plugin:window|maximize': () => {
    previewMaximized = true;
    return null;
  },
  'plugin:window|unmaximize': () => {
    previewMaximized = false;
    return null;
  },
  'plugin:app|version': () => APP_VERSION,
  'plugin:updater|check': () => null,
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
};

/** 浏览器窗口自己的界面状态，不去问后端（问桌面端会返回它自己的窗口形态） */
const LOCAL_ONLY = new Set([
  'get_system_theme',
  'plugin:window|theme',
  'plugin:window|set_theme',
  'plugin:updater|check',
  'panel_mode',
  'plugin:app|version',
]);

/** 桌面窗口/进程相关命令：浏览器里没有对应对象，吞掉而不是去动真实的桌面窗口 */
const SILENT = new Set([
  'hide_panel',
  'set_window_size',
  'exit_app',
  'restart',
]);

type BridgeResult =
  | { online: false }
  | { online: true; ok: true; data: unknown }
  | { online: true; ok: false; error: string };

/** 带超时的 fetch：桌面端卡住时别把浏览器首页一起拖成白屏 */
async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * 把命令交给桌面端窗口执行；桌面端没跑（503/断连）或超时返回 online:false。
 * timeoutMs > 0 时生效（只用于启动等不能久等的命令，长任务不设超时）。
 */
async function bridgeInvoke(
  command: string,
  payload: unknown,
  timeoutMs = 0,
): Promise<BridgeResult> {
  try {
    const init: RequestInit = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command, payload: payload ?? null }),
    };
    // 不设超时的命令（下载/安装等长任务）保持原样，避免误杀
    const response =
      timeoutMs > 0
        ? await fetchWithTimeout('/__nvmd__/invoke', init, timeoutMs)
        : await fetch('/__nvmd__/invoke', init);
    if (!response.ok) return { online: false };
    const body = (await response.json()) as {
      ok?: boolean;
      data?: unknown;
      error?: unknown;
    };
    if (body.ok) return { online: true, ok: true, data: body.data };
    const error = body.error ?? '命令执行失败';
    return {
      online: true,
      ok: false,
      error: typeof error === 'string' ? error : JSON.stringify(error),
    };
  } catch {
    return { online: false };
  }
}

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
  const response = await fetchWithTimeout(
    `/__nvmd__/${command}${suffix}`,
    { cache: 'no-store' },
    1000,
  );
  if (!response.ok) return undefined;
  return response.json() as Promise<unknown>;
}

/** 网页 IDE 的文件命令：直接走 dev 中间件读写本机磁盘，不依赖桌面端窗口桥是否在线 */
const WEB_IDE_MUTATIONS = new Set([
  'web_ide_write',
  'web_ide_create',
  'web_ide_mkdir',
  'web_ide_rename',
  'web_ide_delete',
  'web_ide_copy',
  'web_ide_restore',
  'web_ide_purge',
  'web_ide_git_commit',
  'web_ide_git_discard',
  'web_ide_git_push',
  'web_ide_git_pull',
  'web_ide_git_checkout',
  'web_ide_git_branch_create',
  'web_ide_git_apply_patch',
  'web_ide_kill_port',
  'web_ide_script_run',
  'web_ide_script_stop',
]);

async function webIdeDevRequest(command: string, payload: unknown) {
  const fields = (payload ?? {}) as Record<string, unknown>;
  if (WEB_IDE_MUTATIONS.has(command)) {
    const response = await fetch(`/__nvmd__/${command}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fields),
    });
    const body = (await response.json().catch(() => null)) as {
      error?: unknown;
      result?: unknown;
    } | null;
    if (!response.ok) {
      throw typeof body?.error === 'string' ? body.error : 'write failed';
    }
    return body?.result ?? null;
  }
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) {
    if (typeof value === 'string') search.set(key, value);
    else if (typeof value === 'number' || typeof value === 'boolean') {
      search.set(key, String(value));
    }
  }
  const response = await fetch(`/__nvmd__/${command}?${search.toString()}`, {
    cache: 'no-store',
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = (body as { error?: unknown } | null)?.error;
    throw typeof error === 'string'
      ? error
      : `request failed (${response.status})`;
  }
  return body;
}

/**
 * 浏览器预览里直接保存设置到 ~/.nvmd/setting.json；写成功返回 true。
 * args 是 mockIPC 收到的调用参数，形状同 Tauri invoke：`{ payload: 设置对象 }`。
 */
async function saveSettingsViaDev(args: unknown) {
  const patch = (args ?? {}) as Record<string, unknown>;
  const settingsPatch = (patch.payload ?? args) as Record<
    string,
    unknown
  > | null;
  if (!settingsPatch || typeof settingsPatch !== 'object') return false;
  try {
    const response = await fetch('/__nvmd__/update_settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settingsPatch),
    });
    if (!response.ok) return false;
    Object.assign(settings, settingsPatch);
    return true;
  } catch {
    return false;
  }
}

export async function installBrowserPreview() {
  // 外部浏览器预览标记：面板进出场动画只属于桌面端托盘/快捷键唤起，这里跳过
  document.documentElement.dataset.nvmdPreview = 'true';

  // 主题/面板效果/飘雪等外观配置存在 webview 的 localStorage 里，浏览器这边独立一份；
  // 渲染前先取桌面端快照落盘，主题页选中的配置才和软件里一致
  let prefsReady = false;
  /** 中间件当前存着的快照，用于判断哪些本端存量数据还需要补推 */
  let remoteValues: AppearanceValues = {};
  const sendPrefs = (values: AppearanceValues) => {
    void fetch('/__nvmd__/prefs/set', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values }),
    }).catch(() => {});
  };
  /** 浏览器本地已有的技能 / 对话（旧版本导入或聊过的）对端还没有时补推一次 */
  const backfillDataKeys = () => {
    if (!prefsReady) return;
    const local = readAppearance();
    const missing: AppearanceValues = {};
    const skills = local[SKILLS_KEY];
    if (typeof skills === 'string' && skills && !remoteValues[SKILLS_KEY]) {
      missing[SKILLS_KEY] = skills;
    }
    const conversations = local[CONVERSATIONS_KEY];
    if (
      typeof conversations === 'string' &&
      !isBlankConversationStore(conversations) &&
      (!remoteValues[CONVERSATIONS_KEY] ||
        isBlankConversationStore(remoteValues[CONVERSATIONS_KEY]))
    ) {
      missing[CONVERSATIONS_KEY] = conversations;
    }
    if (!Object.keys(missing).length) return;
    remoteValues = { ...remoteValues, ...missing };
    sendPrefs(missing);
  };
  try {
    const response = await fetchWithTimeout(
      '/__nvmd__/prefs',
      { cache: 'no-store' },
      1000,
    );
    if (response.ok) {
      const body = (await response.json()) as {
        ready?: boolean;
        values?: AppearanceValues;
      };
      if (body.ready && body.values) {
        remoteValues = body.values;
        applyAppearance(body.values);
        prefsReady = true;
      }
    }
  } catch {
    // 静态预览没有 dev 中间件，保持本地默认值
  }
  installAppearanceSync({
    send: sendPrefs,
    canSend: () => prefsReady,
  });
  // 对端没就绪期间本地写入会先攒着，就绪后立刻补发（导入技能 / 开关 / 聊天不会丢）
  flushAppearanceSync();
  backfillDataKeys();

  mockWindows('main');
  mockConvertFileSrc(
    navigator.userAgent.includes('Windows') ? 'windows' : 'linux',
  );

  // 本地文件改走 dev 中间件，浏览器才读得到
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

  // 桌面端后端 emit 的事件由中间件 SSE 推过来，回放成本页内存事件，listen() 回调照常触发；
  // 多标签页共用一条连接（同源 HTTP/1.1 只有 6 条连接，避免把终端 / LSP 请求挤超时）
  try {
    const bridgeStream = createSharedEventStream({
      url: '/__nvmd__/bridge/events',
      name: 'nvmd.bridge.events.v1',
      timeoutMessage: 'bridge stream timeout',
      unavailableMessage: 'bridge stream unavailable',
    });
    bridgeStream.subscribe((raw) => {
      try {
        const data = JSON.parse(raw) as {
          event?: unknown;
          payload?: unknown;
        };
        if (typeof data.event === 'string') {
          if (data.event === APPEARANCE_EVENT) {
            const values = (
              data.payload as { values?: AppearanceValues } | null
            )?.values;
            if (values) {
              remoteValues = { ...remoteValues, ...values };
              prefsReady = true;
              applyAppearance(values);
              flushAppearanceSync();
              backfillDataKeys();
            }
            return;
          }
          void emit(data.event, data.payload).catch(() => {});
        }
      } catch {
        // 非 JSON 的心跳/脏帧忽略
      }
    });
    const startBridgeStream = () => {
      void bridgeStream.ensureReady().catch(() => {
        // 静态预览没有 dev 中间件；有的话稍后重连（dev server 重启 / 首个标签页关闭后）
        window.setTimeout(startBridgeStream, 5000);
      });
    };
    startBridgeStream();
  } catch {
    // 极端环境不支持 EventSource / BroadcastChannel
  }

  // shouldMockEvents 让 listen()/emit() 走内存实现，页面里绑定的事件不会报错
  mockIPC(
    async (command, payload) => {
      // 窗口/全局窗口的 API 在浏览器里没有对应物：读界面状态用本地值，其余吞掉
      if (
        LOCAL_ONLY.has(command) ||
        command.startsWith('plugin:window|') ||
        command.startsWith('plugin:webview|')
      ) {
        const handler = readOnly[command];
        return handler ? handler() : null;
      }
      if (SILENT.has(command)) return null;

      if (command === 'project_scripts' && import.meta.env.DEV) {
        // 只读命令，dev 中间件已直读 package.json；浏览器里的脚本任务面板不需要桌面端在线
        return webIdeDevRequest(command, payload);
      }

      if (command.startsWith('web_ide_')) {
        // dev 走 Vite 预览中间件直接读写磁盘；打包版内置首页服务没有这些路由，
        // 改经桌面端窗口桥执行真实的 Rust web_ide_* 命令，与桌面端行为一致
        if (import.meta.env.DEV) {
          return webIdeDevRequest(command, payload);
        }
        const result = await bridgeInvoke(command, payload);
        if (!result.online) {
          throw `浏览器预览需要桌面应用在运行：请先打开 NVM Desktop 并保持运行，再刷新重试（${command}）`;
        }
        if (result.ok) return result.data;
        throw result.error;
      }

      const result = await bridgeInvoke(
        command,
        payload,
        command === 'read_settings' ? 1200 : 0,
      );
      if (result.online) {
        if (result.ok) return result.data;
        // 跟 Tauri invoke 一样以字符串 reject，页面 toast 原样显示后端报错
        throw result.error;
      }

      // 桌面端没跑：只读命令还能直接读 dev 中间件里 ~/.nvmd 的真实文件
      if (command in readOnly) {
        try {
          const live = await fetchLive(
            command,
            payload as Record<string, unknown> | undefined,
          );
          if (live !== undefined) return live;
        } catch {
          // 落到本地默认值
        }
        return readOnly[command]();
      }
      // 设置保存（语言 / 主题等）：桌面端没跑就直写 dev 中间件里的 ~/.nvmd/setting.json
      if (
        command === 'update_settings' &&
        (await saveSettingsViaDev(payload))
      ) {
        return null;
      }
      throw `浏览器预览需要桌面应用在运行：请先打开 NVM Desktop 并保持运行，再刷新重试（${command}）`;
    },
    { shouldMockEvents: true },
  );
}
