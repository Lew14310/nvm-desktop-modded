import './styles/global.css';
import { InstallTasksProvider } from '@/components/install-tasks';

import { Toaster, TooltipProvider } from '@/components/ui';
import { useEffect } from 'react';
import { RouterProvider } from 'react-router';

import { AppProvider } from '@/app-context';
import { DesktopPet } from '@/components/desktop-pet';
import { SelectionTranslator } from '@/components/selection-translator';
import { TerminalDockProvider } from '@/components/terminal-dock';
import { usePanelMotion } from '@/hooks/use-panel-motion';
import { checkForUpdatesInBackground } from '@/lib/update';
import { router } from '@/routes';
import { SystemTheme } from '@/types';

export default function App({
  settings,
  sysTheme,
}: {
  settings: Nvmd.Setting;
  sysTheme: SystemTheme;
}) {
  // 托盘 / 快捷键唤起时的进出场动画
  usePanelMotion();
  // 浏览器预览页同时受系统级划词小窗接管，页内弹窗会让一次选中弹两个窗口
  const isBrowserPreview =
    document.documentElement.dataset.nvmdPreview === 'true';

  /// Disable right-click context menu
  useEffect(() => {
    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    document.addEventListener('contextmenu', handleContextMenu);
    return () => {
      document.removeEventListener('contextmenu', handleContextMenu);
    };
  }, []);

  // One silent check per process; failures are ignored.
  useEffect(() => {
    void checkForUpdatesInBackground();
  }, []);

  return (
    <AppProvider settings={settings} sysTheme={sysTheme}>
      <TooltipProvider delay={200}>
        <InstallTasksProvider>
          <TerminalDockProvider>
            <RouterProvider router={router} />
          </TerminalDockProvider>
        </InstallTasksProvider>
      </TooltipProvider>
      {/* 选中词翻译：任何页面选中中文词 / 英文单词后弹出结果，点击复制（浏览器预览交给系统级小窗） */}
      {isBrowserPreview ? null : <SelectionTranslator />}
      {/* 提示：底部居中胶囊，1.8 秒自动消失（见设计稿 .toast） */}
      <Toaster
        position='bottom-center'
        duration={1800}
        visibleToasts={1}
        offset={22}
        gap={8}
      />
      {/* 桌面宠物：应用最外层的悬浮层，所有页面都能看到（可拖动 / 右键菜单 / 藏起来） */}
      <DesktopPet />
    </AppProvider>
  );
}
