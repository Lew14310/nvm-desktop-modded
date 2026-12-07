import { describe, expect, it } from 'vitest';

import {
  activePairs,
  blankRow,
  bodyKind,
  buildUrl,
  createRow,
  formatBytes,
  formatDuration,
  headerValue,
  isJsonText,
  methodHasBody,
  paramsFromJson,
  paramsToJson,
  prettyJson,
  resolveUrl,
  sortHeaders,
  splitUrl,
  statusTone,
} from './postman';

describe('splitUrl', () => {
  it('拆 base / query / hash', () => {
    expect(splitUrl('https://a.com/p?x=1&y=2#top')).toEqual({
      base: 'https://a.com/p',
      params: [
        ['x', '1'],
        ['y', '2'],
      ],
      hash: '#top',
    });
  });

  it('没有 query 也能拆', () => {
    expect(splitUrl('https://a.com/p#h')).toEqual({
      base: 'https://a.com/p',
      params: [],
      hash: '#h',
    });
  });

  it('没有协议也照拆，协议留到发送时补', () => {
    expect(splitUrl('a.com/p?x=1')).toEqual({
      base: 'a.com/p',
      params: [['x', '1']],
      hash: '',
    });
  });

  it('重复 key 全部保留', () => {
    expect(splitUrl('https://a.com?tag=a&tag=b').params).toEqual([
      ['tag', 'a'],
      ['tag', 'b'],
    ]);
  });

  it('值里的编码解回来，+ 当空格', () => {
    expect(splitUrl('https://a.com?q=%E4%B8%AD%E6%96%87&s=a+b').params).toEqual(
      [
        ['q', '中文'],
        ['s', 'a b'],
      ],
    );
  });

  it('只有 key 没有等号也认', () => {
    expect(splitUrl('https://a.com?flag').params).toEqual([['flag', '']]);
  });

  it('坏的百分号转义不炸，原样留着', () => {
    expect(splitUrl('https://a.com?q=%E4%B8').params).toEqual([
      ['q', '%E4%B8'],
    ]);
  });
});

describe('buildUrl', () => {
  it('把参数拼回去并编码', () => {
    expect(
      buildUrl('https://a.com/p', [
        createRow('q', '中文'),
        createRow('n', '1'),
      ]),
    ).toBe('https://a.com/p?q=%E4%B8%AD%E6%96%87&n=1');
  });

  it('base 里已经有问号就改用 &', () => {
    expect(buildUrl('https://a.com/p?raw=1', [createRow('n', '1')])).toBe(
      'https://a.com/p?raw=1&n=1',
    );
  });

  it('带 hash 时 hash 留在最后', () => {
    expect(buildUrl('https://a.com/p', [createRow('n', '1')], '#x')).toBe(
      'https://a.com/p?n=1#x',
    );
  });

  it('一个有效参数都没有就去掉问号', () => {
    expect(buildUrl('https://a.com/p', [], '#x')).toBe('https://a.com/p#x');
    expect(buildUrl('https://a.com/p', [createRow('', '1')])).toBe(
      'https://a.com/p',
    );
  });

  it('未勾选的行不参与拼接', () => {
    expect(buildUrl('https://a.com/p', [createRow('n', '1', false)])).toBe(
      'https://a.com/p',
    );
  });

  it('拆完再拼是同一份数据', () => {
    const raw = 'https://a.com/p?x=1&y=%E4%B8%AD%E6%96%87';
    const parts = splitUrl(raw);
    const rows = parts.params.map(([key, value]) => createRow(key, value));
    expect(buildUrl(parts.base, rows, parts.hash)).toBe(raw);
  });
});

describe('activePairs', () => {
  it('丢掉未勾选和空 key', () => {
    const rows = [
      createRow('a', '1'),
      createRow('b', '2', false),
      createRow('   ', '3'),
      createRow('c', ''),
    ];
    expect(activePairs(rows)).toEqual([
      ['a', '1'],
      ['c', ''],
    ]);
  });

  it('key 两侧空格会被修掉', () => {
    expect(activePairs([createRow('  a  ', '1')])).toEqual([['a', '1']]);
  });
});

describe('blankRow', () => {
  it('末尾已经有空行就不再加', () => {
    const rows = [createRow('a', '1'), createRow()];
    expect(blankRow(rows)).toBe(rows);
  });

  it('末尾不是空行就补一行', () => {
    const rows = [createRow('a', '1')];
    const next = blankRow(rows);
    expect(next).toHaveLength(2);
    expect(next.at(-1)?.key).toBe('');
  });
});

describe('paramsToJson / paramsFromJson', () => {
  it('表格转 JSON 对象文本', () => {
    const text = paramsToJson([createRow('a', '1'), createRow('b', '2')]);
    expect(JSON.parse(text)).toEqual({ a: '1', b: '2' });
  });

  it('空 key 不进 JSON', () => {
    expect(JSON.parse(paramsToJson([createRow('', '1')]))).toEqual({});
  });

  it('JSON 转回表格并补一个空行', () => {
    const parsed = paramsFromJson('{"a":"1","b":2}');
    expect(parsed.error).toBeNull();
    expect(parsed.rows.slice(0, 2).map((row) => [row.key, row.value])).toEqual([
      ['a', '1'],
      ['b', '2'],
    ]);
    expect(parsed.rows.at(-1)?.key).toBe('');
  });

  it('嵌套值按 JSON 字符串塞回去', () => {
    const parsed = paramsFromJson('{"a":{"b":1}}');
    expect(parsed.rows[0]).toMatchObject({ key: 'a', value: '{"b":1}' });
  });

  it('语法错误报 key，不是吞掉', () => {
    expect(paramsFromJson('{a:1}').error).toBe('Post-Err-Json');
  });

  it('数组和标量都拒掉', () => {
    expect(paramsFromJson('[1,2]').error).toBe('Post-Err-JsonObject');
    expect(paramsFromJson('"x"').error).toBe('Post-Err-JsonObject');
    expect(paramsFromJson('null').error).toBe('Post-Err-JsonObject');
  });

  it('空文本就是空表', () => {
    expect(paramsFromJson('   ')).toEqual({ rows: [], error: null });
  });
});

describe('prettyJson', () => {
  it('能解析就美化', () => {
    expect(prettyJson('{"a":1}')).toBe('{\n  "a": 1\n}');
  });

  it('不是 JSON 就原样还回去', () => {
    expect(prettyJson('hello')).toBe('hello');
    expect(prettyJson('')).toBe('');
  });
});

describe('isJsonText', () => {
  it('只认对象和数组开头', () => {
    expect(isJsonText('{"a":1}')).toBe(true);
    expect(isJsonText('[1]')).toBe(true);
    expect(isJsonText('123')).toBe(false);
    expect(isJsonText('{a:1}')).toBe(false);
    expect(isJsonText('')).toBe(false);
  });
});

describe('sortHeaders', () => {
  const headers: [string, string][] = [
    ['x-b', '1'],
    ['content-type', 'json'],
    ['a-key', '2'],
  ];

  it('原始顺序直接返回同一引用', () => {
    expect(sortHeaders(headers, 'none')).toBe(headers);
  });

  it('升序 / 降序按 key 排', () => {
    expect(sortHeaders(headers, 'asc').map(([key]) => key)).toEqual([
      'a-key',
      'content-type',
      'x-b',
    ]);
    expect(sortHeaders(headers, 'desc').map(([key]) => key)).toEqual([
      'x-b',
      'content-type',
      'a-key',
    ]);
  });

  it('排序不改原数组', () => {
    sortHeaders(headers, 'asc');
    expect(headers[0][0]).toBe('x-b');
  });
});

describe('formatBytes / formatDuration', () => {
  it('按量级换单位', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.00 MB');
  });

  it('非法数值给占位符', () => {
    expect(formatBytes(Number.NaN)).toBe('—');
    expect(formatBytes(-1)).toBe('—');
  });

  it('超过一秒换秒', () => {
    expect(formatDuration(45)).toBe('45 ms');
    expect(formatDuration(1500)).toBe('1.50 s');
    expect(formatDuration(Number.NaN)).toBe('—');
  });
});

describe('statusTone', () => {
  it('按段分级', () => {
    expect(statusTone(101)).toBe('info');
    expect(statusTone(200)).toBe('success');
    expect(statusTone(204)).toBe('success');
    expect(statusTone(304)).toBe('redirect');
    expect(statusTone(404)).toBe('client');
    expect(statusTone(503)).toBe('server');
  });
});

describe('bodyKind', () => {
  it('先看 content-type', () => {
    expect(bodyKind('application/json; charset=utf-8', '')).toBe('JSON');
    expect(bodyKind('text/html', '')).toBe('HTML');
    expect(bodyKind('application/xml', '')).toBe('XML');
    expect(bodyKind('text/plain', '')).toBe('TEXT');
  });

  it('content-type 没写就看内容长相', () => {
    expect(bodyKind('', '{"a":1}')).toBe('JSON');
    expect(bodyKind('', 'plain')).toBe('TEXT');
  });
});

describe('headerValue', () => {
  it('忽略大小写找 header', () => {
    const headers: [string, string][] = [['Content-Type', 'text/html']];
    expect(headerValue(headers, 'content-type')).toBe('text/html');
    expect(headerValue(headers, 'x-none')).toBe('');
  });
});

describe('resolveUrl', () => {
  it('没有协议就补 http://', () => {
    expect(resolveUrl('a.com/p?x=1', [createRow('x', '1')])).toBe(
      'http://a.com/p?x=1',
    );
  });

  it('参数表优先于 URL 里原有的查询串', () => {
    expect(
      resolveUrl('https://a.com/p?x=1', [
        createRow('x', '2'),
        createRow('y', '3'),
      ]),
    ).toBe('https://a.com/p?x=2&y=3');
  });

  it('空地址返回空串', () => {
    expect(resolveUrl('   ', [])).toBe('');
  });

  it('保留 hash', () => {
    expect(resolveUrl('https://a.com/p#h', [])).toBe('https://a.com/p#h');
  });

  it('已经带协议的不重复补', () => {
    expect(resolveUrl('https://a.com/p', [])).toBe('https://a.com/p');
  });
});

describe('methodHasBody', () => {
  it('只有写类方法带请求体', () => {
    expect(methodHasBody('POST')).toBe(true);
    expect(methodHasBody('PUT')).toBe(true);
    expect(methodHasBody('PATCH')).toBe(true);
    expect(methodHasBody('DELETE')).toBe(true);
    expect(methodHasBody('GET')).toBe(false);
    expect(methodHasBody('HEAD')).toBe(false);
    expect(methodHasBody('OPTIONS')).toBe(false);
  });
});
