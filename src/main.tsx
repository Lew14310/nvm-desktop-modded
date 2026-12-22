// 自带字体，不依赖系统安装：中日韩 + 拉丁 + 数字统一走 MiSans VF
// （小米可变字重 150-700，原生官方 woff2 unicode-range 分片，本地按需加载），
// 代码区首选 Maple Mono（含连字），未命中时回落 JetBrains Mono；CSP 的 default-src 'self' 已放行。
import '@luzixu/mi-sans';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource/maple-mono/400.css';
import '@fontsource/maple-mono/400-italic.css';
import '@fontsource/maple-mono/700.css';

import '@/services/i18n';
// 必须在 Monaco 模块求值前写入全局 NLS 消息表，让查找/替换等内置界面跟随中文
import '@/lib/monaco-nls';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './app';

import { getAppInitialData } from '@/services/api';
import { applyAccent, readStoredAccent } from '@/lib/accent';
import { applyStoredPalette } from '@/lib/palettes';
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
  // 划词翻译小窗：只渲染一张翻译卡片，不挂主界面、不参与浏览器预览桥
  const isSelectionPopup = window.location.pathname === '/selection-popup';
  // 浏览器访问（dev 页面或打包版内置的本地首页服务）时没有 Tauri 运行时，先装一层 mock 界面才能渲染；
  // 桌面端窗口（dev 与打包版）则兼做浏览器预览的执行器，浏览器里的操作经它调真实后端
  if (import.meta.env.MODE !== 'e2e') {
    if (!('__TAURI_INTERNALS__' in window)) {
      const { installBrowserPreview } = await import('@/lib/browser-preview');
      // 先取桌面端的外观配置再渲染，主题页与面板效果不闪默认值
      await installBrowserPreview();
    } else if (!isSelectionPopup) {
      // 划词小窗不参与浏览器预览桥，避免多窗口抢任务 / 重复中转事件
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
  applyAccent(readStoredAccent());
  applyStoredPalette();

  // Set the theme in advance to prevent flickering.
  applyTheme(
    settings.theme !== Themes.System
      ? (settings.theme as unknown as SystemTheme)
      : sysTheme,
  );
  if (OS_PLATFORM !== 'darwin') {
    document.documentElement.classList.add('beauty-scrollbar');
  }

  const root = createRoot(document.getElementById('root') as HTMLElement);
  if (isSelectionPopup) {
    const { Component } = await import('./pages/selection-popup');
    root.render(
      <StrictMode>
        <Component />
      </StrictMode>,
    );
    return;
  }

  root.render(
    <StrictMode>
      <App settings={settings} sysTheme={sysTheme} />
    </StrictMode>,
  );
})();
