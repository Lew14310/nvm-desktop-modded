import { describe, expect, it } from 'vitest';

import {
  MAX_REGEX_MATCHES,
  codeSnippets,
  compileRegex,
  matchGroupEntries,
  normalizeFlags,
  runRegex,
  splitRegexLiteral,
  testRegex,
} from './regex-tool';

describe('splitRegexLiteral', () => {
  it('拆出字面量的 body 和 flags', () => {
    expect(splitRegexLiteral('/^a+b$/gi')).toEqual({
      body: '^a+b$',
      flags: 'gi',
    });
  });

  it('不是字面量就整段当 body', () => {
    expect(splitRegexLiteral('a+b')).toEqual({ body: 'a+b', flags: '' });
    expect(splitRegexLiteral('^https?://')).toEqual({
      body: '^https?://',
      flags: '',
    });
  });

  it('body 里带斜杠也能拆', () => {
    expect(splitRegexLiteral('/a\\/b/g')).toEqual({
      body: 'a\\/b',
      flags: 'g',
    });
  });
});

describe('normalizeFlags', () => {
  it('去重并按固定顺序排列', () => {
    expect(normalizeFlags('mig')).toBe('gim');
    expect(normalizeFlags('ggii')).toBe('gi');
  });

  it('丢掉不认识的字符', () => {
    expect(normalizeFlags('g1!i')).toBe('gi');
  });

  it('保留新 flag', () => {
    expect(normalizeFlags('syd')).toBe('dsy');
  });
});

describe('compileRegex', () => {
  it('空 pattern 不报错也没有正则', () => {
    expect(compileRegex('', 'g')).toEqual({ regex: null, error: null });
  });

  it('非法 pattern 给出错误信息', () => {
    const { regex, error } = compileRegex('(', '');
    expect(regex).toBeNull();
    expect(error).toBeTruthy();
  });
});

describe('runRegex', () => {
  it('全局匹配收集所有命中与位置', () => {
    const result = runRegex(/a+/g, 'baa caaa');
    expect(result.error).toBeNull();
    expect(
      result.matches.map((match) => [match.value, match.index, match.end]),
    ).toEqual([
      ['aa', 1, 3],
      ['aaa', 5, 8],
    ]);
  });

  it('非全局只看第一个', () => {
    const result = runRegex(/a/, 'aaa');
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0].index).toBe(0);
  });

  it('未参与匹配的捕获组是 undefined', () => {
    const result = runRegex(/(a)(b)?/g, 'ac');
    expect(result.matches[0].groups).toEqual(['a', undefined]);
  });

  it('命名捕获组单独收一份', () => {
    const result = runRegex(/(?<year>\d{4})-(?<month>\d{2})/g, '2026-12');
    expect(result.matches[0].named).toEqual({ year: '2026', month: '12' });
    expect(matchGroupEntries(result.matches[0])).toEqual([
      { label: '$1', value: '2026' },
      { label: '$2', value: '12' },
      { label: '$<year>', value: '2026' },
      { label: '$<month>', value: '12' },
    ]);
  });

  it('零宽匹配不会死循环', () => {
    const result = runRegex(/(?=a)/g, 'aaa');
    expect(result.matches).toHaveLength(3);
    expect(result.matches.every((match) => match.value === '')).toBe(true);
  });

  it('超高亮文本按段切开', () => {
    const result = runRegex(/\d+/g, 'a1b22c');
    expect(result.segments).toEqual([
      { text: 'a', matchIndex: null },
      { text: '1', matchIndex: 0 },
      { text: 'b', matchIndex: null },
      { text: '22', matchIndex: 1 },
      { text: 'c', matchIndex: null },
    ]);
  });

  it('文本过长直接拒绝', () => {
    const result = runRegex(/a/g, 'a'.repeat(200_001));
    expect(result.error).toContain('200');
    expect(result.matches).toHaveLength(0);
  });

  it('命中条数触顶后标记 truncated', () => {
    const result = runRegex(/a/g, 'a'.repeat(MAX_REGEX_MATCHES + 10));
    expect(result.truncated).toBe(true);
    expect(result.matches).toHaveLength(MAX_REGEX_MATCHES);
  });

  it('空正则或空文本返回空结果', () => {
    expect(runRegex(null, 'abc').matches).toHaveLength(0);
    expect(runRegex(/a/g, '').matches).toHaveLength(0);
  });
});

describe('testRegex', () => {
  it('把输入当字面量时沿用里面的 flags', () => {
    const result = testRegex('/a/g', '', 'aaa');
    expect(result.matches).toHaveLength(3);
  });

  it('显式 flags 覆盖字面量里的', () => {
    // 只给 i 会把字面量里的 g 顶掉，所以只剩一个命中
    expect(testRegex('/a/g', 'i', 'AAA').matches).toHaveLength(1);
    expect(testRegex('/a/g', 'gi', 'AAA').matches).toHaveLength(3);
  });

  it('pattern 裸写也能跑', () => {
    const result = testRegex('\\d+', 'g', 'a12b345');
    expect(result.matches.map((match) => match.value)).toEqual(['12', '345']);
  });
});

describe('codeSnippets', () => {
  it('四种语言都给出可粘贴的写法', () => {
    const snippets = codeSnippets('\\d+', 'gi');
    expect(snippets.map((snippet) => snippet.language)).toEqual([
      'JavaScript',
      'Python',
      'PHP',
      'Java',
    ]);
    expect(snippets[0].code).toBe('const re = /\\d+/gi;');
    expect(snippets[1].code).toContain('re.compile(r"\\d+"');
    expect(snippets[1].code).toContain('re.I');
    expect(snippets[3].code).toContain('Pattern.CASE_INSENSITIVE');
  });

  it('Python 的 g 不进编译参数', () => {
    expect(codeSnippets('a', 'g')[1].code).toBe('pattern = re.compile(r"a")');
  });

  it('PHP 的定界符里斜杠要转义', () => {
    expect(codeSnippets('a/b', '')[2].code).toBe("$pattern = '/a\\/b/';");
  });
});
