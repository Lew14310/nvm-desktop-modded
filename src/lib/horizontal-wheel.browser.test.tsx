import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';
import { attachHorizontalWheel } from './horizontal-wheel.ts';

const APPS = [
  'Visual Studio Code',
  'WebStorm 2026.3',
  'WPS Office 专业版',
  'WeChat',
  'QQ',
  'Google Chrome',
  'Figma',
  'Postman',
  'Docker Desktop',
  'Windows Terminal',
];

/**
 * 真实布局：800px 宽的容器 + 项目里的 `.nvmd-favs` 样式。
 * 用真样式而不是内联 overflow，顺带验证这条本来就该溢出。
 */
function Favorites() {
  return (
    <div style={{ width: 800 }}>
      <div className='nvmd-favs' data-testid='row' ref={attachHorizontalWheel}>
        {APPS.map((name) => (
          <button key={name} className='nvmd-fav' type='button'>
            <span className='nvmd-fav-name'>{name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

test('快捷条超出宽度时可以直接用滚轮横向滚', async () => {
  const screen = await render(<Favorites />);
  const row = screen.getByTestId('row').element() as HTMLElement;

  // 前提：内容确实比容器宽，否则后面的断言没有意义
  expect(row.scrollWidth).toBeGreaterThan(row.clientWidth);

  row.scrollLeft = 0;
  const event = new WheelEvent('wheel', {
    deltaY: 120,
    bubbles: true,
    cancelable: true,
  });
  row.dispatchEvent(event);

  expect(row.scrollLeft).toBe(120);
  // 吃掉事件，外层（收藏网格）不会被带着滚
  expect(event.defaultPrevented).toBe(true);
});

test('触控板横滑仍然交给原生处理，不抢事件', async () => {
  const screen = await render(<Favorites />);
  const row = screen.getByTestId('row').element() as HTMLElement;

  row.scrollLeft = 0;
  const event = new WheelEvent('wheel', {
    deltaX: 120,
    deltaY: 4,
    bubbles: true,
    cancelable: true,
  });
  row.dispatchEvent(event);

  expect(row.scrollLeft).toBe(0);
  expect(event.defaultPrevented).toBe(false);
});
