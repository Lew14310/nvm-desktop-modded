/** 运行时长的单位文案；英文/波兰文可带尾随空格，拼接后统一去尾空白 */
export interface UptimeUnits {
  month: string;
  day: string;
  hour: string;
  minute: string;
  second: string;
}

const ZH_UNITS: UptimeUnits = {
  month: '月',
  day: '天',
  hour: '小时',
  minute: '分',
  second: '秒',
};

const MONTH_SECONDS = 30 * 86400;

/**
 * 把毫秒运行时长格式化为「月天时分秒」：从最大的非零单位开始展示，
 * 一直保留到秒（中间为 0 的单位不省略），例如 1小时0分20秒 / 2天3小时4分5秒。
 */
export function formatUptime(
  elapsedMs: number,
  units: UptimeUnits = ZH_UNITS,
): string {
  const total = Math.max(0, Math.floor(elapsedMs / 1000));
  const parts: [number, string][] = [
    [Math.floor(total / MONTH_SECONDS), units.month],
    [Math.floor((total % MONTH_SECONDS) / 86400), units.day],
    [Math.floor((total % 86400) / 3600), units.hour],
    [Math.floor((total % 3600) / 60), units.minute],
    [total % 60, units.second],
  ];
  const first = parts.findIndex(([value]) => value > 0);
  if (first === -1) return `0${units.second}`;
  return parts
    .slice(first)
    .map(([value, unit]) => `${value}${unit}`)
    .join('')
    .trimEnd();
}
