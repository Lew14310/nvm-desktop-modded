import { describe, expect, it } from 'vitest';

import {
  findIdentifierOccurrences,
  isIdentifierName,
  renameIdentifierInSource,
} from './ide-rename';

describe('ide-rename', () => {
  it('只匹配完整标识符并跳过字符串/注释', () => {
    const source = [
      "import { load } from './load';",
      '// load in comment',
      "const text = 'load';",
      'const loaded = load(text);',
      '/* load */',
      'export { load };',
    ].join('\n');
    const hits = findIdentifierOccurrences(source, 'load');
    expect(hits.map((h) => h.line)).toEqual([1, 4, 6]);
    expect(hits[0]?.column).toBe(10);
  });

  it('跳过模板字符串但识别 ${} 里的表达式', () => {
    const source = 'const a = `load ${load()} load`; const load = 1;';
    const hits = findIdentifierOccurrences(source, 'load');
    expect(hits).toHaveLength(2);
    expect(hits[0]?.column).toBe(19);
  });

  it('重命名替换全部出现且保持偏移正确', () => {
    const source = 'const a = foo;\nconst b = foo + foo;';
    const result = renameIdentifierInSource(source, 'foo', 'bar');
    expect(result.count).toBe(3);
    expect(result.text).toBe('const a = bar;\nconst b = bar + bar;');
  });

  it('非法标识符不替换', () => {
    expect(isIdentifierName('1abc')).toBe(false);
    expect(isIdentifierName('foo')).toBe(true);
    expect(renameIdentifierInSource('foo', 'foo', '1x').count).toBe(0);
  });
});
