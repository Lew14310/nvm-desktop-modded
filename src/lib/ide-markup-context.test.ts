import { describe, expect, it } from 'vitest';

import { isInsideQuotedAttr } from './ide-markup-context';

describe('isInsideQuotedAttr', () => {
  it('闭合引号后写下一个属性不算在引号内', () => {
    expect(isInsideQuotedAttr('div class="Manager" @')).toBe(false);
    expect(isInsideQuotedAttr("div class='Manager' :style")).toBe(false);
    expect(isInsideQuotedAttr('el-button type="primary" @')).toBe(false);
  });

  it('未闭合的属性值仍在引号内', () => {
    expect(isInsideQuotedAttr('div class="Manager')).toBe(true);
    expect(isInsideQuotedAttr("div class='Man")).toBe(true);
    expect(isInsideQuotedAttr('el-button type="primary')).toBe(true);
  });

  it('由另一类引号包裹的内容不影响闭合', () => {
    expect(isInsideQuotedAttr(`div :title="a ? 'x' : 'y'`)).toBe(true);
    expect(isInsideQuotedAttr(`div :title="a ? 'x' : 'y'" @`)).toBe(false);
  });
});
