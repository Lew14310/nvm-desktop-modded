import { describe, expect, it } from 'vitest';

import { formatUptime } from './ide-uptime';

describe('formatUptime', () => {
  it('starts from seconds', () => {
    expect(formatUptime(0)).toBe('0秒');
    expect(formatUptime(999)).toBe('0秒');
    expect(formatUptime(1000)).toBe('1秒');
    expect(formatUptime(59000)).toBe('59秒');
  });

  it('drops leading zero units but keeps inner zeros', () => {
    expect(formatUptime(60_000)).toBe('1分0秒');
    expect(formatUptime((3600 + 10 * 60 + 20) * 1000)).toBe('1小时10分20秒');
    expect(formatUptime((3600 + 20) * 1000)).toBe('1小时0分20秒');
  });

  it('shows days and months only when reached', () => {
    expect(formatUptime((86400 + 5) * 1000)).toBe('1天0小时0分5秒');
    expect(
      formatUptime((30 * 86400 + 2 * 86400 + 3 * 3600 + 4 * 60 + 5) * 1000),
    ).toBe('1月2天3小时4分5秒');
  });

  it('supports localized units with trailing spaces', () => {
    const units = {
      month: 'mo ',
      day: 'd ',
      hour: 'h ',
      minute: 'm ',
      second: 's',
    };
    expect(formatUptime((3600 + 10 * 60 + 20) * 1000, units)).toBe(
      '1h 10m 20s',
    );
  });
});
