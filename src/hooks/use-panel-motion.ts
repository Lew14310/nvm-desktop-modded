import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useEffect } from 'react';

const ENTER = 'nvmd-panel-enter';
const LEAVING = 'nvmd-panel-leaving';

/** 与后端 PANEL_HIDE_ANIM_MS / CSS 退场时长一致（220ms，留 30ms 余量） */
const LEAVE_MS = 250;

/** 多个信号（后端事件 / 焦点 / 可见性）可能同时到，只播一次 */
const TRIGGER_GAP_MS = 180;
let lastTriggered = 0;

/**
 * 重播一次 CSS animation：移除 → 强制重排 → 加回，否则同名 class 不会重新触发。
 */
function replay(state: string) {
  const root = document.documentElement;
  root.classList.remove(ENTER, LEAVING);
  // 读一次布局强制重排
  root.getBoundingClientRect();
  root.classList.add(state);
}

/** 面板重新出现时播进场；节流掉重复信号 */
function playEnter() {
  const now = Date.now();
  if (now - lastTriggered < TRIGGER_GAP_MS) return;
  lastTriggered = now;
  replay(ENTER);
}

/** StrictMode 下 effect 会跑两遍，首屏动画只播一次 */
let booted = false;

/**
 * 托盘 / 快捷键唤起面板时的进出场动画。
 *
 * 进场挂了四路信号，任何一路到达都能播：
 *   1. 后端 show 之后的 `nvmd-panel-shown`
 *   2. Tauri 窗口 `onFocusChanged`（Rust 侧窗口事件，最稳）
 *   3. DOM `window.focus`
 *   4. `visibilitychange` 回到 visible
 *
 * 退场只能靠后端：`nvmd-panel-leaving` 发完要等 220ms 才真正 hide，动画才看得见。
 *
 * 即使信号全丢也不会坏：没有 class 时面板就是正常显示的样子。
 */
/**
 * 面板进场只属于桌面端：它对应托盘/快捷键唤起窗口。
 * 外部浏览器里没有这种「唤起」，打开页面、切回标签页都会触发焦点/可见性信号，
 * 整页弹一下很吵，所以除桌面端 Tauri 运行时外一律不播。
 * （浏览器预览的 mockIPC 也会写入 `__TAURI_INTERNALS__`，靠 dataset 标记区分。）
 */
function isDesktopRuntime() {
  return (
    '__TAURI_INTERNALS__' in window &&
    document.documentElement.dataset.nvmdPreview !== 'true'
  );
}

export function usePanelMotion() {
  useEffect(() => {
    if (!isDesktopRuntime()) return;
    // 独立 IDE 窗口（web-ide-*）不继承软件首页的面板弹跳进场动画
    try {
      if (getCurrentWindow().label.startsWith('web-ide-')) return;
    } catch {
      /* 拿不到窗口标签就按普通窗口处理 */
    }
    let timer = 0;
    let disposed = false;
    const unlistens: Array<() => void> = [];

    const onFocus = () => playEnter();
    const onVisible = () => {
      if (!document.hidden) playEnter();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);

    void (async () => {
      // 任何一路监听失败都不该拖垮其余的，逐个兜住
      const noop = () => {};
      const offShown = await listen('nvmd-panel-shown', playEnter).catch(
        () => noop,
      );
      const offFocus = await getCurrentWindow()
        .onFocusChanged(({ payload: focused }) => {
          if (focused) playEnter();
        })
        .catch(() => noop);
      const offLeaving = await listen('nvmd-panel-leaving', () => {
        replay(LEAVING);
        // 窗口这时已经藏了，把 class 清掉留住正常态
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          document.documentElement.classList.remove(LEAVING);
        }, LEAVE_MS);
      });

      if (disposed) {
        offShown();
        offFocus();
        offLeaving();
        return;
      }
      unlistens.push(offShown, offFocus, offLeaving);

      // 首屏也来一下，窗口出来时不至于硬邦邦地砸在屏幕上
      if (!booted) {
        booted = true;
        replay(ENTER);
      }
    })();

    return () => {
      disposed = true;
      window.clearTimeout(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
      unlistens.forEach((off) => off());
    };
  }, []);
}
