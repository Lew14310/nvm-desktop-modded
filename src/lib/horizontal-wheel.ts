/**
 * 横向滚动容器上的滚轮转译。
 *
 * 浏览器的滚轮只会给 `deltaY`，`overflow-x: auto` 的容器不会自己横向滚，
 * 除非按住 Shift。启动器的常用软件条只有横向可滚、滚动条又是隐藏的，
 * 不转一下鼠标用户等于推不动。
 *
 * 用原生监听而不是 React 的 `onWheel`：React 17 起 wheel 是 passive 监听，
 * `preventDefault()` 会被忽略，滚到两端后外层容器会被带着滚。
 */

/** 行模式的换算基数：Chrome 一行约 16px，取整够用 */
const LINE_HEIGHT = 16;

/** 只取滚动需要的那几个字段，方便脱离 DOM 单测 */
type Scrollable = {
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
};

type WheelLike = {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
};

/** `deltaMode` 的三种单位统一换成像素 */
function pixelDelta(row: Scrollable, event: WheelLike): number {
  if (event.deltaMode === 1) return event.deltaY * LINE_HEIGHT;
  if (event.deltaMode === 2) return event.deltaY * row.clientWidth;
  return event.deltaY;
}

/**
 * 把一次滚轮事件滚成横向。返回 `true` 表示这次手势归这条所有，
 * 调用方应当 `preventDefault()`，别让外层再跟着滚。
 *
 * 两种情况下放手：横向手势（触控板横滑，原生就能处理）、这一条根本没溢出
 * （那外层滚动才是用户想要的）。
 */
export function scrollHorizontally(row: Scrollable, event: WheelLike): boolean {
  if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return false;

  const max = row.scrollWidth - row.clientWidth;
  if (max <= 0) return false;

  // 到两端后仍然吃掉事件：夹在边界上不动，但绝不把外层带起来
  row.scrollLeft = Math.min(
    Math.max(row.scrollLeft + pixelDelta(row, event), 0),
    max,
  );
  return true;
}

/**
 * 挂到元素上，返回值当 React 19 的 ref 清理函数直接交给 React 即可：
 *
 * ```tsx
 * <div ref={attachHorizontalWheel} />
 * ```
 */
export function attachHorizontalWheel(
  element: HTMLElement | null,
): (() => void) | undefined {
  if (!element) return;

  const onWheel = (event: WheelEvent) => {
    if (scrollHorizontally(element, event)) event.preventDefault();
  };

  // passive: false 才能 preventDefault，这一点是整段逻辑成立的前提
  element.addEventListener('wheel', onWheel, { passive: false });
  return () => element.removeEventListener('wheel', onWheel);
}
