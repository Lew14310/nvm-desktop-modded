/**
 * 公历 / 农历 / 节气 / 节假日 / 宜忌 统一入口。
 *
 * 真正的历法计算来自 vendor/lunar.js（lunar-javascript v1.7.9，MIT），
 * 这里只做中文展示口径的归一化：月份叫法、节日简称、节假日标注和倒计时。
 */
import lunar from './vendor/lunar.js';

const { Solar, HolidayUtil } = lunar;

export type CalendarCellKind = 'festival' | 'jieqi' | 'lunar';

export interface CalendarHoliday {
  /** 假期名（已简称，如 元旦 / 春节） */
  name: string;
  /** 调休上班日 */
  work: boolean;
  /** 假期起始日期 YYYY-MM-DD */
  target: string;
}

export interface CalendarDayInfo {
  year: number;
  month: number;
  day: number;
  key: string;
  /** 0=周一 … 6=周日 */
  weekday: number;
  lunarMonthText: string;
  lunarDayText: string;
  /** 如「十一月十三」 */
  lunarLabel: string;
  /** 格子第二行：节日 / 节气 / 农历日 */
  cellText: string;
  cellKind: CalendarCellKind;
  ganZhi: string;
  shengXiao: string;
  yi: string[];
  ji: string[];
  holiday: CalendarHoliday | null;
}

export interface CalendarGridCell extends CalendarDayInfo {
  inMonth: boolean;
}

export interface HolidayRange {
  name: string;
  startKey: string;
  endKey: string;
  year: number;
  month: number;
  day: number;
  /** 假期天数 */
  days: number;
}

export interface FestivalCountdown {
  name: string;
  year: number;
  key: string;
  /** 距目标日期的天数，0 表示今天就是该节日 */
  days: number;
}

const LUNAR_MONTHS = [
  '正月',
  '二月',
  '三月',
  '四月',
  '五月',
  '六月',
  '七月',
  '八月',
  '九月',
  '十月',
  '十一月',
  '十二月',
];

const FESTIVAL_SHORT: Record<string, string> = {
  元旦节: '元旦',
  万圣节前夜: '万圣夜',
  国庆节: '国庆',
  元宵节: '元宵',
  龙头节: '龙抬头',
  端午节: '端午',
  七夕节: '七夕',
  中秋节: '中秋',
  重阳节: '重阳',
  腊八节: '腊八',
};

const HOLIDAY_SHORT: Record<string, string> = {
  元旦节: '元旦',
  清明节: '清明',
  端午节: '端午',
  中秋节: '中秋',
  国庆节: '国庆',
};

const shortFestival = (name: string): string => FESTIVAL_SHORT[name] ?? name;
const shortHoliday = (name: string): string => HOLIDAY_SHORT[name] ?? name;

const pad2 = (value: number): string => String(value).padStart(2, '0');

/** 生成 YYYY-MM-DD 键 */
export const toDayKey = (year: number, month: number, day: number): string =>
  `${year}-${pad2(month)}-${pad2(day)}`;

/** 拆解 YYYY-MM-DD 键 */
export const parseDayKey = (
  key: string,
): { year: number; month: number; day: number } => {
  const [year, month, day] = key.split('-').map(Number);
  return { year, month, day };
};

/** 今天的年月日（本地时区） */
export const getTodayParts = (): {
  year: number;
  month: number;
  day: number;
} => {
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };
};

const dayCache = new Map<string, CalendarDayInfo>();

/** 某一天的全部展示信息（带缓存） */
export function getCalendarDay(
  year: number,
  month: number,
  day: number,
): CalendarDayInfo {
  const key = toDayKey(year, month, day);
  const cached = dayCache.get(key);
  if (cached) return cached;

  const solar = Solar.fromYmd(year, month, day);
  const lunarDay = solar.getLunar();

  const rawMonth = lunarDay.getMonth();
  const lunarIsLeap = rawMonth < 0;
  const lunarMonth = Math.abs(rawMonth);
  const lunarMonthText = `${lunarIsLeap ? '闰' : ''}${LUNAR_MONTHS[lunarMonth - 1] ?? `${lunarMonth}月`}`;
  const lunarDayText = lunarDay.getDayInChinese();
  const lunarLabel = `${lunarMonthText}${lunarDayText}`;

  const jieQi = lunarDay.getJieQi();
  const festivals = [...solar.getFestivals(), ...lunarDay.getFestivals()].map(
    shortFestival,
  );
  if (month === 12 && day === 4) festivals.unshift('宪法日');

  let cellText = lunarDayText;
  let cellKind: CalendarCellKind = 'lunar';
  if (festivals.length) {
    cellText = festivals[0];
    cellKind = 'festival';
  } else if (jieQi) {
    cellText = jieQi;
    cellKind = 'jieqi';
  }

  const rawHoliday = HolidayUtil.getHoliday(year, month, day);
  const holiday: CalendarHoliday | null = rawHoliday
    ? {
        name: shortHoliday(rawHoliday.getName()),
        work: rawHoliday.isWork(),
        target: rawHoliday.getTarget(),
      }
    : null;

  const weekday = (new Date(year, month - 1, day).getDay() + 6) % 7;

  const info: CalendarDayInfo = {
    year,
    month,
    day,
    key,
    weekday,
    lunarMonthText,
    lunarDayText,
    lunarLabel,
    cellText,
    cellKind,
    ganZhi: lunarDay.getYearInGanZhi(),
    shengXiao: lunarDay.getYearShengXiao(),
    yi: lunarDay.getDayYi().filter(Boolean),
    ji: lunarDay.getDayJi().filter(Boolean),
    holiday,
  };
  dayCache.set(key, info);
  return info;
}

/** 月历网格：固定 42 格（6 行 × 7 列），周一开头，包含前后补位日期 */
export function getCalendarGrid(
  year: number,
  month: number,
): CalendarGridCell[] {
  const firstWeekday = (new Date(year, month - 1, 1).getDay() + 6) % 7;
  const cells: CalendarGridCell[] = [];
  for (let index = 0; index < 42; index += 1) {
    const date = new Date(year, month - 1, 1 - firstWeekday + index);
    const cellYear = date.getFullYear();
    const cellMonth = date.getMonth() + 1;
    const cellDay = date.getDate();
    cells.push({
      ...getCalendarDay(cellYear, cellMonth, cellDay),
      inMonth: cellYear === year && cellMonth === month,
    });
  }
  return cells;
}

/** 公历固定日期的传统/法定大节 */
function majorFestivalOf(info: CalendarDayInfo): string | null {
  if (info.month === 1 && info.day === 1) return '元旦';
  if (info.month === 5 && info.day === 1) return '劳动节';
  if (info.month === 10 && info.day === 1) return '国庆节';
  if (info.cellKind === 'jieqi' && info.cellText === '清明') return '清明';
  if (info.cellKind === 'festival') {
    if (info.cellText === '春节') return '春节';
    if (info.cellText === '端午') return '端午';
    if (info.cellText === '中秋') return '中秋';
  }
  return null;
}

/** 从指定日期开始（含当天）向后找最近的一个大节，用于底部倒计时 */
export function getNextMajorFestival(
  year: number,
  month: number,
  day: number,
): FestivalCountdown {
  const start = new Date(year, month - 1, day);
  for (let offset = 0; offset <= 400; offset += 1) {
    const date = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + offset,
    );
    const info = getCalendarDay(
      date.getFullYear(),
      date.getMonth() + 1,
      date.getDate(),
    );
    const name = majorFestivalOf(info);
    if (name) {
      return { name, year: info.year, key: info.key, days: offset };
    }
  }
  const fallbackYear = year + 1;
  return {
    name: '元旦',
    year: fallbackYear,
    key: toDayKey(fallbackYear, 1, 1),
    days: 0,
  };
}

const rangeCache = new Map<number, HolidayRange[]>();

/** 某一年内的法定假期区间（仅统计「休」的日期，调休上班日不计入） */
export function getHolidayRanges(year: number): HolidayRange[] {
  const cached = rangeCache.get(year);
  if (cached) return cached;

  const items = HolidayUtil.getHolidays(year) ?? [];
  const groups = new Map<string, { name: string; days: string[] }>();
  for (const item of items) {
    if (item.isWork()) continue;
    const target = item.getTarget();
    const group = groups.get(target) ?? {
      name: shortHoliday(item.getName()),
      days: [],
    };
    const dayKey = item.getDay();
    if (!group.days.includes(dayKey)) group.days.push(dayKey);
    groups.set(target, group);
  }

  const ranges = [...groups.entries()]
    .map(([target, group]) => {
      const days = [...group.days].sort();
      const startKey = days[0] ?? target;
      const endKey = days[days.length - 1] ?? target;
      const start = parseDayKey(startKey);
      return {
        name: group.name,
        startKey,
        endKey,
        year: start.year,
        month: start.month,
        day: start.day,
        days: days.length,
      };
    })
    .sort((a, b) => a.startKey.localeCompare(b.startKey));

  rangeCache.set(year, ranges);
  return ranges;
}

/** 假期区间的短标签，例如 `1.1`、`10.1-10.7` */
export const formatHolidayRange = (range: HolidayRange): string => {
  const start = parseDayKey(range.startKey);
  const end = parseDayKey(range.endKey);
  const left = `${start.month}.${start.day}`;
  if (range.startKey === range.endKey) return left;
  return `${left}-${end.month}.${end.day}`;
};
