import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';
import { expect, test, vi } from 'vitest';
import i18n from '@/services/i18n';
import { ThemeCustomizer } from './theme-customizer';

// 应用默认语言是中文，断言里用的是英文文案，这里固定成英文。
await i18n.changeLanguage('en');

vi.mock('@/app-context', () => ({
  useAppContext: () => ({
    color: { baseColor: 'neutral', theme: '', radius: '' },
    updateColor: vi.fn(),
  }),
}));

for (const [width, height, fontSize] of [
  [1000, 720, 16],
  [1440, 900, 16],
  [1280, 900, 20],
  [660, 480, 16],
]) {
  test(`theme drawer fits ${width}x${height} at ${fontSize}px root size`, async () => {
    await page.viewport(width, height);
    document.documentElement.style.fontSize = `${fontSize}px`;
    const screen = await render(<ThemeCustomizer />);
    try {
      await screen.getByRole('button', { name: 'Theme', exact: true }).click();
      await expect
        .element(screen.getByRole('button', { name: 'Claude', exact: true }))
        .toBeVisible();
      const panel = document.querySelector<HTMLElement>(
        '[data-slot="drawer-content"]',
      )!;
      // The panel itself is the drawer; everything below the header scrolls.
      const scroller = panel.querySelector<HTMLElement>(
        '[data-slot="panel-scroller"]',
      )!;
      await vi.waitFor(() => {
        const bounds = panel.getBoundingClientRect();
        expect(bounds.top).toBeGreaterThanOrEqual(0);
        expect(bounds.bottom).toBeLessThanOrEqual(height + 1);
        expect(bounds.left).toBeGreaterThanOrEqual(0);
        expect(bounds.right).toBeLessThanOrEqual(width + 1);
        expect(scroller.scrollWidth).toBeLessThanOrEqual(
          scroller.clientWidth + 1,
        );
        if (height >= 720)
          expect(scroller.scrollHeight).toBeLessThanOrEqual(
            scroller.clientHeight + 1,
          );
        else expect(getComputedStyle(scroller).overflowY).toBe('auto');
      });
    } finally {
      await screen.unmount();
      document.documentElement.style.removeProperty('font-size');
    }
  });
}
