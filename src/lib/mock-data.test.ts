import { assert, describe, test } from 'vitest';

import {
  bytesLabel,
  formatOutput,
  generateField,
  generateRows,
  parseRule,
  type CustomField,
} from './mock-data.ts';

describe('parseRule', () => {
  test('字符串：单值当成固定长度', () => {
    const rule = parseRule('string', '8');
    assert.strictEqual(rule.ok, true);
    assert.strictEqual(rule.min, 8);
    assert.strictEqual(rule.max, 8);
  });

  test('字符串：范围与字符集后缀', () => {
    const rule = parseRule('string', '5-20@hex');
    assert.strictEqual(rule.ok, true);
    assert.strictEqual(rule.min, 5);
    assert.strictEqual(rule.max, 20);
    assert.strictEqual(rule.charset, '0123456789ABCDEF');
  });

  test('字符串：写成倒序也按区间处理', () => {
    const rule = parseRule('string', '20-5');
    assert.strictEqual(rule.min, 5);
    assert.strictEqual(rule.max, 20);
  });

  test('字符串：乱写就回落到默认 5-20', () => {
    const rule = parseRule('string', '长度10-20的随机字符串');
    assert.strictEqual(rule.ok, false);
    assert.strictEqual(rule.min, 5);
    assert.strictEqual(rule.max, 20);
  });

  test('数字：带小数位', () => {
    const rule = parseRule('number', '1.5-9.5:2');
    assert.strictEqual(rule.ok, true);
    assert.strictEqual(rule.min, 1.5);
    assert.strictEqual(rule.max, 9.5);
    assert.strictEqual(rule.decimals, 2);
  });

  test('布尔：0~1 的概率', () => {
    assert.strictEqual(parseRule('boolean', '0.3').min, 0.3);
    assert.strictEqual(parseRule('boolean', '2').ok, false);
  });

  test('日期：区间解析成时间戳，非法区间回落', () => {
    const rule = parseRule('date', '2024-01-01..2024-12-31');
    assert.strictEqual(rule.ok, true);
    assert.ok((rule.to ?? 0) > (rule.from ?? 0));

    const broken = parseRule('date', '2024-12-31..2024-01-01');
    assert.strictEqual(broken.ok, false);
    assert.ok(broken.from !== undefined && broken.to !== undefined);
  });

  test('数组：元素个数', () => {
    const rule = parseRule('array', '1-5');
    assert.strictEqual(rule.min, 1);
    assert.strictEqual(rule.max, 5);
  });

  test('枚举：用 | 分隔，空串不算规则', () => {
    const rule = parseRule('enum', '待支付|已支付| 已取消 ');
    assert.strictEqual(rule.ok, true);
    assert.deepStrictEqual(rule.choices, ['待支付', '已支付', '已取消']);

    assert.strictEqual(parseRule('enum', '  ').ok, false);
  });
});

describe('generateField', () => {
  test('取值范围符合字典定义', () => {
    for (let index = 0; index < 60; index += 1) {
      const age = generateField('age');
      assert.strictEqual(typeof age, 'number');
      assert.ok((age as number) >= 18 && (age as number) <= 65);

      const phone = generateField('phone') as string;
      assert.strictEqual(phone.length, 11);
      assert.match(phone, /^1[3-9]\d{9}$/);

      assert.match(generateField('color') as string, /^#[0-9A-F]{6}$/);
      assert.match(
        generateField('mac') as string,
        /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/,
      );
      assert.match(
        generateField('uuid') as string,
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      assert.strictEqual((generateField('token') as string).length, 32);
      assert.ok(['男', '女'].includes(generateField('gender') as string));
    }
  });
});

describe('generateRows', () => {
  test('自定义字段按规则生成，键名用字段名', () => {
    const customs: CustomField[] = [
      { name: 'code', type: 'string', rule: '4@digits' },
      { name: 'level', type: 'enum', rule: 'A|B' },
    ];
    const rows = generateRows({ count: 5, fields: ['name'], customs });
    assert.strictEqual(rows.length, 5);
    for (const row of rows) {
      assert.match(row.code as string, /^\d{4}$/);
      assert.ok(['A', 'B'].includes(row.level as string));
      assert.strictEqual(typeof row.name, 'string');
    }
  });

  test('数量被夹在 0~1000', () => {
    assert.strictEqual(
      generateRows({ count: -3, fields: ['age'], customs: [] }).length,
      0,
    );
    assert.strictEqual(
      generateRows({ count: 5000, fields: ['age'], customs: [] }).length,
      1000,
    );
  });

  test('什么都没选就产出空对象', () => {
    const [row] = generateRows({ count: 1, fields: [], customs: [] });
    assert.deepStrictEqual(row, {});
  });
});

describe('formatOutput', () => {
  const rows = [
    { name: '张三', note: 'a,b', quote: 'say "hi"' },
    { name: "O'Brien", note: 'plain', quote: 'x' },
  ];

  test('JSON', () => {
    const text = formatOutput(rows, 'json');
    assert.strictEqual(JSON.parse(text)[0].name, '张三');
  });

  test('CSV：逗号和引号都转义', () => {
    const lines = formatOutput(rows, 'csv').split('\n');
    assert.strictEqual(lines[0], 'name,note,quote');
    assert.strictEqual(lines[1], '张三,"a,b","say ""hi"""');
  });

  test('SQL：表结构 + 单引号转义', () => {
    const text = formatOutput(rows, 'sql');
    assert.ok(text.startsWith('-- 表结构\nCREATE TABLE fake_data ('));
    assert.ok(
      text.includes(
        "INSERT INTO fake_data (name, note, quote) VALUES ('O''Brien', 'plain', 'x');",
      ),
    );
  });

  test('XML：转义 & < > 引号', () => {
    const text = formatOutput([{ tag: '<a & b>' }], 'xml');
    assert.ok(text.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
    assert.ok(text.includes('<tag>&lt;a &amp; b&gt;</tag>'));
  });

  test('空结果返回空串', () => {
    assert.strictEqual(formatOutput([], 'csv'), '');
    assert.strictEqual(formatOutput([], 'sql'), '');
    assert.strictEqual(formatOutput([], 'xml'), '');
  });
});

test('bytesLabel 按 1024 进位', () => {
  assert.strictEqual(bytesLabel(''), '0 B');
  assert.strictEqual(bytesLabel('abc'), '3.00 B');
  assert.strictEqual(bytesLabel('a'.repeat(1024)), '1.00 KB');
});
