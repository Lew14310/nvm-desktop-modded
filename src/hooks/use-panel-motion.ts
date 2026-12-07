import { listen } from '@tauri-apps/api/event';
import { useEffect } from 'react';

const ENTER = 'nvmd-panel-enter';
const LEAVING = 'nvmd-panel-leaving';

/** 与 `panel-motion.css` 的退场时长一致（130ms，留 30ms 余量） */
const LEAVE_MS = 160;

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

/** StrictMode 下 effect 会跑两遍，首屏动画只播一次 */
let booted = false;

/**
 * 托盘 / 快捷键唤起面板时的进出场动画。
 *
 * 后端在 show 之后发 `nvmd-panel-shown`，在 hide 之前发 `nvmd-panel-leaving`
 * 并等 130ms 再真正隐藏窗口，这样退场动画才看得见。
 *
 * 即使事件全丢了也不会坏：没有 class 时面板就是正常显示的样子。
 */
export function usePanelMotion() {
  useEffect(() => {
    let timer = 0;
    let disposed = false;
    const unlistens: Array<() => void> = [];

    void (async () => {
      const offShown = await listen('nvmd-panel-shown', () => {
        window.clearTimeout(timer);
        replay(ENTER);
      });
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
        offLeaving();
        return;
      }
      unlistens.push(offShown, offLeaving);

      // 首屏也来一下，窗口出来时不至于硬邦邦地砸在屏幕上
      if (!booted) {
        booted = true;
        replay(ENTER);
      }
    })();

    return () => {
      disposed = true;
      window.clearTimeout(timer);
      unlistens.forEach((off) => off());
    };
  }, []);
}
