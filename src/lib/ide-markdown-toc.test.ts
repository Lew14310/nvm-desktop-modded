import { describe, expect, it } from 'vitest';

import {
  activeHeadingIndex,
  extractMarkdownHeadings,
  scrollRatio,
  slugifyHeading,
} from './ide-markdown-toc';

describe('ide-markdown-toc', () => {
  it('提取标题并生成去重 slug，跳过代码块里的 #', () => {
    const md = [
      '# Title',
      '',
      '## Usage',
      '```sh',
      '# comment',
      '```',
      '## Usage',
      '### 中文 标题',
    ].join('\n');
    const headings = extractMarkdownHeadings(md);
    expect(headings.map((h) => [h.level, h.line, h.id])).toEqual([
      [1, 1, 'title'],
      [2, 3, 'usage'],
      [2, 7, 'usage-1'],
      [3, 8, '中文-标题'],
    ]);
  });

  it('slugify 去掉行内标记', () => {
    expect(slugifyHeading('**Hello** `World`')).toBe('hello-world');
    expect(slugifyHeading('!!!')).toBe('section');
  });

  it('滚动比例与当前标题计算', () => {
    expect(scrollRatio(50, 250, 50)).toBeCloseTo(0.25);
    expect(scrollRatio(10, 50, 50)).toBe(0);
    expect(activeHeadingIndex([0, 100, 300], 120)).toBe(1);
  });
});
