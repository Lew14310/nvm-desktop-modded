import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  Leaf,
  MapPin,
  Moon,
  Sun,
  Thermometer,
  Wind,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';
import { weatherSnapshot } from '@/services/cmds';

/** 天气城市存本地存储 */
const CITY_KEY = 'nvmd-weather-city-v1';
const DEFAULT_CITY = '北京';
/** 天气每 10 分钟刷一次，后端同一城市也缓存 10 分钟 */
const WEATHER_REFRESH_MS = 10 * 60 * 1000;
/** 空气 AQI 六档对应的配色类与文案键 */
const AQI_KEYS = [
  'Overview-Aqi-Excellent',
  'Overview-Aqi-Good',
  'Overview-Aqi-Light',
  'Overview-Aqi-Moderate',
  'Overview-Aqi-Heavy',
  'Overview-Aqi-Severe',
];

/** 8 方位风向，按顺时针每 45° 一档；0° 为北风 */
const WIND_DIR_KEYS = [
  'Wind-Dir-N',
  'Wind-Dir-NE',
  'Wind-Dir-E',
  'Wind-Dir-SE',
  'Wind-Dir-S',
  'Wind-Dir-SW',
  'Wind-Dir-W',
  'Wind-Dir-NW',
];

function windDirKey(deg: number) {
  const norm = ((deg % 360) + 360) % 360;
  return WIND_DIR_KEYS[Math.round(norm / 45) % 8];
}

type WeatherTone = 'sun' | 'cloud' | 'fog' | 'rain' | 'snow' | 'storm';

function loadCity() {
  try {
    return localStorage.getItem(CITY_KEY)?.trim() || DEFAULT_CITY;
  } catch {
    return DEFAULT_CITY;
  }
}

function saveCity(city: string) {
  try {
    localStorage.setItem(CITY_KEY, city);
  } catch {
    // 隐私模式等场景写不进去，本次会话内仍然生效
  }
}

/** US AQI 数值 → 0-5 等级 */
function aqiLevel(aqi: number) {
  if (aqi <= 50) return 0;
  if (aqi <= 100) return 1;
  if (aqi <= 150) return 2;
  if (aqi <= 200) return 3;
  if (aqi <= 300) return 4;
  return 5;
}

/** WMO 天气代码 → 图标与配色分组 */
function weatherIcon(
  code: number,
  isDay: boolean,
): {
  Icon: LucideIcon;
  tone: WeatherTone;
} {
  if (code === 0) {
    return isDay ? { Icon: Sun, tone: 'sun' } : { Icon: Moon, tone: 'cloud' };
  }
  if (code <= 2) {
    return isDay
      ? { Icon: CloudSun, tone: 'sun' }
      : { Icon: CloudMoon, tone: 'cloud' };
  }
  if (code === 3) return { Icon: Cloud, tone: 'cloud' };
  if (code === 45 || code === 48) return { Icon: CloudFog, tone: 'fog' };
  if (code >= 51 && code <= 57) return { Icon: CloudDrizzle, tone: 'rain' };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return { Icon: CloudRain, tone: 'rain' };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return { Icon: CloudSnow, tone: 'snow' };
  }
  if (code >= 95) return { Icon: CloudLightning, tone: 'storm' };
  return { Icon: Cloud, tone: 'cloud' };
}

function weatherKey(code: number) {
  if (code === 0) return 'Overview-W-Clear';
  if (code <= 2) return 'Overview-W-Partly';
  if (code === 3) return 'Overview-W-Cloudy';
  if (code === 45 || code === 48) return 'Overview-W-Fog';
  if (code >= 51 && code <= 57) return 'Overview-W-Drizzle';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return 'Overview-W-Rain';
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return 'Overview-W-Snow';
  }
  if (code >= 95) return 'Overview-W-Storm';
  return 'Overview-W-Cloudy';
}

/** 恶劣天气判定：雷暴、降雪、≥35°C 高温或 ≤-15°C 严寒 */
function isSevereWeather(code: number, min: number, max: number) {
  return (
    code >= 95 ||
    (code >= 71 && code <= 77) ||
    code === 85 ||
    code === 86 ||
    max >= 35 ||
    min <= -15
  );
}

function WeatherGlyph({
  code,
  isDay = true,
  className,
}: {
  code: number;
  isDay?: boolean;
  className?: string;
}) {
  const { Icon, tone } = weatherIcon(code, isDay);
  return (
    <Icon
      className={cn('nvmd-ov-wicon', `nvmd-ov-wicon--${tone}`, className)}
      strokeWidth={1.8}
      aria-hidden='true'
    />
  );
}

function WeatherCard({
  icon: Icon,
  title,
  meta,
  children,
}: {
  icon: LucideIcon;
  title: string;
  meta: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className='nvmd-ov-panel' aria-label={title}>
      <header className='nvmd-ov-head'>
        <span className='nvmd-ov-head-title'>
          <span className='nvmd-ov-head-icon'>
            <Icon aria-hidden='true' />
          </span>
          <span>{title}</span>
        </span>
        <span className='nvmd-ov-head-right'>{meta}</span>
      </header>
      {children}
    </section>
  );
}

export type WeatherState = {
  weather: Nvmd.WeatherData | null;
  weatherFailed: boolean;
  weatherError: string;
  cityDraft: string;
  setCityDraft: (value: string) => void;
  applyCity: () => void;
};

/** 日历左栏与右栏共用同一份天气数据，城市切换两边同步 */
export function useWeather(): WeatherState {
  const [weather, setWeather] = useState<Nvmd.WeatherData | null>(null);
  const [weatherFailed, setWeatherFailed] = useState(false);
  const [weatherError, setWeatherError] = useState('');
  const [city, setCity] = useState(loadCity);
  const [cityDraft, setCityDraft] = useState(city);

  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      weatherSnapshot(city)
        .then((next) => {
          if (cancelled) return;
          setWeather(next);
          setWeatherFailed(false);
          setWeatherError('');
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          const message = err instanceof Error ? err.message : String(err);
          console.warn('[weather] weather failed:', message);
          setWeatherFailed(true);
          setWeatherError(message);
        });
    };
    refresh();
    const timer = window.setInterval(refresh, WEATHER_REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [city]);

  const applyCity = () => {
    const next = cityDraft.trim().slice(0, 40);
    if (!next) {
      setCityDraft(city);
      return;
    }
    if (next === city) {
      setCityDraft(city);
      return;
    }
    saveCity(next);
    setCity(next);
    setCityDraft(next);
    setWeather(null);
    setWeatherFailed(false);
    setWeatherError('');
  };

  return {
    weather,
    weatherFailed,
    weatherError,
    cityDraft,
    setCityDraft: (value: string) => setCityDraft(value),
    applyCity,
  };
}

/** 日历弹层里的天气与空气质量 */
export function WeatherPanel({ state }: { state: WeatherState }) {
  const { t, i18n } = useTranslation();
  const {
    weather,
    weatherFailed,
    weatherError,
    cityDraft,
    setCityDraft,
    applyCity,
  } = state;

  const current = weather?.current;
  const lang = (i18n.language || 'zh_CN').replace('_', '-');
  const range = useMemo(() => {
    const days = weather?.daily ?? [];
    if (!days.length) return { min: 0, max: 1 };
    const min = Math.min(...days.map((day) => day.min));
    const max = Math.max(...days.map((day) => day.max));
    return { min, max: max > min ? max : min + 1 };
  }, [weather]);

  const dayLabel = (date: string, index: number) => {
    if (index === 0) return t('Overview-Today');
    if (index === 1) return t('Overview-Tomorrow');
    const [year, month, day] = date.split('-').map(Number);
    if (!year || !month || !day) return date;
    try {
      return new Date(year, month - 1, day).toLocaleDateString(lang, {
        weekday: 'short',
      });
    } catch {
      return date;
    }
  };

  const air = weather?.air ?? null;
  const aqi = air?.aqi ?? null;
  const aqiLv = aqi === null ? null : aqiLevel(aqi);
  const pollutants: Array<[string, number | null]> = air
    ? [
        [t('Overview-Air-Pm25'), air.pm2_5],
        [t('Overview-Air-Pm10'), air.pm10],
        [t('Overview-Air-O3'), air.ozone],
        [t('Overview-Air-No2'), air.no2],
        [t('Overview-Air-So2'), air.so2],
        [t('Overview-Air-Co'), air.co],
      ]
    : [];

  return (
    <div className='nvmd-cal-weather'>
      <WeatherCard
        icon={CloudSun}
        title={t('Overview-Weather')}
        meta={
          <span className='nvmd-ov-city'>
            <label htmlFor='nvmd-ov-city-input' className='sr-only'>
              {t('Overview-City')}
            </label>
            <input
              id='nvmd-ov-city-input'
              className='nvmd-ov-city-input'
              value={cityDraft}
              maxLength={40}
              placeholder={t('Overview-City-Placeholder')}
              onChange={(event) => setCityDraft(event.target.value)}
              onBlur={applyCity}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                applyCity();
                event.currentTarget.blur();
              }}
            />
          </span>
        }
      >
        {current && weather ? (
          <>
            <div className='nvmd-ov-now'>
              <WeatherGlyph
                code={current.code}
                isDay={current.is_day}
                className='nvmd-ov-now-icon'
              />
              <div className='nvmd-ov-now-main'>
                <strong>{Math.round(current.temp)}°</strong>
                <span>{t(weatherKey(current.code))}</span>
              </div>
              <div className='nvmd-ov-now-meta'>
                <span>
                  <Thermometer aria-hidden='true' />
                  {t('Overview-Feels')} {Math.round(current.feels)}°
                </span>
                <span>
                  <Wind aria-hidden='true' />
                  {t('Overview-Wind')} {Math.round(current.wind)} km/h
                </span>
                <span>
                  <Droplets aria-hidden='true' />
                  {t('Overview-Humidity')} {Math.round(current.humidity)}%
                </span>
              </div>
            </div>
            <div className='nvmd-ov-hours'>
              {weather.hourly
                .filter((_, index) => index % 2 === 0)
                .slice(0, 7)
                .map((hour) => (
                  <div key={hour.time} className='nvmd-ov-hour'>
                    <span>{hour.time.slice(11, 16)}</span>
                    <WeatherGlyph code={hour.code} isDay={hour.is_day} />
                    <b>{Math.round(hour.temp)}°</b>
                  </div>
                ))}
            </div>
            <div className='nvmd-ov-days'>
              {weather.daily.map((day, index) => {
                const span = range.max - range.min;
                const left = ((day.min - range.min) / span) * 100;
                const width = Math.max(6, ((day.max - day.min) / span) * 100);
                return (
                  <div key={day.date} className='nvmd-ov-day'>
                    <span className='nvmd-ov-day-name'>
                      {dayLabel(day.date, index)}
                    </span>
                    <WeatherGlyph
                      code={day.code}
                      className='nvmd-ov-day-icon'
                    />
                    <span className='nvmd-ov-day-min'>
                      {Math.round(day.min)}°
                    </span>
                    <span className='nvmd-ov-day-bar'>
                      <span style={{ left: `${left}%`, width: `${width}%` }} />
                    </span>
                    <span className='nvmd-ov-day-max'>
                      {Math.round(day.max)}°
                    </span>
                    <span
                      className='nvmd-ov-day-pop'
                      title={t('Overview-Precip')}
                    >
                      {day.precip !== null && day.precip >= 10
                        ? `${Math.round(day.precip)}%`
                        : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <div className='nvmd-ov-empty'>
            <p>
              {weatherFailed
                ? t('Overview-Weather-Failed')
                : t('Overview-Weather-Loading')}
            </p>
            {weatherFailed && weatherError ? (
              <span className='nvmd-ov-err' title={weatherError}>
                {weatherError}
              </span>
            ) : null}
          </div>
        )}
      </WeatherCard>

      <WeatherCard
        icon={Leaf}
        title={t('Overview-Air')}
        meta={<small>{t('Overview-Air-Unit')}</small>}
      >
        {air ? (
          <div className='nvmd-ov-aqi'>
            <div
              className={cn(
                'nvmd-ov-aqi-main',
                aqiLv !== null && `nvmd-ov-aqi--${aqiLv}`,
              )}
            >
              <strong>{aqi !== null ? Math.round(aqi) : '—'}</strong>
              <div className='nvmd-ov-aqi-side'>
                <span className='nvmd-ov-aqi-label'>AQI</span>
                <span className='nvmd-ov-aqi-level'>
                  {aqiLv !== null ? t(AQI_KEYS[aqiLv]) : '—'}
                </span>
              </div>
            </div>
            <div className='nvmd-ov-aqi-pols'>
              {pollutants.map(([label, value]) => (
                <span key={label} className='nvmd-ov-pol'>
                  <small>{label}</small>
                  <b>{value !== null ? Math.round(value) : '—'}</b>
                </span>
              ))}
            </div>
          </div>
        ) : (
          <p className='nvmd-ov-empty'>
            {weatherFailed
              ? t('Overview-Air-Failed')
              : t('Overview-Air-Loading')}
          </p>
        )}
      </WeatherCard>
    </div>
  );
}

/** 收藏夹底部固定栏天气摘要：图标 + 今日温度区间 + 降水 + 省份/城市 + AQI */
export function DockWeather({ state }: { state: WeatherState }) {
  const { t } = useTranslation();
  const { weather } = state;
  const current = weather?.current;
  if (!weather || !current) return null;
  const today = weather.daily[0];
  const tomorrow = weather.daily[1];
  const precip = today?.precip ?? null;
  const severe = today
    ? isSevereWeather(today.code, today.min, today.max)
    : false;
  const region = weather.province.trim() || weather.city;
  const aqi = weather.air?.aqi ?? null;
  const level = aqi === null ? null : aqiLevel(aqi);
  const range = (day: Nvmd.WeatherDay) =>
    `${Math.round(day.min)}° ~ ${Math.round(day.max)}°`;
  const title = [
    severe ? t('Overview-W-Alert') : '',
    `${weather.city} · ${t(weatherKey(current.code))}`,
    today ? `${t('Overview-Today')} ${range(today)}` : '',
    tomorrow ? `${t('Overview-Tomorrow')} ${range(tomorrow)}` : '',
    precip !== null && precip >= 10
      ? `${t('Overview-Precip')} ${Math.round(precip)}%`
      : '',
    level !== null && aqi !== null
      ? `${t('Overview-Air')} ${t(AQI_KEYS[level])} ${Math.round(aqi)}`
      : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className={cn('nvmd-dock-wx', severe && 'is-alert')} title={title}>
      <WeatherGlyph code={current.code} isDay={current.is_day} />
      <strong>{today ? range(today) : `${Math.round(current.temp)}°`}</strong>
      {precip !== null && precip >= 30 ? (
        <span className='nvmd-dock-wx-pop' title={t('Overview-Precip')}>
          <Droplets aria-hidden='true' />
          {Math.round(precip)}%
        </span>
      ) : null}
      <span className='nvmd-dock-wx-place'>{region}</span>
      {level !== null && aqi !== null ? (
        <span className={cn('nvmd-dock-wx-aqi', `nvmd-ov-aqi--${level}`)}>
          AQI {Math.round(aqi)}
        </span>
      ) : null}
    </div>
  );
}

/** 起始页天气卡片：当前天气 + 今日温度区间 + 今明后三日预报 */
export function StartWeatherCard({ state }: { state: WeatherState }) {
  const { t, i18n } = useTranslation();
  const { weather, weatherFailed, weatherError } = state;
  const current = weather?.current;
  const lang = (i18n.language || 'zh_CN').replace('_', '-');
  const dayLabel = (date: string, index: number) => {
    if (index === 0) return t('Overview-Today');
    if (index === 1) return t('Overview-Tomorrow');
    const [year, month, day] = date.split('-').map(Number);
    if (!year || !month || !day) return date;
    try {
      return new Date(year, month - 1, day).toLocaleDateString(lang, {
        weekday: 'short',
      });
    } catch {
      return date;
    }
  };

  const today = weather?.daily[0];
  const precip = today?.precip ?? null;
  const aqi = weather?.air?.aqi ?? null;
  const level = aqi === null ? null : aqiLevel(aqi);
  const region = weather ? weather.province.trim() || weather.city : '';
  const windDir =
    typeof current?.wind_dir === 'number' && current.wind > 0.5
      ? t(windDirKey(current.wind_dir))
      : null;

  return (
    <section className='nvmd-start-wx' aria-label={t('Overview-Weather')}>
      {weather && current ? (
        <>
          <div className='nvmd-start-wx-now'>
            <WeatherGlyph
              code={current.code}
              isDay={current.is_day}
              className='nvmd-start-wx-big'
            />
            <span className='nvmd-start-wx-temp'>
              <strong>{Math.round(current.temp)}°</strong>
              <em>
                {t(weatherKey(current.code))}
                <b>
                  {today
                    ? `${Math.round(today.min)}° ~ ${Math.round(today.max)}°`
                    : '—'}
                </b>
              </em>
            </span>
            <span className='nvmd-start-wx-place'>
              <span className='nvmd-start-wx-city' title={weather.city}>
                <MapPin aria-hidden='true' />
                <span>{region}</span>
              </span>
              {level !== null && aqi !== null ? (
                <span
                  className={cn('nvmd-start-wx-air', `nvmd-ov-aqi--${level}`)}
                >
                  <i aria-hidden='true' />
                  <span className='nvmd-mono'>{Math.round(aqi)}</span>
                  {t(AQI_KEYS[level])}
                </span>
              ) : null}
              {precip !== null && precip >= 10 ? (
                <span
                  className='nvmd-start-wx-air'
                  title={t('Overview-Precip')}
                >
                  <Droplets aria-hidden='true' />
                  <span className='nvmd-mono'>{Math.round(precip)}%</span>
                </span>
              ) : null}
            </span>
          </div>
          {current ? (
            <div className='nvmd-start-wx-meta'>
              <span>
                <Thermometer aria-hidden='true' />
                {t('Overview-Feels')} {Math.round(current.feels)}°
              </span>
              <span>
                <Wind aria-hidden='true' />
                {windDir ?? t('Overview-Wind')} {Math.round(current.wind)} km/h
              </span>
              <span>
                <Droplets aria-hidden='true' />
                {t('Overview-Humidity')} {Math.round(current.humidity)}%
              </span>
            </div>
          ) : null}
          <div className='nvmd-start-wx-days'>
            {weather.daily.slice(0, 3).map((day, index) => (
              <span key={day.date} className='nvmd-start-wx-day'>
                <b>{dayLabel(day.date, index)}</b>
                <WeatherGlyph code={day.code} />
                <em className='nvmd-mono'>
                  {Math.round(day.min)}° ~ {Math.round(day.max)}°
                </em>
              </span>
            ))}
          </div>
        </>
      ) : (
        <div className='nvmd-start-wx-empty' title={weatherError || undefined}>
          {weatherFailed
            ? t('Overview-Weather-Failed')
            : t('Overview-Weather-Loading')}
        </div>
      )}
    </section>
  );
}

/** 日历底部天气概览：省份 · 今日/明日温度区间 · 降水 · 空气质量 */
export function CalendarWeatherSummary({
  weather,
}: {
  weather: Nvmd.WeatherData | null;
}) {
  const { t } = useTranslation();
  if (!weather) return null;
  const region = weather.province.trim() || weather.city;
  const today = weather.daily[0];
  const tomorrow = weather.daily[1];
  const precip = today?.precip ?? null;
  const severe = today
    ? isSevereWeather(today.code, today.min, today.max)
    : false;
  const aqi = weather.air?.aqi ?? null;
  const level = aqi === null ? null : aqiLevel(aqi);
  return (
    <div className={cn('nvmd-cal-wx', severe && 'is-alert')}>
      <span className='nvmd-cal-wx-item' title={weather.city}>
        <MapPin aria-hidden='true' />
        <span className='nvmd-cal-wx-place'>{region}</span>
      </span>
      <span className='nvmd-cal-wx-item'>
        <Thermometer aria-hidden='true' />
        <span>
          {today
            ? `${Math.round(today.min)}° ~ ${Math.round(today.max)}°`
            : '—'}
        </span>
      </span>
      {tomorrow ? (
        <span className='nvmd-cal-wx-item'>
          <span className='nvmd-cal-wx-label'>{t('Overview-Tomorrow')}</span>
          <span>
            {Math.round(tomorrow.min)}° ~ {Math.round(tomorrow.max)}°
          </span>
        </span>
      ) : null}
      {precip !== null && precip >= 10 ? (
        <span className='nvmd-cal-wx-item' title={t('Overview-Precip')}>
          <Droplets aria-hidden='true' />
          <span>{Math.round(precip)}%</span>
        </span>
      ) : null}
      {severe ? (
        <span className='nvmd-cal-wx-item nvmd-cal-wx-alert'>
          {t('Overview-W-Alert')}
        </span>
      ) : null}
      <span
        className={cn(
          'nvmd-cal-wx-item',
          'nvmd-cal-wx-aqi',
          level !== null && `nvmd-ov-aqi--${level}`,
        )}
        title={t('Overview-Air')}
      >
        <Leaf aria-hidden='true' />
        <span>
          {level !== null && aqi !== null
            ? `${t(AQI_KEYS[level])} ${Math.round(aqi)}`
            : '—'}
        </span>
      </span>
    </div>
  );
}
