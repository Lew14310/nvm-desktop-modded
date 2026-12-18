import { describe, expect, it } from 'vitest';

import {
  countMatches,
  replaceAllMatches,
  replaceFirstInLine,
} from './web-ide-search';

describe('replaceAllMatches', () => {
  it('默认不区分大小写替换全部出现', () => {
    const result = replaceAllMatches('Foo foo FOO', 'foo', 'bar');
    expect(result.text).toBe('bar bar bar');
    expect(result.count).toBe(3);
  });

  it('区分大小写时只替换大小写一致的位置', () => {
    const result = replaceAllMatches('Foo foo FOO', 'foo', 'bar', {
      caseSensitive: true,
    });
    expect(result.text).toBe('Foo bar FOO');
    expect(result.count).toBe(1);
  });

  it('按字面量匹配，正则特殊字符不会当元字符', () => {
    const result = replaceAllMatches('a.b axb a.b', 'a.b', 'X');
    expect(result.text).toBe('X axb X');
    expect(result.count).toBe(2);
  });

  it('替换文本里的 $ 不会被当成捕获组展开', () => {
    const result = replaceAllMatches('price 10', '10', '$&$1$');
    expect(result.text).toBe('price $&$1$');
    expect(result.count).toBe(1);
  });

  it('空查询或没有匹配时不改动文本', () => {
    expect(replaceAllMatches('abc', '', 'x')).toEqual({
      text: 'abc',
      count: 0,
    });
    expect(replaceAllMatches('abc', 'zzz', 'x')).toEqual({
      text: 'abc',
      count: 0,
    });
  });

  it('替换为空串相当于删除匹配', () => {
    const result = replaceAllMatches('a-b-c', '-', '');
    expect(result.text).toBe('abc');
    expect(result.count).toBe(2);
  });
  it('全词匹配只替换独立单词，不碰词内片段', () => {
    const result = replaceAllMatches(
      'foo foobar barfoo foo_1 foo.bar',
      'foo',
      'x',
      {
        wholeWord: true,
      },
    );
    expect(result.text).toBe('x foobar barfoo foo_1 x.bar');
    expect(result.count).toBe(2);
  });

  it('全词匹配可与区分大小写叠加', () => {
    const result = replaceAllMatches('Foo foo FOO fooBar', 'foo', 'x', {
      wholeWord: true,
      caseSensitive: true,
    });
    expect(result.text).toBe('Foo x FOO fooBar');
    expect(result.count).toBe(1);
  });

  it('相邻命中共享边界时两处都替换（不依赖 lookbehind）', () => {
    const result = replaceAllMatches('foo foo,foo barfoo', 'foo', 'x', {
      wholeWord: true,
    });
    expect(result.text).toBe('x x,x barfoo');
    expect(result.count).toBe(3);
    expect(countMatches('foo foo,foo barfoo', 'foo', { wholeWord: true })).toBe(
      3,
    );
  });

  it('全词匹配下含 $ 的查询也能命中', () => {
    expect(
      countMatches('let $foo = 1; $foobar = 2', '$foo', { wholeWord: true }),
    ).toBe(1);
    expect(
      replaceAllMatches('a.b axb a.b', 'a.b', 'X', { wholeWord: true }).text,
    ).toBe('X axb X');
  });
});

describe('replaceFirstInLine', () => {
  it('全词模式下跳过该行里的词内片段', () => {
    const result = replaceFirstInLine('foobar foo', 1, 'foo', 'x', {
      wholeWord: true,
    });
    expect(result.text).toBe('foobar x');
    expect(result.count).toBe(1);
  });

  it('只替换指定行里的第一处匹配，其余行不动', () => {
    const text = 'foo\nbar foo foo\nfoo';
    const result = replaceFirstInLine(text, 2, 'foo', 'baz');
    expect(result.text).toBe('foo\nbar baz foo\nfoo');
    expect(result.count).toBe(1);
  });

  it('保留 CRLF 换行与行尾内容', () => {
    const text = 'one foo\r\ntwo foo\r\n';
    const result = replaceFirstInLine(text, 1, 'foo', 'bar');
    expect(result.text).toBe('one bar\r\ntwo foo\r\n');
  });

  it('该行没有匹配时返回原文本、次数 0', () => {
    const result = replaceFirstInLine('abc\ndef', 1, 'zzz', 'x');
    expect(result.text).toBe('abc\ndef');
    expect(result.count).toBe(0);
  });

  it('行号越界或为空查询时安全返回', () => {
    expect(replaceFirstInLine('abc', 5, 'a', 'x')).toEqual({
      text: 'abc',
      count: 0,
    });
    expect(replaceFirstInLine('abc', 0, 'a', 'x')).toEqual({
      text: 'abc',
      count: 0,
    });
    expect(replaceFirstInLine('abc', 1, '', 'x')).toEqual({
      text: 'abc',
      count: 0,
    });
  });
});

describe('countMatches', () => {
  it('统计出现次数（默认不区分大小写）', () => {
    expect(countMatches('Aa a', 'a')).toBe(3);
    expect(countMatches('Aa a', 'a', { caseSensitive: true })).toBe(2);
    expect(countMatches('abc', '')).toBe(0);
  });

  it('全词匹配统计', () => {
    expect(
      countMatches('todo TODO todoList', 'TODO', { wholeWord: true }),
    ).toBe(2);
    expect(
      countMatches('todo TODO todoList', 'TODO', {
        wholeWord: true,
        caseSensitive: true,
      }),
    ).toBe(1);
  });
});
