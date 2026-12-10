import { describe, expect, test } from 'vitest';
import {
  DEFAULT_HIDDEN_NAV,
  moveKey,
  resolveHidden,
  resolveNav,
} from './nav-order.ts';

const ITEMS = [
  { key: 'bookmark' },
  { key: 'node' },
  { key: 'jdk' },
  { key: 'memo' },
];

const keys = (items: { key: string }[]) => items.map((item) => item.key);

describe('resolveNav', () => {
  test('没配顺序时按内置顺序', () => {
    expect(keys(resolveNav(ITEMS))).toEqual([
      'bookmark',
      'node',
      'jdk',
      'memo',
    ]);
  });

  // 存盘顺序里漏掉的键按内置位置补进去：node 在内置里夹在 bookmark 和 jdk 之间，
  // 所以落在两者中间，memo 仍排在最后
  test('按自定义顺序重排', () => {
    expect(keys(resolveNav(ITEMS, ['jdk', 'bookmark']))).toEqual([
      'jdk',
      'node',
      'bookmark',
      'memo',
    ]);
  });

  test('隐藏的键被剔除，顺序仍然保留', () => {
    expect(keys(resolveNav(ITEMS, ['memo', 'jdk'], ['node']))).toEqual([
      'bookmark',
      'memo',
      'jdk',
    ]);
  });

  test('顺序里有不认识的键（老配置/已删菜单）直接忽略', () => {
    expect(keys(resolveNav(ITEMS, ['gone', 'jdk']))).toEqual([
      'bookmark',
      'node',
      'jdk',
      'memo',
    ]);
  });

  test('顺序里重复的键只认第一次', () => {
    expect(keys(resolveNav(ITEMS, ['jdk', 'jdk', 'bookmark']))).toEqual([
      'jdk',
      'node',
      'bookmark',
      'memo',
    ]);
  });

  // 回归点：升级后新增的菜单不能掉到末尾。老配置里没有 clipboard，
  // 它必须落在内置位置 —— 备忘录下面、妙妙小工具上面
  test('新增菜单按内置位置插入，不排到末尾', () => {
    const withClipboard = [
      { key: 'bookmark' },
      { key: 'memo' },
      { key: 'clipboard' },
      { key: 'tools' },
      { key: 'setting' },
    ];
    expect(
      keys(
        resolveNav(withClipboard, ['bookmark', 'memo', 'tools', 'setting'], []),
      ),
    ).toEqual(['bookmark', 'memo', 'clipboard', 'tools', 'setting']);
  });

  test('全部隐藏时返回空数组，调用方自己兜底', () => {
    expect(
      resolveNav(ITEMS, null, ['bookmark', 'node', 'jdk', 'memo']),
    ).toEqual([]);
  });
});

describe('resolveHidden', () => {
  test('从未配置过时走默认隐藏（小说）', () => {
    expect(resolveHidden()).toEqual(DEFAULT_HIDDEN_NAV);
    expect(resolveHidden(null)).toEqual(DEFAULT_HIDDEN_NAV);
    expect(resolveHidden(undefined)).toContain('novel');
  });

  // 回归点：写成 `hidden?.length ? hidden : DEFAULT` 会让「手动打开小说」
  // 存下的空数组被默认值压回去，小说永远打不开
  test('空数组是用户明确要求全显示，不被默认值覆盖', () => {
    expect(resolveHidden([])).toEqual([]);
  });

  test('存了列表就按列表来', () => {
    expect(resolveHidden(['memo'])).toEqual(['memo']);
  });
});

describe('moveKey', () => {
  test('上移一位', () => {
    expect(moveKey(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
  });

  test('下移一位', () => {
    expect(moveKey(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b']);
  });

  test('顶到头再上移保持原样', () => {
    expect(moveKey(['a', 'b'], 'a', -1)).toEqual(['a', 'b']);
  });

  test('不存在的键保持原样', () => {
    expect(moveKey(['a', 'b'], 'zzz', 1)).toEqual(['a', 'b']);
  });

  test('不修改传入数组', () => {
    const original = ['a', 'b'];
    moveKey(original, 'a', 1);
    expect(original).toEqual(['a', 'b']);
  });
});
