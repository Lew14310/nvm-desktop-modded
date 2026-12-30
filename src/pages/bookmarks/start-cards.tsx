/**
 * 起始页顶部合并卡片的左侧：实时时钟（年月日 时:分:秒 + 星期 / 农历），
 * 时间放大居中显示，点一下弹出完整日历；右侧天气见 weather-panel.tsx 的 StartWeatherCard。
 */
import { Clock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui';
import { getCalendarDay, getNextMajorFestival } from '@/lib/chinese-calendar';
import { CalendarPanel } from './calendar-popover';
import type { WeatherState } from './weather-panel';

const pad = (value: number) => String(value).padStart(2, '0');

export const StartClockCard = ({ weather }: { weather: WeatherState }) => {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const info = getCalendarDay(year, month, day);
  const weekdayLabels = t('Calendar-Weekdays').split(' ');
  const weekday = t('Calendar-Trigger-Weekday', {
    name: weekdayLabels[info.weekday],
  });
  const hm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const ss = pad(now.getSeconds());

  return (
    <Popover>
      <PopoverTrigger
        className='nvmd-start-clock'
        title={t('Calendar-Open')}
        aria-label={t('Calendar-Open')}
      >
        <span className='nvmd-start-clock-date'>
          <span className='nvmd-mono'>
            {year}-{pad(month)}-{pad(day)}
          </span>
          <i aria-hidden='true' />
          <span>{weekday}</span>
          <i aria-hidden='true' />
          <span>{info.lunarLabel}</span>
        </span>
        <span
          className='nvmd-start-clock-time'
          role='timer'
          aria-label={`${hm}:${ss}`}
        >
          <span className='hm'>{hm}</span>
          <span className='ss'>{ss}</span>
        </span>
      </PopoverTrigger>
      <PopoverContent
        side='bottom'
        align='center'
        sideOffset={10}
        collisionPadding={12}
        className='max-h-[calc(100vh_-_24px)] w-[920px] max-w-[calc(100vw_-_24px)] gap-0 overflow-y-auto rounded-2xl p-4'
      >
        <CalendarPanel weatherState={weather} />
      </PopoverContent>
    </Popover>
  );
};

/** 起始页翻译下方的黄历标签：农历 + 干支生肖 + 宜忌 + 下一个节日倒计时 */
export const StartAlmanacCard = () => {
  const { t } = useTranslation();
  const [today, setToday] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setToday(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const info = getCalendarDay(
    today.getFullYear(),
    today.getMonth() + 1,
    today.getDate(),
  );
  const countdown = getNextMajorFestival(info.year, info.month, info.day);
  const festivalLabel = t('Calendar-Festival-Label', {
    year: countdown.year,
    name: countdown.name,
  });
  const countdownText =
    countdown.days === 0
      ? t('Calendar-Today-Festival', { name: festivalLabel })
      : t('Calendar-Countdown', {
          days: countdown.days,
          name: festivalLabel,
        });

  return (
    <section
      className='nvmd-almanac'
      aria-label={`${info.lunarLabel} ${t('Calendar-GanZhi', {
        ganZhi: info.ganZhi,
        shengXiao: info.shengXiao,
      })}`}
    >
      <div className='nvmd-almanac-head'>
        <div className='nvmd-almanac-lunar'>
          <strong>{info.lunarLabel}</strong>
          <span>
            {t('Calendar-GanZhi', {
              ganZhi: info.ganZhi,
              shengXiao: info.shengXiao,
            })}
          </span>
        </div>
        <span className='nvmd-almanac-count' title={countdownText}>
          <Clock aria-hidden='true' />
          <span>{countdownText}</span>
        </span>
      </div>
      <div className='nvmd-almanac-row'>
        <span className='nvmd-almanac-tag is-yi'>{t('Calendar-Yi')}</span>
        <span className='nvmd-almanac-text' title={info.yi.join(' ')}>
          {info.yi.length ? info.yi.join(' ') : t('Calendar-None')}
        </span>
      </div>
      <div className='nvmd-almanac-row'>
        <span className='nvmd-almanac-tag is-ji'>{t('Calendar-Ji')}</span>
        <span className='nvmd-almanac-text' title={info.ji.join(' ')}>
          {info.ji.length ? info.ji.join(' ') : t('Calendar-None')}
        </span>
      </div>
    </section>
  );
};
