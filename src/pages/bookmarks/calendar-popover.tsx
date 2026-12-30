import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui';
import {
  formatHolidayRange,
  getCalendarDay,
  getCalendarGrid,
  getHolidayRanges,
  getNextMajorFestival,
  getTodayParts,
  parseDayKey,
  toDayKey,
  type CalendarGridCell,
} from '@/lib/chinese-calendar';
import { cn } from '@/lib/utils';
import {
  CalendarWeatherSummary,
  WeatherPanel,
  type WeatherState,
} from './weather-panel';

type MenuKind = 'holiday' | 'year' | 'month' | null;

/** 日历完整面板：起始页时钟卡片与底部日历入口共用 */
export const CalendarPanel: React.FC<{ weatherState: WeatherState }> = ({
  weatherState,
}) => {
  const { t } = useTranslation();
  const [today] = useState(getTodayParts);
  const [view, setView] = useState({ year: today.year, month: today.month });
  const [selectedKey, setSelectedKey] = useState(() =>
    toDayKey(today.year, today.month, today.day),
  );
  const [menu, setMenu] = useState<MenuKind>(null);

  const todayKey = toDayKey(today.year, today.month, today.day);
  const weekdayLabels = t('Calendar-Weekdays').split(' ');
  const cells = useMemo(
    () => getCalendarGrid(view.year, view.month),
    [view.year, view.month],
  );
  const selected = useMemo(() => {
    const parts = parseDayKey(selectedKey);
    return getCalendarDay(parts.year, parts.month, parts.day);
  }, [selectedKey]);
  const countdown = useMemo(
    () => getNextMajorFestival(selected.year, selected.month, selected.day),
    [selected],
  );
  const holidayRanges = useMemo(
    () => [...getHolidayRanges(view.year), ...getHolidayRanges(view.year + 1)],
    [view.year],
  );
  const years = useMemo(
    () => Array.from({ length: 21 }, (_, index) => today.year - 10 + index),
    [today.year],
  );

  const holidayLabel =
    selected.holiday && !selected.holiday.work
      ? selected.holiday.name
      : t('Calendar-Holiday');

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

  const goDate = (key: string) => {
    const target = parseDayKey(key);
    setView({ year: target.year, month: target.month });
    setSelectedKey(key);
    setMenu(null);
  };

  const selectCell = (cell: CalendarGridCell) => goDate(cell.key);

  const stepMonth = (delta: number) => {
    setMenu(null);
    setView((previous) => {
      const next = new Date(previous.year, previous.month - 1 + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() + 1 };
    });
  };

  const goToday = () => goDate(todayKey);

  return (
    <div className='nvmd-cal-shell'>
      <div className='nvmd-cal'>
        <header className='nvmd-cal-head'>
          <div className='nvmd-cal-picker'>
            <button
              type='button'
              className='nvmd-cal-select'
              aria-expanded={menu === 'holiday'}
              onClick={() => setMenu(menu === 'holiday' ? null : 'holiday')}
            >
              <span>{holidayLabel}</span>
              <ChevronDown aria-hidden='true' />
            </button>
            {menu === 'holiday' && (
              <div className='nvmd-cal-menu nvmd-cal-menu--holiday'>
                {holidayRanges.length ? (
                  holidayRanges.map((range) => (
                    <button
                      key={`${range.startKey}-${range.name}`}
                      type='button'
                      className={cn(
                        'nvmd-cal-menu-item',
                        selectedKey >= range.startKey &&
                          selectedKey <= range.endKey &&
                          'is-active',
                      )}
                      onClick={() => goDate(range.startKey)}
                    >
                      <span className='nvmd-cal-menu-name'>{range.name}</span>
                      <span className='nvmd-cal-menu-meta'>
                        {formatHolidayRange(range)}
                      </span>
                    </button>
                  ))
                ) : (
                  <p className='nvmd-cal-menu-empty'>{t('Calendar-None')}</p>
                )}
              </div>
            )}
          </div>

          <div className='nvmd-cal-nav'>
            <button
              type='button'
              className='nvmd-cal-arrow'
              aria-label={t('Calendar-Prev-Month')}
              onClick={() => stepMonth(-1)}
            >
              <ChevronLeft aria-hidden='true' />
            </button>
            <div className='nvmd-cal-picker'>
              <button
                type='button'
                className='nvmd-cal-select'
                aria-expanded={menu === 'year'}
                onClick={() => setMenu(menu === 'year' ? null : 'year')}
              >
                <span>{t('Calendar-Year', { year: view.year })}</span>
                <ChevronDown aria-hidden='true' />
              </button>
              {menu === 'year' && (
                <div className='nvmd-cal-menu nvmd-cal-menu--year'>
                  {years.map((year) => (
                    <button
                      key={year}
                      type='button'
                      className={cn(
                        'nvmd-cal-menu-item',
                        year === view.year && 'is-active',
                      )}
                      onClick={() => {
                        setView((previous) => ({ ...previous, year }));
                        setMenu(null);
                      }}
                    >
                      <span>{t('Calendar-Year', { year })}</span>
                      {year === view.year && <Check aria-hidden='true' />}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className='nvmd-cal-picker'>
              <button
                type='button'
                className='nvmd-cal-select'
                aria-expanded={menu === 'month'}
                onClick={() => setMenu(menu === 'month' ? null : 'month')}
              >
                <span>{t('Calendar-Month', { month: view.month })}</span>
                <ChevronDown aria-hidden='true' />
              </button>
              {menu === 'month' && (
                <div className='nvmd-cal-menu'>
                  {Array.from({ length: 12 }, (_, index) => index + 1).map(
                    (month) => (
                      <button
                        key={month}
                        type='button'
                        className={cn(
                          'nvmd-cal-menu-item',
                          month === view.month && 'is-active',
                        )}
                        onClick={() => {
                          setView((previous) => ({ ...previous, month }));
                          setMenu(null);
                        }}
                      >
                        <span>{t('Calendar-Month', { month })}</span>
                        {month === view.month && <Check aria-hidden='true' />}
                      </button>
                    ),
                  )}
                </div>
              )}
            </div>
            <button
              type='button'
              className='nvmd-cal-arrow'
              aria-label={t('Calendar-Next-Month')}
              onClick={() => stepMonth(1)}
            >
              <ChevronRight aria-hidden='true' />
            </button>
          </div>

          <button type='button' className='nvmd-cal-today' onClick={goToday}>
            {t('Calendar-Today')}
          </button>
        </header>

        <div className='nvmd-cal-weekdays' aria-hidden='true'>
          {weekdayLabels.map((label, index) => (
            <span key={label} className={cn(index >= 5 && 'is-weekend')}>
              {label}
            </span>
          ))}
        </div>

        <div className='nvmd-cal-grid'>
          {cells.map((cell) => {
            const isWeekend = cell.weekday >= 5;
            const isRest = cell.holiday ? !cell.holiday.work : false;
            const isWork = cell.holiday ? cell.holiday.work : false;
            const isToday = cell.key === todayKey;
            const isSelected = cell.key === selectedKey;
            return (
              <button
                key={cell.key}
                type='button'
                aria-label={`${cell.year}-${cell.month}-${cell.day} ${cell.lunarLabel}`}
                aria-pressed={isSelected}
                className={cn(
                  'nvmd-cal-cell',
                  !cell.inMonth && 'is-outside',
                  isWeekend && 'is-weekend',
                  isRest && 'is-rest',
                  isWork && 'is-work',
                  isToday && 'is-today',
                  isSelected && 'is-selected',
                )}
                onClick={() => selectCell(cell)}
              >
                <span className='nvmd-cal-day'>{cell.day}</span>
                <span
                  className={cn(
                    'nvmd-cal-sub',
                    cell.cellKind === 'festival' && 'is-festival',
                  )}
                  title={cell.lunarLabel}
                >
                  {cell.cellText}
                </span>
                {isToday && (
                  <span className='nvmd-cal-mark is-today-mark'>
                    {t('Calendar-Today-Mark')}
                  </span>
                )}
                {isRest && !isToday && (
                  <span className='nvmd-cal-mark is-rest'>
                    {t('Calendar-Rest')}
                  </span>
                )}
                {isWork && !isToday && (
                  <span className='nvmd-cal-mark is-work'>
                    {t('Calendar-Work')}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <footer className='nvmd-cal-info'>
          <div className='nvmd-cal-info-top'>
            <div className='nvmd-cal-lunar'>
              <strong>{selected.lunarLabel}</strong>
              <span>
                {t('Calendar-GanZhi', {
                  ganZhi: selected.ganZhi,
                  shengXiao: selected.shengXiao,
                })}
              </span>
            </div>
            <div className='nvmd-cal-yiji'>
              <div className='nvmd-cal-yiji-row'>
                <span className='nvmd-cal-yiji-tag is-yi'>
                  {t('Calendar-Yi')}
                </span>
                <span
                  className='nvmd-cal-yiji-text'
                  title={selected.yi.join(' ')}
                >
                  {selected.yi.length
                    ? selected.yi.join(' ')
                    : t('Calendar-None')}
                </span>
              </div>
              <div className='nvmd-cal-yiji-row'>
                <span className='nvmd-cal-yiji-tag is-ji'>
                  {t('Calendar-Ji')}
                </span>
                <span
                  className='nvmd-cal-yiji-text'
                  title={selected.ji.join(' ')}
                >
                  {selected.ji.length
                    ? selected.ji.join(' ')
                    : t('Calendar-None')}
                </span>
              </div>
            </div>
          </div>
          <button
            type='button'
            className='nvmd-cal-countdown'
            onClick={() => goDate(countdown.key)}
          >
            <Clock aria-hidden='true' />
            <span>{countdownText}</span>
            <ChevronRight aria-hidden='true' />
          </button>
        </footer>
        <CalendarWeatherSummary weather={weatherState.weather} />
      </div>

      <WeatherPanel state={weatherState} />
    </div>
  );
};

/** 书签页固定项左侧的日历入口：图标 + 日期 / 星期 + 农历 */
export const BookmarkCalendar: React.FC<{ weather: WeatherState }> = ({
  weather,
}) => {
  const { t } = useTranslation();
  const today = getTodayParts();
  const todayInfo = getCalendarDay(today.year, today.month, today.day);
  const weekdayLabels = t('Calendar-Weekdays').split(' ');
  const weekdayLabel = t('Calendar-Trigger-Weekday', {
    name: weekdayLabels[todayInfo.weekday],
  });

  return (
    <Popover>
      <PopoverTrigger
        className='nvmd-cal-trigger'
        title={t('Calendar-Open')}
        aria-label={t('Calendar-Open')}
      >
        <CalendarDays className='nvmd-cal-trigger-icon' aria-hidden='true' />
        <span className='nvmd-cal-trigger-text'>
          <strong>
            {t('Calendar-Trigger-Date', { month: today.month, day: today.day })}
          </strong>
          <small>
            {weekdayLabel} · {todayInfo.lunarLabel}
          </small>
        </span>
      </PopoverTrigger>
      <PopoverContent
        side='top'
        align='start'
        sideOffset={12}
        collisionPadding={12}
        className='max-h-[calc(100vh_-_24px)] w-[920px] max-w-[calc(100vw_-_24px)] gap-0 overflow-y-auto rounded-2xl p-4'
      >
        <CalendarPanel weatherState={weather} />
      </PopoverContent>
    </Popover>
  );
};
