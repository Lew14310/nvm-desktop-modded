import { describe, expect, test } from 'vitest';
import { scrollHorizontally } from './horizontal-wheel.ts';

/** 800 宽的容器里放了 1400 宽的内容，刚好能滚 600 */
function row(scrollLeft = 0) {
  return { scrollLeft, scrollWidth: 1400, clientWidth: 800 };
}

function wheel(
  deltaY: number,
  extra: Partial<{ deltaX: number; deltaMode: number }> = {},
) {
  return { deltaX: 0, deltaY, deltaMode: 0, ...extra };
}

describe('scrollHorizontally', () => {
  test('竖向滚轮转成横向位移，并且吃掉事件', () => {
    const target = row();
    expect(scrollHorizontally(target, wheel(120))).toBe(true);
    expect(target.scrollLeft).toBe(120);
  });

  test('往上滚不会越过起点，但仍然吃掉事件', () => {
    const target = row(0);
    expect(scrollHorizontally(target, wheel(-120))).toBe(true);
    expect(target.scrollLeft).toBe(0);
  });

  test('滚到底夹在最大值，不会超出内容宽度', () => {
    const target = row(560);
    expect(scrollHorizontally(target, wheel(120))).toBe(true);
    expect(target.scrollLeft).toBe(600);
  });

  test('行模式按 16px 一行换算，否则一格只有 3px 等于没动', () => {
    const target = row();
    scrollHorizontally(target, wheel(3, { deltaMode: 1 }));
    expect(target.scrollLeft).toBe(48);
  });

  test('页模式按一屏宽度换算', () => {
    const target = row();
    scrollHorizontally(target, wheel(1, { deltaMode: 2 }));
    expect(target.scrollLeft).toBe(600); // 一页 800 > 可滚范围，夹到 600
  });

  test('触控板横滑交给原生，不抢', () => {
    const target = row();
    expect(scrollHorizontally(target, wheel(10, { deltaX: 80 }))).toBe(false);
    expect(target.scrollLeft).toBe(0);
  });

  test('没有横向溢出时放手，让外层去滚', () => {
    const target = { scrollLeft: 0, scrollWidth: 700, clientWidth: 800 };
    expect(scrollHorizontally(target, wheel(120))).toBe(false);
  });
});
