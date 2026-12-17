import { WebviewWindow } from '@tauri-apps/api/webviewWindow';

import { idePathFor, webIdeWindowLabel } from '@/lib/web-ide';
import { isTauriRuntime } from '@/services/pty';

/**
 * 在独立页面里打开网页版 IDE：浏览器里开新标签页，桌面端开新的应用窗口。
 * 关闭/不影响当前页面（项目列表）；同一个项目固定窗口名，重复点击会聚焦已打开的页面。
 */
export async function openWebIdePage(projectName: string): Promise<void> {
  const path = idePathFor(projectName);
  const windowLabel = webIdeWindowLabel(projectName);
  if (!isTauriRuntime()) {
    window.open(path, windowLabel);
    return;
  }
  const existing = await WebviewWindow.getByLabel(windowLabel);
  if (existing) {
    await existing.setFocus();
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
