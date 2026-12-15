// DEV only：运行在 Tauri 桌面端窗口里，给浏览器预览页面当"执行器"。
// 浏览器页面没有 Tauri 运行时，它的 invoke 经 dev 中间件（scripts/nvmd-preview-plugin.mjs）
// 转到这个长轮询循环，由桌面端窗口用真实 invoke 调 Rust 后端执行，再把结果/事件回传。
// 这样浏览器里和桌面端共用同一套 Rust 命令，行为完全一致，不重复实现业务逻辑。
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  APPEARANCE_EVENT,
  applyAppearance,
  installAppearanceSync,
  readAppearance,
  type AppearanceValues,
} from './appearance-prefs';

const BASE = '/__nvmd__/bridge';
const PREFS_BASE = '/__nvmd__/prefs';

/** 后端会 emit 的事件名；逐个监听后经 dev 中间件转给浏览器预览页面 */
const RELAY_EVENTS = [
  'nvm-desktop://install-task',
  'nvm-desktop://node-download-progress',
  'nvm-desktop://refresh-version-info',
  'nvm-desktop://refresh-project-info',
  'nvm-desktop://git-clone-progress',
  'nvm-desktop://jdk-download-progress',
  'nvm-desktop://pnpm-install-progress',
  'nvm-desktop://app-migration-error',
  'nvmd-panel-mode',
  'nvmd-panel-shown',
  'nvmd-panel-leaving',
  'nvmd-settings-changed',
  'nvmd-clipboard-changed',
  'nvmd-netlog-changed',
];

type BridgeTask = {
  id: number;
  command: string;
  payload: unknown;
};

async function post(path: string, body: unknown) {
  return fetch(`${BASE}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/** 把桌面端当前的主题/背景/飘雪配置整份交给中间件，供浏览器预览使用 */
async function seedAppearance() {
  try {
    await fetch(`${PREFS_BASE}/seed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values: readAppearance() }),
    });
  } catch {
    // dev server 还没起来，下一轮轮询恢复后会再推
  }
}

/** 浏览器预览改了外观配置：经 SSE 推回来，桌面端也立即生效 */
function listenAppearance() {
  try {
    const source = new EventSource(`${BASE}/events`);
    source.onmessage = (message) => {
      try {
        const data = JSON.parse(message.data) as {
          event?: unknown;
          payload?: { values?: AppearanceValues } | null;
        };
        if (data.event === APPEARANCE_EVENT && data.payload?.values) {
          applyAppearance(data.payload.values);
        }
      } catch {
        // 心跳 / 非 JSON 帧忽略
      }
    };
  } catch {
    // 没有 EventSource 的极端环境：仅本页生效
  }
}

async function runTask(task: BridgeTask) {
  try {
    const data = await invoke(
      task.command,
      (task.payload ?? undefined) as Record<string, unknown> | undefined,
    );
    await post('result', { id: task.id, ok: true, data });
  } catch (error) {
    await post('result', {
      id: task.id,
      ok: false,
      error: typeof error === 'string' ? error : String(error),
    }).catch(() => {});
  }
}

async function pollOnce() {
  const response = await fetch(`${BASE}/next?wait=20000`, {
    cache: 'no-store',
  });
  if (response.status === 204) return;
  if (!response.ok) throw new Error(`bridge poll failed: ${response.status}`);
  const task = (await response.json()) as BridgeTask;
  // 异步执行：下载 node 这类长命令不能堵住下一条请求（例如 install_tasks 轮询）
  void runTask(task);
}

async function pollLoop() {
  let seeded = false;
  for (;;) {
    try {
      await pollOnce();
      // 首次连上或中间件重启后补推一次桌面端外观配置
      if (!seeded) {
        seeded = true;
        void seedAppearance();
      }
    } catch {
      seeded = false;
      // dev server 还没起来或已停：稍等再试
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
  }
}

function relayEvents() {
  for (const event of RELAY_EVENTS) {
    void listen(event, ({ payload }) => {
      void post('event', { event, payload }).catch(() => {});
    }).catch(() => {});
  }
}

export function startPreviewBridge() {
  installAppearanceSync({
    send: (values) => {
      void fetch(`${PREFS_BASE}/set`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ values }),
      }).catch(() => {});
    },
    canSend: () => true,
  });
  void seedAppearance();
  listenAppearance();
  relayEvents();
  void pollLoop();
}
