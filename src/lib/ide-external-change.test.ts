import { describe, expect, it } from 'vitest';

import { classifyExternalChange } from './ide-external-change';

describe('外部修改检测', () => {
  it('磁盘内容没变时不做任何处理（即使编辑器有未保存改动）', () => {
    expect(
      classifyExternalChange({
        diskContent: 'a',
        savedContent: 'a',
        modelContent: 'b',
      }),
    ).toBe('unchanged');
  });

  it('磁盘已改但恰好与编辑器内容一致时只同步基线', () => {
    expect(
      classifyExternalChange({
        diskContent: 'b',
        savedContent: 'a',
        modelContent: 'b',
      }),
    ).toBe('synced');
  });

  it('编辑器没有本地改动时直接用磁盘内容覆盖更新', () => {
    expect(
      classifyExternalChange({
        diskContent: 'c',
        savedContent: 'a',
        modelContent: 'a',
      }),
    ).toBe('apply');
  });

  it('编辑器有未保存改动且磁盘被外部修改时弹窗询问', () => {
    expect(
      classifyExternalChange({
        diskContent: 'c',
        savedContent: 'a',
        modelContent: 'b',
      }),
    ).toBe('prompt');
  });
});
