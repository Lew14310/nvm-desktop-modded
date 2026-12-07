import { describe, expect, it } from 'vitest';

import {
  DEFAULT_TIME_ZONE,
  TIME_ZONES,
  batchParse,
  durationBetween,
  formatInTimeZone,
  formatUtc,
  generateCode,
  parseInTimeZone,
  parseTime,
  relativeParts,
  shiftTime,
  timeZoneLabel,
  timestampEntries,
} from './datetime-tool';

const ZONE = 'Asia/Shanghai';

describe('parseTime', () => {
  it('10 位当秒级时间戳', () => {
    expect(parseTime('1700000000', ZONE)).toEqual({
      timestamp: 1_700_000_000_000,
      kind: 'seconds',
    });
  });

  it('11-13 位当毫秒级时间戳', () => {
    expect(parseTime('1700000000000', ZONE).kind).toBe('milliseconds');
    expect(parseTime('17000000000', ZONE).timestamp).toBe(17_000_000_000);
  });

  it('now / today / yesterday 走关键字', () => {
    expect(parseTime('NOW', ZONE).kind).toBe('now');
    expect(parseTime('today', ZONE).kind).toBe('today');
    expect(parseTime('yesterday', ZONE).kind).toBe('yesterday');
  });

  it('today 落在当地零点', () => {
    const { timestamp } = parseTime('today', ZONE);
    expect(formatInTimeZone(new Date(timestamp), ZONE).slice(11)).toBe(
      '00:00:00',
    );
  });

  it('日期字符串按指定时区解释', () => {
    const { timestamp, kind } = parseTime('2026-01-01 00:00:00', ZONE);
    expect(kind).toBe('datetime');
    expect(timestamp).toBe(Date.UTC(2025, 11, 31, 16, 0, 0));
  });

  it('只给日期时按当地零点算', () => {
    expect(parseTime('2026/01/01', ZONE).timestamp).toBe(
      Date.UTC(2025, 11, 31, 16, 0, 0),
    );
    expect(parseTime('2026-1-1', ZONE).kind).toBe('date');
  });

  it('没时区概念的标准格式也能认', () => {
    const parsed = parseTime('2026-01-01T00:00:00Z', ZONE);
    expect(parsed.timestamp).toBe(Date.UTC(2026, 0, 1));
  });

  it('空输入与乱码都报错', () => {
    expect(() => parseTime('   ', ZONE)).toThrow(/Time-Err-Empty/);
    expect(() => parseTime('不是时间', ZONE)).toThrow(/Time-Err-Format/);
  });
});

describe('时区换算', () => {
  it('同一时刻在不同时区的墙上时间相差 8 小时', () => {
    const stamp = Date.UTC(2026, 0, 1, 0, 0, 0);
    expect(formatInTimeZone(new Date(stamp), 'UTC')).toBe(
      '2026-01-01 00:00:00',
    );
    expect(formatInTimeZone(new Date(stamp), ZONE)).toBe('2026-01-01 08:00:00');
  });

  it('解析与格式化互逆', () => {
    const text = '2026-03-15 21:30:05';
    const stamp = parseInTimeZone(text, 'Europe/Berlin');
    expect(stamp).not.toBeNull();
    expect(formatInTimeZone(new Date(stamp as number), 'Europe/Berlin')).toBe(
      text,
    );
  });

  it('夏令时期间柏林比 UTC 早两小时', () => {
    const stamp = parseInTimeZone('2026-07-01 12:00:00', 'Europe/Berlin');
    expect(new Date(stamp as number).toISOString()).toBe(
      '2026-07-01T10:00:00.000Z',
    );
  });

  it('格式不对返回 null', () => {
    expect(parseInTimeZone('2026-13', ZONE)).toBeNull();
  });

  it('时区表里的每个 zone 都是合法 IANA 名', () => {
    for (const zone of TIME_ZONES) {
      expect(() => formatInTimeZone(new Date(), zone.id)).not.toThrow();
      expect(timeZoneLabel(zone)).toContain(zone.offset);
    }
  });
});

describe('timestampEntries', () => {
  it('给出八种表示法', () => {
    const entries = timestampEntries(1_700_000_000_000, ZONE);
    expect(entries).toHaveLength(8);
    expect(entries[0].key).toBe('Time-Out-Zone');
    expect(entries[1].value).toBe('1700000000');
    expect(entries[2].value).toBe('1700000000000');
    expect(entries[3].value).toBe(formatUtc(new Date(1_700_000_000_000)));
  });
});

describe('durationBetween', () => {
  it('算出各单位的差值', () => {
    const from = Date.UTC(2026, 0, 1, 0, 0, 0);
    const to = Date.UTC(2026, 0, 3, 5, 30, 30);
    const diff = durationBetween(from, to);
    expect(diff.milliseconds).toBe(to - from);
    expect(diff.days).toBe(2);
    expect(diff.hours).toBe(53);
    expect(diff.calendarDays).toBe(2);
  });

  it('反向也返回绝对值', () => {
    const diff = durationBetween(1000, 0);
    expect(diff.milliseconds).toBe(-1000);
    expect(diff.seconds).toBe(1);
  });
});

describe('shiftTime', () => {
  it('月加一遇到月末取当月最后一天', () => {
    const base = parseInTimeZone('2024-01-31 10:00:00', ZONE) as number;
    const next = shiftTime(base, 'month', 1, 1);
    expect(formatInTimeZone(new Date(next), ZONE)).toBe('2024-02-29 10:00:00');
  });

  it('年加一遇到 2/29 落到 2/28', () => {
    const base = parseInTimeZone('2024-02-29 08:00:00', ZONE) as number;
    expect(
      formatInTimeZone(new Date(shiftTime(base, 'year', 1, 1)), ZONE),
    ).toBe('2025-02-28 08:00:00');
  });

  it('天与小时就是毫秒加减', () => {
    const base = Date.UTC(2026, 0, 1);
    expect(shiftTime(base, 'day', 2, 1) - base).toBe(2 * 86_400_000);
    expect(shiftTime(base, 'hour', 3, -1) - base).toBe(-3 * 3_600_000);
  });
});

describe('batchParse', () => {
  it('逐行解析，坏行单独标记', () => {
    const rows = batchParse('1700000000\n2026-01-01\n乱码\n', ZONE);
    expect(rows).toHaveLength(3);
    expect(rows[0].timestamp).toBe(1_700_000_000_000);
    expect(rows[1].timestamp).toBe(Date.UTC(2025, 11, 31, 16));
    expect(rows[2].error).toMatch(/Time-Err-Format/);
  });

  it('空行被忽略', () => {
    expect(batchParse('\n\n1\n')).toHaveLength(1);
  });
});

describe('generateCode', () => {
  it('六种语言都带上时间戳', () => {
    const stamp = 1_700_000_000_000;
    for (const language of [
      'javascript',
      'python',
      'java',
      'go',
      'php',
      'sql',
    ] as const) {
      const code = generateCode(language, stamp);
      expect(code).toContain('1700000000');
    }
  });

  it('SQLite 用单引号包 unixepoch', () => {
    expect(generateCode('sql', 1_700_000_000_000)).toContain("'unixepoch'");
  });
});

describe('relativeParts', () => {
  it('按最大单位归约', () => {
    const now = 1_700_000_000_000;
    expect(relativeParts(now - 30_000, now)).toEqual({
      future: false,
      count: 30,
      unit: 'second',
    });
    expect(relativeParts(now - 7_200_000, now)).toEqual({
      future: false,
      count: 2,
      unit: 'hour',
    });
    expect(relativeParts(now + 90_000_000, now)).toEqual({
      future: true,
      count: 1,
      unit: 'day',
    });
  });
});

describe('默认时区', () => {
  it('拿到的是一段非空 IANA 名', () => {
    expect(DEFAULT_TIME_ZONE.length).toBeGreaterThan(0);
    expect(() => formatInTimeZone(new Date(), DEFAULT_TIME_ZONE)).not.toThrow();
  });
});
