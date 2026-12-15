// 自带字体，不依赖系统安装：拉丁/数字走 Inter，中文走 Noto Sans SC，
// 代码区走 JetBrains Mono。都是 @fontsource 的本地 woff2 分片，
// 靠 unicode-range 按需加载，CSP 的 default-src 'self' 已放行。
//
// Inter 取 standard 而不是默认入口：它多带 opsz（光学尺寸）轴，
// 12px 的小字会自动加重加宽，界面上大量 text-xs 靠这个才不发虚。
import '@fontsource-variable/inter/standard.css';
import '@fontsource-variable/noto-sans-sc';
import '@fontsource-variable/jetbrains-mono';

import '@/services/i18n';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './app';

import { getAppInitialData } from '@/services/api';
import { applyUiPreferences } from '@/lib/ui-preferences';
import { applyTheme } from './lib/utils';
import { SystemTheme, Themes } from './types';

/**
 * Get user settings data & system theme in advance.
 * Can solve the view flickering caused by refresh (caused by theme).
 * This would have increased the delay in loading the first screen.
 * However, thanks to the powerful performance of `rust`, the time consumption is within an acceptable range.
 * The delay is always within `15ms` (in development).
 */
(async () => {
  // 浏览器访问（dev 页面或打包版内置的本地首页服务）时没有 Tauri 运行时，先装一层 mock 界面才能渲染；
  // 桌面端窗口（dev 与打包版）则兼做浏览器预览的执行器，浏览器里的操作经它调真实后端
  if (import.meta.env.MODE !== 'e2e') {
    if (!('__TAURI_INTERNALS__' in window)) {
      const { installBrowserPreview } = await import('@/lib/browser-preview');
      // 先取桌面端的外观配置再渲染，主题页与背景不闪默认值
      await installBrowserPreview();
    } else {
      const { startPreviewBridge } = await import('@/lib/preview-bridge');
      startPreviewBridge();
    }
  }

  // The test bridge is bundled only in E2E mode, alongside the Rust e2e feature.
  if (import.meta.env.MODE === 'e2e') {
    await import('@wdio/tauri-plugin');
  }

  const [settings, sysTheme] = await getAppInitialData();

  // AI（MCP）改过的外观写在这里，渲染前落盘才能避免闪一下默认配色
  applyUiPreferences(settings.ui);

  // Set the theme in advance to prevent flickering.
  applyTheme(
    settings.theme !== Themes.System
      ? (settings.theme as unknown as SystemTheme)
      : sysTheme,
  );
  if (OS_PLATFORM !== 'darwin') {
    document.documentElement.classList.add('beauty-scrollbar');
  }

  createRoot(document.getElementById('root') as HTMLElement).render(
    <StrictMode>
      <App settings={settings} sysTheme={sysTheme} />
    </StrictMode>,
  );
})();
