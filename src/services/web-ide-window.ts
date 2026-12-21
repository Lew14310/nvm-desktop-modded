import { invoke } from '@tauri-apps/api/core';
import { open as openExternal } from '@tauri-apps/plugin-shell';
import { getCurrentWindow, type Window } from '@tauri-apps/api/window';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import i18n from 'i18next';
import { toast } from 'sonner';

import { MAX_IDE_WINDOWS, idePathFor, webIdeWindowLabel } from '@/lib/web-ide';
import { browserHomeUrl } from '@/services/cmds';
import { isTauriRuntime } from '@/services/pty';

/** 当前已打开的独立开发窗口数量（标签以 web-ide- 开头） */
async function countWebIdeWindows(): Promise<number> {
  try {
    const windows = await WebviewWindow.getAll();
    return windows.filter((win) => win.label.startsWith('web-ide-')).length;
  } catch {
    return 0;
  }
}

function notifyWindowLimit(): void {
  toast.warning(i18n.t('WebIde-Window-Limit', { max: MAX_IDE_WINDOWS }), {
    id: 'web-ide-window-limit',
  });
}

/**
 * 当前页面是否跑在桌面端为网页 IDE 新建的独立窗口里。
 * 这类窗口去掉了系统标题栏（decorations: false），页面里需要自己画最小化/最大化/关闭按钮。
 */
export function getWebIdeAppWindow(): Window | null {
  if (!isTauriRuntime()) return null;
  try {
    const win = getCurrentWindow();
    return win.label.startsWith('web-ide-') ? win : null;
  } catch {
    return null;
  }
}

/**
 * 浏览器打开时访问的首页地址：打包版向内置首页服务要端口，
 * dev 桌面端没有该服务，直接用当前 Vite 地址。
 */
async function resolveBrowserHomeBase(): Promise<string> {
  const { protocol, hostname, origin } = window.location;
  if (
    (protocol === 'http:' || protocol === 'https:') &&
    hostname !== 'tauri.localhost'
  ) {
    return `${origin}/`;
  }
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const url = await browserHomeUrl().catch(() => '');
    if (url) return url;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('browser homepage server unavailable');
}

/** 在系统窗口里打开网页版 IDE（桌面端新建无边框独立窗口；浏览器预览退回新标签页） */
export async function openWebIdeInWindow(projectName: string): Promise<void> {
  const path = idePathFor(projectName);
  const windowLabel = webIdeWindowLabel(projectName);
  if (!isTauriRuntime()) {
    // 浏览器首页 / 预览页面：经预览桥让桌面端创建同一个无边框窗口；
    // 桌面端没在运行或桥不可用时退回浏览器新标签页
    try {
      await invoke('open_web_ide_window', {
        project: projectName,
        path,
        label: windowLabel,
      });
      return;
    } catch (error) {
      if (String(error).includes('ide window limit')) {
        notifyWindowLimit();
        return;
      }
      window.open(path, windowLabel);
      return;
    }
  }
  const existing = await WebviewWindow.getByLabel(windowLabel);
  if (existing) {
    await existing.setFocus();
    return;
  }
  if ((await countWebIdeWindows()) >= MAX_IDE_WINDOWS) {
    notifyWindowLimit();
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const win = new WebviewWindow(windowLabel, {
      url: path,
      title: projectName,
      width: 1280,
      height: 840,
      minWidth: 900,
      minHeight: 600,
      center: true,
      decorations: false,
    });
    win.once('tauri://created', () => resolve());
    win.once('tauri://error', (event) => {
      const payload = (event as { payload?: unknown }).payload;
      reject(
        new Error(
          typeof payload === 'string' ? payload : 'failed to create window',
        ),
      );
    });
  });
}

/** 在浏览器里打开网页版 IDE（桌面端调系统默认浏览器；浏览器预览直接开新标签页） */
export async function openWebIdeInBrowser(projectName: string): Promise<void> {
  const path = idePathFor(projectName);
  if (!isTauriRuntime()) {
    window.open(path, webIdeWindowLabel(projectName));
    return;
  }
  const base = await resolveBrowserHomeBase();
  await openExternal(`${base.replace(/\/+$/, '')}${path}`);
}
