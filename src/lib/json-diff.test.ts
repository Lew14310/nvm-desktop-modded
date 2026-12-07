import { assert, describe, test } from 'vitest';

import {
  compareJsonValues,
  compareTextLines,
  jsonErrorPosition,
  matchesPath,
  pointerSegment,
  previewValue,
  renderJsonLines,
  splitLines,
} from './json-diff.ts';

describe('compareJsonValues', () => {
  test('相等返回空数组', () => {
    assert.deepStrictEqual(compareJsonValues({ a: 1 }, { a: 1 }), []);
    assert.deepStrictEqual(compareJsonValues(null, null), []);
  });

  test('基本类型不同就整块 replace，根路径是空串', () => {
    assert.deepStrictEqual(compareJsonValues(1, 2), [
      { op: 'replace', path: '', value: 2 },
    ]);
  });

  test('对象：新增 / 删除 / 修改', () => {
    const diff = compareJsonValues({ a: 1, b: 2 }, { a: 1, b: 3, c: 4 });
    assert.deepStrictEqual(diff, [
      { op: 'replace', path: '/b', value: 3 },
      { op: 'add', path: '/c', value: 4 },
    ]);

    const removed = compareJsonValues({ a: 1, gone: true }, { a: 1 });
    assert.deepStrictEqual(removed, [{ op: 'remove', path: '/gone' }]);
  });

  test('数组按下标递归，长度不同按替换处理', () => {
    const diff = compareJsonValues({ list: [1, 2, 3] }, { list: [1, 9, 3] });
    assert.deepStrictEqual(diff, [
      { op: 'replace', path: '/list/1', value: 9 },
    ]);

    const grown = compareJsonValues({ list: [1] }, { list: [1, 2] });
    assert.deepStrictEqual(grown, [{ op: 'add', path: '/list/1', value: 2 }]);
  });

  test('容器换成标量时整块 replace', () => {
    assert.deepStrictEqual(compareJsonValues({ a: { b: 1 } }, { a: 'x' }), [
      { op: 'replace', path: '/a', value: 'x' },
    ]);
  });

  test('JSON Pointer 转义 ~ 和 /', () => {
    const diff = compareJsonValues(
      { 'a/b': 1, 'c~d': 2 },
      { 'a/b': 9, 'c~d': 2 },
    );
    assert.deepStrictEqual(diff, [{ op: 'replace', path: '/a~1b', value: 9 }]);
    assert.strictEqual(pointerSegment('c~d'), 'c~0d');
  });
});

describe('compareTextLines', () => {
  test('完全一致', () => {
    const result = compareTextLines('a\nb\nc', 'a\nb\nc');
    assert.strictEqual(result.isDifferent, false);
    assert.deepStrictEqual(result.leftChanged, []);
    assert.deepStrictEqual(result.rightChanged, []);
  });

  test('改一行：两侧各标一行', () => {
    const result = compareTextLines('a\nb\nc', 'a\nX\nc');
    assert.deepStrictEqual(result.leftChanged, [1]);
    assert.deepStrictEqual(result.rightChanged, [1]);
    assert.strictEqual(result.changeCount, 1);
    assert.strictEqual(result.algorithm, 'lcs');
  });

  test('只加一行：右侧多标一行，左侧不动', () => {
    const result = compareTextLines('a\nc', 'a\nb\nc');
    assert.deepStrictEqual(result.leftChanged, []);
    assert.deepStrictEqual(result.rightChanged, [1]);
  });

  test('公共前后缀不参与 LCS，行号仍按原文计', () => {
    const result = compareTextLines('keep\nold\ntail', 'keep\nnew\ntail');
    assert.deepStrictEqual(result.leftChanged, [1]);
    assert.deepStrictEqual(result.rightChanged, [1]);
  });

  test('CRLF 不影响行数', () => {
    assert.deepStrictEqual(splitLines('a\r\nb\rc'), ['a', 'b', 'c']);
    const result = compareTextLines('a\r\nb', 'a\nb');
    assert.strictEqual(result.isDifferent, false);
  });

  test('内容过大时退化为按位置比较', () => {
    const left = Array.from({ length: 600 }, (_, index) => `L${index}`).join(
      '\n',
    );
    const right = Array.from({ length: 600 }, (_, index) => `R${index}`).join(
      '\n',
    );
    const result = compareTextLines(left, right);
    assert.strictEqual(result.algorithm, 'position');
    assert.strictEqual(result.leftChanged.length, 600);
    assert.strictEqual(result.rightChanged.length, 600);
  });
});

describe('renderJsonLines', () => {
  // 契约：`text` 不含缩进，缩进由 UI 按 `depth` 负责
  test('叶子、容器、逗号与路径', () => {
    const lines = renderJsonLines({ a: 1, b: [2, 3], c: {} });
    const texts = lines.map((line) => line.text);
    assert.deepStrictEqual(texts, [
      '{',
      '"a": 1,',
      '"b": [',
      '2,',
      '3',
      '],',
      '"c": {}',
      '}',
    ]);
    const paths = lines.map((line) => line.path);
    assert.deepStrictEqual(paths, [
      '',
      '/a',
      '/b',
      '/b/0',
      '/b/1',
      '/b',
      '/c',
      '',
    ]);
  });

  test('缩进层级', () => {
    const lines = renderJsonLines({ a: { b: 1 } });
    assert.deepStrictEqual(
      lines.map((line) => line.depth),
      [0, 1, 2, 1, 0],
    );
  });

  test('数组根、空数组与 null 值', () => {
    assert.deepStrictEqual(
      renderJsonLines([]).map((line) => line.text),
      ['[]'],
    );
    assert.deepStrictEqual(
      renderJsonLines([null]).map((line) => line.text),
      ['[', 'null', ']'],
    );
  });

  test('字符串里的特殊字符按 JSON 规则转义', () => {
    const [line] = renderJsonLines({ a: 'x"\n' }).slice(1, 2);
    assert.strictEqual(line.text, '"a": "x\\"\\n"');
  });
});

describe('matchesPath', () => {
  test('自身或祖先命中都算改动', () => {
    const paths = new Set(['/b']);
    assert.strictEqual(matchesPath(paths, '/b'), true);
    assert.strictEqual(matchesPath(paths, '/b/0/x'), true);
    assert.strictEqual(matchesPath(paths, '/bb'), false);
    assert.strictEqual(matchesPath(paths, ''), false);
  });

  test('根路径命中影响所有行', () => {
    assert.strictEqual(matchesPath(new Set(['']), '/deep/path'), true);
  });
});

test('previewValue 超过 180 字截断', () => {
  assert.strictEqual(previewValue('abc'), 'abc');
  assert.strictEqual(previewValue({ a: 1 }), '{"a":1}');
  const long = previewValue('x'.repeat(400));
  assert.strictEqual(long.length, 180);
  assert.ok(long.endsWith('...'));
});

test('jsonErrorPosition 从报错里抠出位置', () => {
  const text = '{\n  a: 1\n}';
  let caught: unknown;
  try {
    JSON.parse(text);
  } catch (error) {
    caught = error;
  }
  const position = jsonErrorPosition(text, caught);
  assert.ok(position !== null);
  assert.ok(position.line >= 1 && position.column >= 1);
});
