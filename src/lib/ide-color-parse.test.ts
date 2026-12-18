/**
 * CSS 颜色解析自测（纯函数，不依赖 Monaco / DOM）。
 */
import { describe, expect, it } from 'vitest';

import {
  findCssColors,
  findVueColors,
  formatCssColor,
  parseCssColor,
} from './ide-color-parse';

describe('parseCssColor', () => {
  it('parses hex forms', () => {
    expect(parseCssColor('#fff')).toEqual({
      red: 1,
      green: 1,
      blue: 1,
      alpha: 1,
    });
    const c = parseCssColor('#dd4c4c');
    expect(Math.round((c?.red ?? 0) * 255)).toBe(221);
    expect(Math.round((c?.green ?? 0) * 255)).toBe(76);
    expect(Math.round((c?.blue ?? 0) * 255)).toBe(76);
    expect(c?.alpha).toBe(1);
    const half = parseCssColor('#00000080');
    expect(half?.alpha).toBeCloseTo(128 / 255, 5);
  });

  it('parses rgb / hsl', () => {
    const rgb = parseCssColor('rgb(255, 0, 51)');
    expect(rgb).toEqual({ red: 1, green: 0, blue: 0.2, alpha: 1 });
    const rgba = parseCssColor('rgba(0 0 0 / 50%)');
    expect(rgba).toEqual({ red: 0, green: 0, blue: 0, alpha: 0.5 });
    const hsl = parseCssColor('hsl(0, 100%, 50%)');
    expect(hsl?.red).toBe(1);
    expect(hsl?.green).toBe(0);
    expect(hsl?.blue).toBe(0);
  });

  it('rejects invalid tokens', () => {
    expect(parseCssColor('#12345')).toBeNull();
    expect(parseCssColor('rgb(1,2)')).toBeNull();
    expect(parseCssColor('red')).toBeNull();
  });
});

describe('findCssColors', () => {
  it('finds colors with exact offsets', () => {
    const text = '.a { color: #dd4c4c; background: rgba(0, 0, 0, 0.5); }';
    const found = findCssColors(text);
    expect(found.map((item) => item.text)).toEqual([
      '#dd4c4c',
      'rgba(0, 0, 0, 0.5)',
    ]);
    expect(
      text.slice(found[0]!.start, found[0]!.start + found[0]!.length),
    ).toBe('#dd4c4c');
  });
});

describe('formatCssColor', () => {
  it('formats opaque as hex and translucent as rgba', () => {
    expect(
      formatCssColor({
        red: 221 / 255,
        green: 76 / 255,
        blue: 76 / 255,
        alpha: 1,
      }),
    ).toBe('#dd4c4c');
    expect(formatCssColor({ red: 0, green: 0, blue: 0, alpha: 0.5 })).toBe(
      'rgba(0, 0, 0, 0.5)',
    );
  });
});

describe('findVueColors', () => {
  const sfc = [
    '<template>',
    '  <div style="color: #fff; border-color: rgba(0,0,0,.2)">x</div>',
    '</template>',
    '<script setup lang="ts">',
    'const style = "#123456"',
    '</script>',
    '<style scoped>',
    '.box { color: #dd4c4c; background: hsl(120, 100%, 25%); }',
    '</style>',
  ].join('\n');

  it('finds style block and inline style colors, skips script', () => {
    const scriptStart =
      sfc.indexOf('<script') + '<script setup lang="ts">'.length;
    const scriptEnd = sfc.indexOf('</script>');
    const styleStart = sfc.indexOf('<style scoped>') + '<style scoped>'.length;
    const styleEnd = sfc.indexOf('</style>');
    const found = findVueColors(
      sfc,
      [{ start: styleStart, end: styleEnd }],
      [{ start: scriptStart, end: scriptEnd }],
    );
    expect(found.map((item) => item.text)).toEqual([
      '#fff',
      'rgba(0,0,0,.2)',
      '#dd4c4c',
      'hsl(120, 100%, 25%)',
    ]);
    for (const item of found) {
      expect(sfc.slice(item.start, item.start + item.length)).toBe(item.text);
    }
  });
});
