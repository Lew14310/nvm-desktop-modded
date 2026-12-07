/**
 * 时间戳解析 / 换算 / 对比 / 代码生成。
 *
 * 时间点的「墙上时间」一律交给 Intl 按 IANA 时区算，不自己加偏移，
 * 这样夏令时和历史时区规则都是对的；只有用户显式选「手动偏移」时才走固定偏移。
 */

export interface ParsedTime {
  timestamp: number;
  /** 识别出来的格式名，i18n key 由调用方决定是否翻译 */
  kind:
    | 'seconds'
    | 'milliseconds'
    | 'now'
    | 'today'
    | 'yesterday'
    | 'datetime'
    | 'date'
    | 'native';
}

export interface TimeZoneOption {
  id: string;
  city: string;
  /** 展示用偏移，例如 GMT+8、GMT-3:30 */
  offset: string;
}

export const TIME_ZONES: TimeZoneOption[] = [
  { id: 'Pacific/Midway', city: '中途岛', offset: 'GMT-11' },
  { id: 'America/Adak', city: '阿达克', offset: 'GMT-10' },
  { id: 'Pacific/Honolulu', city: '夏威夷', offset: 'GMT-10' },
  { id: 'America/Anchorage', city: '安克雷奇', offset: 'GMT-9' },
  { id: 'America/Los_Angeles', city: '洛杉矶', offset: 'GMT-8' },
  { id: 'America/Denver', city: '丹佛', offset: 'GMT-7' },
  { id: 'America/Chicago', city: '芝加哥', offset: 'GMT-6' },
  { id: 'America/New_York', city: '纽约', offset: 'GMT-5' },
  { id: 'America/Halifax', city: '哈利法克斯', offset: 'GMT-4' },
  { id: 'America/Caracas', city: '加拉加斯', offset: 'GMT-4' },
  { id: 'America/Santiago', city: '圣地亚哥', offset: 'GMT-4' },
  { id: 'America/St_Johns', city: '圣约翰斯', offset: 'GMT-3:30' },
  {
    id: 'America/Argentina/Buenos_Aires',
    city: '布宜诺斯艾利斯',
    offset: 'GMT-3',
  },
  { id: 'America/Sao_Paulo', city: '圣保罗', offset: 'GMT-3' },
  { id: 'Atlantic/Azores', city: '亚速尔群岛', offset: 'GMT-1' },
  { id: 'Europe/London', city: '伦敦', offset: 'GMT+0' },
  { id: 'Europe/Berlin', city: '柏林', offset: 'GMT+1' },
  { id: 'Europe/Paris', city: '巴黎', offset: 'GMT+1' },
  { id: 'Europe/Athens', city: '雅典', offset: 'GMT+2' },
  { id: 'Europe/Istanbul', city: '伊斯坦布尔', offset: 'GMT+3' },
  { id: 'Europe/Moscow', city: '莫斯科', offset: 'GMT+3' },
  { id: 'Asia/Dubai', city: '迪拜', offset: 'GMT+4' },
  { id: 'Asia/Karachi', city: '卡拉奇', offset: 'GMT+5' },
  { id: 'Asia/Dhaka', city: '达卡', offset: 'GMT+6' },
  { id: 'Asia/Bangkok', city: '曼谷', offset: 'GMT+7' },
  { id: 'Asia/Shanghai', city: '北京', offset: 'GMT+8' },
  { id: 'Asia/Tokyo', city: '东京', offset: 'GMT+9' },
  { id: 'Australia/Sydney', city: '悉尼', offset: 'GMT+10' },
  { id: 'Pacific/Auckland', city: '奥克兰', offset: 'GMT+12' },
];

export const DEFAULT_TIME_ZONE =
  Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai';

export const timeZoneLabel = (zone: TimeZoneOption): string =>
  `${zone.city} (${zone.offset})`;

const pad = (value: number): string => String(value).padStart(2, '0');

/** 按 IANA 时区把一个时刻渲染成 `YYYY-MM-DD HH:mm:ss` */
export const formatInTimeZone = (date: Date, timeZone: string): string => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '00';
  const hour = pick('hour') === '24' ? '00' : pick('hour');
  return `${pick('year')}-${pick('month')}-${pick('day')} ${hour}:${pick('minute')}:${pick('second')}`;
};

/** 本地墙上时间 → `YYYY-MM-DD HH:mm:ss`（不受时区设置影响） */
export const formatLocal = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;

/** UTC 墙上时间 */
export const formatUtc = (date: Date): string =>
  `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;

/**
 * 把用户输入规整成 `YYYY-MM-DD HH:mm:ss` 再当作该时区的墙上时间去解析。
 *
 * 走的是「先算出该时区此刻的偏移，再用偏移倒推 UTC」这条路 —— 比拿字符串
 * 硬拼 `+08:00` 稳，因为偏移是从 Intl 里问出来的，夏令时自动就对。
 */
export const parseInTimeZone = (
  wall: string,
  timeZone: string,
): number | null => {
  const match =
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/.exec(
      wall.trim().replaceAll('/', '-').replace('T', ' '),
    );
  if (!match) return null;
  const [, year, month, day, hour = '0', minute = '0', second = '0'] = match;
  const naive = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
  );
  // 用该时刻的时区偏移校准：偏移本身依赖时刻，迭代两次足够收敛
  let timestamp = naive;
  for (let round = 0; round < 2; round += 1) {
    timestamp = naive - zoneOffsetMs(new Date(timestamp), timeZone);
  }
  return timestamp;
};

/** 指定时区在某一时刻的 UTC 偏移（毫秒，东为正） */
const zoneOffsetMs = (date: Date, timeZone: string): number => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value ?? '0');
  const asUtc = Date.UTC(
    pick('year'),
    pick('month') - 1,
    pick('day'),
    pick('hour'),
    pick('minute'),
    pick('second'),
  );
  // formatToParts 只有秒精度，抹掉毫秒再比
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
};

export const parseTime = (
  input: string,
  timeZone = DEFAULT_TIME_ZONE,
): ParsedTime => {
  const text = input.trim();
  if (!text) throw new Error('Time-Err-Empty');

  if (/^\d{10}$/.test(text))
    return { timestamp: Number(text) * 1000, kind: 'seconds' };
  if (/^\d{11,13}$/.test(text))
    return { timestamp: Number(text), kind: 'milliseconds' };

  const lowered = text.toLowerCase();
  const now = new Date();
  if (lowered === 'now') return { timestamp: now.getTime(), kind: 'now' };
  if (lowered === 'today') {
    return {
      timestamp: new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
      ).getTime(),
      kind: 'today',
    };
  }
  if (lowered === 'yesterday') {
    return {
      timestamp: new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - 1,
      ).getTime(),
      kind: 'yesterday',
    };
  }

  const zoned = parseInTimeZone(text, timeZone);
  if (zoned !== null) {
    return { timestamp: zoned, kind: /:/.test(text) ? 'datetime' : 'date' };
  }

  const native = new Date(text);
  if (!Number.isNaN(native.getTime()))
    return { timestamp: native.getTime(), kind: 'native' };
  throw new Error('Time-Err-Format');
};

export interface TimestampEntry {
  /** i18n key */
  key: string;
  value: string;
  /** 值后面附带的单位/时区说明 */
  suffix?: string;
}

export const relativeParts = (
  timestamp: number,
  now = Date.now(),
): { future: boolean; count: number; unit: string } => {
  const diff = Math.floor((timestamp - now) / 1000);
  const abs = Math.abs(diff);
  const units: [number, string][] = [
    [31_536_000, 'year'],
    [2_592_000, 'month'],
    [86_400, 'day'],
    [3600, 'hour'],
    [60, 'minute'],
    [1, 'second'],
  ];
  const [size, unit] = units.find(([candidate]) => abs >= candidate) ?? [
    1,
    'second',
  ];
  return { future: diff > 0, count: Math.floor(abs / size), unit };
};

export const timestampEntries = (
  timestamp: number,
  timeZone = DEFAULT_TIME_ZONE,
): TimestampEntry[] => {
  const date = new Date(timestamp);
  return [
    {
      key: 'Time-Out-Zone',
      value: formatInTimeZone(date, timeZone),
      suffix: timeZone,
    },
    {
      key: 'Time-Out-Seconds',
      value: Math.floor(timestamp / 1000).toString(),
      suffix: '',
    },
    { key: 'Time-Out-Millis', value: timestamp.toString(), suffix: '' },
    { key: 'Time-Out-Utc', value: formatUtc(date), suffix: 'UTC' },
    { key: 'Time-Out-Iso', value: date.toISOString(), suffix: '' },
    { key: 'Time-Out-Local', value: formatLocal(date), suffix: '' },
    {
      key: 'Time-Out-SystemZone',
      value: date.toLocaleString(),
      suffix: DEFAULT_TIME_ZONE,
    },
    { key: 'Time-Out-Rfc', value: date.toUTCString(), suffix: '' },
  ];
};

/* ------------------------------------------------------------------ */
/* 时间计算                                                            */
/* ------------------------------------------------------------------ */

export interface Duration {
  milliseconds: number;
  seconds: number;
  minutes: number;
  hours: number;
  days: number;
  /** 日历天数差（不看时刻） */
  calendarDays: number;
}

export const durationBetween = (from: number, to: number): Duration => {
  const milliseconds = to - from;
  const abs = Math.abs(milliseconds);
  const start = new Date(Math.min(from, to));
  const end = new Date(Math.max(from, to));
  const calendarDays = Math.round(
    (Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) -
      Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) /
      86_400_000,
  );
  return {
    milliseconds,
    seconds: Math.floor(abs / 1000),
    minutes: Math.floor(abs / 60_000),
    hours: Math.floor(abs / 3_600_000),
    days: Math.floor(abs / 86_400_000),
    calendarDays,
  };
};

export type TimeUnit = 'second' | 'minute' | 'hour' | 'day' | 'month' | 'year';

export const TIME_UNITS: TimeUnit[] = [
  'second',
  'minute',
  'hour',
  'day',
  'month',
  'year',
];

/** 时间加减；月和年按日历进位（1/31 加一个月得 2/28 这种顺延到月底） */
export const shiftTime = (
  timestamp: number,
  unit: TimeUnit,
  amount: number,
  direction: 1 | -1,
): number => {
  const date = new Date(timestamp);
  const delta = amount * direction;
  switch (unit) {
    case 'second': {
      return timestamp + delta * 1000;
    }
    case 'minute': {
      return timestamp + delta * 60_000;
    }
    case 'hour': {
      return timestamp + delta * 3_600_000;
    }
    case 'day': {
      return timestamp + delta * 86_400_000;
    }
    case 'month': {
      const target = new Date(timestamp);
      const day = target.getDate();
      target.setDate(1);
      target.setMonth(target.getMonth() + delta);
      const lastDay = new Date(
        target.getFullYear(),
        target.getMonth() + 1,
        0,
      ).getDate();
      target.setDate(Math.min(day, lastDay));
      return target.getTime();
    }
    case 'year': {
      const target = new Date(timestamp);
      const day = target.getDate();
      target.setDate(1);
      target.setFullYear(target.getFullYear() + delta);
      const lastDay = new Date(
        target.getFullYear(),
        target.getMonth() + 1,
        0,
      ).getDate();
      target.setDate(Math.min(day, lastDay));
      return target.getTime();
    }
    default: {
      return date.getTime();
    }
  }
};

/* ------------------------------------------------------------------ */
/* 批量转换                                                            */
/* ------------------------------------------------------------------ */

export interface BatchRow {
  input: string;
  timestamp: number | null;
  error: string | null;
}

export const batchParse = (
  text: string,
  timeZone = DEFAULT_TIME_ZONE,
): BatchRow[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      try {
        return {
          input: line,
          timestamp: parseTime(line, timeZone).timestamp,
          error: null,
        };
      } catch (error) {
        return {
          input: line,
          timestamp: null,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    });

/* ------------------------------------------------------------------ */
/* 代码生成                                                            */
/* ------------------------------------------------------------------ */

export const CODE_LANGUAGES = [
  'javascript',
  'python',
  'java',
  'go',
  'php',
  'sql',
] as const;
export type CodeLanguage = (typeof CODE_LANGUAGES)[number];

export const generateCode = (
  language: CodeLanguage,
  timestamp: number,
): string => {
  const seconds = Math.floor(timestamp / 1000);
  const iso = new Date(timestamp).toISOString();
  switch (language) {
    case 'javascript': {
      return `const date = new Date(${timestamp});\nconsole.log(date.toISOString());\n// ${iso}`;
    }
    case 'python': {
      return `import datetime\n\ntimestamp = ${seconds}\ndate = datetime.datetime.fromtimestamp(timestamp, datetime.UTC)\nprint(date.isoformat())\n# ${iso}`;
    }
    case 'java': {
      return `import java.time.Instant;\nimport java.time.ZoneId;\nimport java.time.format.DateTimeFormatter;\n\nInstant instant = Instant.ofEpochSecond(${seconds}L);\nString formatted = instant.atZone(ZoneId.systemDefault())\n    .format(DateTimeFormatter.ISO_LOCAL_DATE_TIME);\nSystem.out.println(formatted);`;
    }
    case 'go': {
      return `package main\n\nimport (\n\t"fmt"\n\t"time"\n)\n\nfunc main() {\n\tt := time.Unix(${seconds}, 0)\n\tfmt.Println(t.Format(time.RFC3339))\n\t// ${iso}\n}`;
    }
    case 'php': {
      return `<?php\n$timestamp = ${seconds};\n$date = new DateTime("@$timestamp");\necho $date->format("c");\n// ${iso}\n?>`;
    }
    case 'sql': {
      return `-- MySQL\nSELECT FROM_UNIXTIME(${seconds}) AS formatted_date;\n\n-- PostgreSQL\nSELECT to_timestamp(${seconds}) AS formatted_date;\n\n-- SQLite\nSELECT datetime(${seconds}, 'unixepoch') AS formatted_date;\n\n-- MongoDB（毫秒）\n// db.collection.find({ createdAt: { $gte: new Date(${timestamp}) } })`;
    }
    default: {
      return '';
    }
  }
};
