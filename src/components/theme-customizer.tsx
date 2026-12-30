import { Monitor, Moon, Palette, RotateCcw, Sun } from 'lucide-react';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  Button,
  Drawer,
  DrawerContent,
  DrawerTrigger,
  Input,
  Switch,
} from './ui';

import { useAppContext } from '@/app-context';
import { DEFAULT_COLOR } from '@/hooks';
import {
  resetSurface,
  setBlur,
  setCardAlpha,
  setPanelAlpha,
  surfaceState,
  SURFACE_CHANGED,
} from '@/lib/surface-prefs';
import {
  SNOW_CHANGED,
  snowState,
  updateSnow,
  type SnowShape,
  type SnowTone,
} from '@/lib/snow';
import { applyWindowSize } from '@/services/cmds';
import { PageHeader } from '@/components/page-header';
import { DEFAULT_PALETTE_ID, PALETTES } from '@/lib/palettes';
import { Themes } from '@/types';
import { cn } from '@/lib/utils';

const SNOW_SHAPES: { value: SnowShape; label: string }[] = [
  { value: 'dot', label: 'Snow-Shape-Dot' },
  { value: 'star', label: 'Snow-Shape-Star' },
  { value: 'flake', label: 'Snow-Shape-Flake' },
  { value: 'text', label: 'Snow-Shape-Text' },
];

const SNOW_TONES: { value: SnowTone; label: string }[] = [
  { value: 'solid', label: 'Snow-Tone-Solid' },
  { value: 'rainbow', label: 'Snow-Tone-Rainbow' },
  { value: 'gradient', label: 'Snow-Tone-Gradient' },
];

const LANGUAGE_OPTIONS = [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'pl', label: 'Polski' },
  { value: 'en', label: 'English' },
];

const RADII = [
  {
    name: 'default',
    label: 'Default',
    value: '',
  },
  {
    name: 'none',
    label: 'None',
    value: '0',
  },
  {
    name: 'small',
    label: 'Small',
    value: '0.45rem',
  },
  {
    name: 'medium',
    label: 'Medium',
    value: '0.625rem',
  },
  {
    name: 'large',
    label: 'Large',
    value: '0.875rem',
  },
];

export function ThemeCustomizer() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <Drawer direction='right' handleOnly open={open} onOpenChange={setOpen}>
      <DrawerTrigger asChild>
        <Button
          id='theme-customizer'
          size='sm'
          title={t('Theme')}
          aria-label={t('Theme')}
          variant='ghost'
        >
          <Palette />
        </Button>
      </DrawerTrigger>
      <DrawerContent className='gap-0' aria-label={t('Theme')}>
        <ThemeBody />
      </DrawerContent>
    </Drawer>
  );
}

/**
 * 内容体：抽屉里和独立页面里共用同一份实现。
 * 上层决定是否加外壳（Drawer）以及滚动容器；`tabs` 由页面注入（「设置」的二级菜单），
 * 抽屉版不传就不出现。
 */
/**
 * 窗口尺寸输入：回车或失焦才提交。
 * 每敲一个数字就 resize 一次会把窗口抖得没法看；`defaultValue` + `key` 让它只在
 * 外部值变化时重挂载，输入过程不进 state，也就绕开了 effect 里同步 state 的写法。
 */
function SizeInput({
  id,
  label,
  value,
  min,
  max,
  onCommit,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  onCommit: (next: number) => void;
}) {
  return (
    <label className='nvmd-field min-w-0' htmlFor={id}>
      <span className='nvmd-field-label'>{label}</span>
      <Input
        key={value}
        id={id}
        type='number'
        min={min}
        max={max}
        step={1}
        defaultValue={value}
        className='nvmd-inp'
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
        onBlur={(event) => {
          const el = event.currentTarget;
          const next = Math.round(Number(el.value));
          if (el.value.trim() === '' || !Number.isFinite(next)) {
            el.value = String(value);
            return;
          }
          const clamped = Math.min(max, Math.max(min, next));
          el.value = String(clamped);
          if (clamped !== value) onCommit(clamped);
        }}
      />
    </label>
  );
}

export function ThemeBody({ tabs }: { tabs?: ReactNode } = {}) {
  const { color, settings, updateColor, updateSetting } = useAppContext();
  const { t } = useTranslation();
  const [surface, setSurface] = useState(surfaceState);
  const [snow, setSnow] = useState(snowState);
  useEffect(() => {
    const onChange = () => setSurface(surfaceState());
    window.addEventListener(SURFACE_CHANGED, onChange);
    return () => window.removeEventListener(SURFACE_CHANGED, onChange);
  }, []);
  useEffect(() => {
    const onChange = () => setSnow(snowState());
    window.addEventListener(SNOW_CHANGED, onChange);
    return () => window.removeEventListener(SNOW_CHANGED, onChange);
  }, []);

  /** 语言 / 明暗主题走设置，和其他设置项同一份存储 */
  const applySetting = (patch: Partial<Nvmd.Setting>) => {
    void updateSetting({ ...settings, ...patch }).catch((err) =>
      toast.error(String(err)),
    );
  };

  /** 窗口尺寸从设置页搬到这里：先落库，再让当前窗口立即跟着变，不用重启 */
  const commitSize = async (patch: {
    window_width?: number;
    window_height?: number;
  }) => {
    const width = patch.window_width ?? settings.window_width ?? 800;
    const height = patch.window_height ?? settings.window_height ?? 600;
    applySetting({ window_width: width, window_height: height });
    try {
      await applyWindowSize(width, height);
    } catch (err) {
      toast.error(String(err));
    }
  };

  const resetButton = (
    <button
      type='button'
      className='nvmd-iconbtn'
      title={t('Theme-Reset')}
      aria-label={t('Theme-Reset')}
      onClick={() => {
        // 颜色、圆角、面板透明度 / 模糊度一次回到初始外观
        updateColor(DEFAULT_COLOR);
        resetSurface();
        setSurface(surfaceState());
        toast.success(t('Theme-Reset-Done'));
      }}
    >
      <RotateCcw />
    </button>
  );

  const activePalette =
    PALETTES.find(
      (palette) => palette.id === (color.palette ?? DEFAULT_PALETTE_ID),
    ) ?? PALETTES[0];

  /** 滑块轨道：细刻度底 + 已选段 + 圆点 */
  const slider = (
    value: number,
    min: number,
    max: number,
    label: string,
    onChange: (next: number) => void,
    display: string,
  ) => (
    <div className='nvmd-srow'>
      <span className='nvmd-srow-lab'>{label}</span>
      <span
        className='nvmd-track'
        style={
          { '--p': `${((value - min) / (max - min)) * 100}%` } as CSSProperties
        }
      >
        <i />
        <b />
      </span>
      <span className='nvmd-srow-val'>{display}</span>
      <input
        type='range'
        min={min}
        max={max}
        value={value}
        aria-label={label}
        onChange={(event) => onChange(Number(event.target.value))}
        className='nvmd-range'
      />
    </div>
  );

  const body = (
    <div className='nvmd-page-scroll scrollbar-hidden'>
      {/* 01 外观与行为 */}
      <section className='nvmd-card'>
        <div className='nvmd-gh'>
          <h3>{t('Settings-Appearance')}</h3>
        </div>
        <div className='nvmd-trow'>
          <span className='nvmd-trow-lab'>{t('Language')}</span>
          <div className='nvmd-seg'>
            {LANGUAGE_OPTIONS.map(({ value, label }) => {
              const isActive = settings.locale === value;
              return (
                <button
                  key={value}
                  type='button'
                  aria-pressed={isActive}
                  onClick={() => applySetting({ locale: value })}
                  className={cn('nvmd-seg-item', isActive && 'on')}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
        <div className='nvmd-trow'>
          <span className='nvmd-trow-lab'>{t('Appearance')}</span>
          <div className='nvmd-seg'>
            {[
              {
                value: Themes.System,
                label: t('System-Default'),
                Icon: Monitor,
              },
              { value: Themes.Light, label: t('Light'), Icon: Sun },
              { value: Themes.Dark, label: t('Dark'), Icon: Moon },
            ].map(({ value, label, Icon }) => {
              const isActive = settings.theme === value;
              return (
                <button
                  key={value}
                  type='button'
                  aria-pressed={isActive}
                  onClick={() => applySetting({ theme: value })}
                  className={cn('nvmd-seg-item', isActive && 'on')}
                >
                  <Icon className='size-3.5' aria-hidden='true' />
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 02 窗口 */}
      <section className='nvmd-card'>
        <div className='nvmd-gh'>
          <h3>{t('Settings-Window')}</h3>
        </div>
        <div className='nvmd-win-grid'>
          <SizeInput
            id='theme-window-width'
            label={t('Window-Width')}
            value={settings.window_width ?? 800}
            min={400}
            max={2000}
            onCommit={(next) => void commitSize({ window_width: next })}
          />
          <SizeInput
            id='theme-window-height'
            label={t('Window-Height')}
            value={settings.window_height ?? 600}
            min={300}
            max={1400}
            onCommit={(next) => void commitSize({ window_height: next })}
          />
        </div>
      </section>

      {/* 03 配色 */}
      <section className='nvmd-card'>
        <div className='nvmd-gh'>
          <h3>{t('Palette')}</h3>
          <span className='cur'>
            {t('Palette-Current', {
              name: `${activePalette.zh} ${activePalette.name}`,
              count: PALETTES.length,
            })}
          </span>
          {resetButton}
        </div>
        <div className='nvmd-pal'>
          {PALETTES.map((palette) => {
            const isActive =
              (color.palette ?? DEFAULT_PALETTE_ID) === palette.id;
            return (
              <button
                key={palette.id}
                type='button'
                title={`${palette.zh} ${palette.name}`}
                aria-label={`${palette.zh} ${palette.name}`}
                aria-pressed={isActive}
                data-name={`${palette.zh} ${palette.name}`}
                onClick={() =>
                  updateColor({
                    palette: palette.id,
                    theme: '',
                  })
                }
                className={cn('nvmd-swi', isActive && 'on')}
              >
                <span
                  className='nvmd-sw2'
                  style={{ '--c': palette.color } as CSSProperties}
                />
              </button>
            );
          })}
        </div>
      </section>

      {/* 04 圆角 */}
      <section className='nvmd-card'>
        <div className='nvmd-gh'>
          <h3>{t('Radius')}</h3>
        </div>
        <div className='nvmd-radii'>
          {RADII.map(({ name, label, value }) => {
            const isActive = (color.radius || 'default') === name;
            return (
              <button
                key={name}
                type='button'
                aria-pressed={isActive}
                onClick={() =>
                  updateColor({
                    radius: name,
                  })
                }
                className={cn('nvmd-rad', isActive && 'on')}
              >
                <i style={{ '--r': value || '0.625rem' } as CSSProperties} />
                {t(label)}
              </button>
            );
          })}
        </div>
      </section>

      {/* 05 面板与卡片 */}
      <section className='nvmd-card'>
        <div className='nvmd-gh'>
          <h3>{t('Surface-Settings')}</h3>
        </div>
        {slider(
          surface.panelAlpha,
          0,
          100,
          t('Surface-Panel'),
          (next) => {
            setPanelAlpha(next);
            setSurface(surfaceState());
          },
          `${surface.panelAlpha}%`,
        )}
        {slider(
          surface.cardAlpha,
          0,
          100,
          t('Surface-Card'),
          (next) => {
            setCardAlpha(next);
            setSurface(surfaceState());
          },
          `${surface.cardAlpha}%`,
        )}
        {slider(
          surface.blur,
          0,
          60,
          t('Surface-Blur'),
          (next) => {
            setBlur(next);
            setSurface(surfaceState());
          },
          `${surface.blur}px`,
        )}
      </section>

      {/* 06 飘雪 */}
      <section className='nvmd-card'>
        <div className='nvmd-gh'>
          <h3>{t('Snow')}</h3>
        </div>
        <div className='nvmd-row'>
          <div className='nvmd-row-b'>
            <b>{t('Snow-Enable')}</b>
          </div>
          <Switch
            checked={snow.enabled}
            onCheckedChange={(value) => updateSnow({ enabled: value })}
            aria-label={t('Snow-Enable')}
          />
        </div>
        {snow.enabled && (
          <>
            <div className='nvmd-row is-col'>
              <div className='nvmd-row-b'>
                <b>{t('Snow-Shape')}</b>
              </div>
              <div className='nvmd-seg'>
                {SNOW_SHAPES.map((option) => {
                  const isActive = snow.shape === option.value;
                  return (
                    <button
                      key={option.value}
                      type='button'
                      aria-pressed={isActive}
                      onClick={() => updateSnow({ shape: option.value })}
                      className={cn('nvmd-seg-item', isActive && 'on')}
                    >
                      {t(option.label)}
                    </button>
                  );
                })}
              </div>
            </div>
            {snow.shape === 'text' && (
              <div className='nvmd-row'>
                <Input
                  value={snow.text}
                  maxLength={8}
                  placeholder={t('Snow-Text-Placeholder')}
                  aria-label={t('Snow-Text-Placeholder')}
                  onChange={(event) => updateSnow({ text: event.target.value })}
                  className='nvmd-inp'
                />
              </div>
            )}
            <div className='nvmd-row is-col'>
              <div className='nvmd-row-b'>
                <b>{t('Snow-Tone')}</b>
              </div>
              <div className='nvmd-seg'>
                {SNOW_TONES.map((option) => {
                  const isActive = snow.tone === option.value;
                  return (
                    <button
                      key={option.value}
                      type='button'
                      aria-pressed={isActive}
                      onClick={() => updateSnow({ tone: option.value })}
                      className={cn('nvmd-seg-item', isActive && 'on')}
                    >
                      <span
                        aria-hidden='true'
                        className='nvmd-tone-dot'
                        style={{
                          background:
                            option.value === 'solid'
                              ? 'currentColor'
                              : option.value === 'rainbow'
                                ? 'conic-gradient(#f87171,#fbbf24,#4ade80,#38bdf8,#a78bfa,#f87171)'
                                : 'linear-gradient(90deg,#38bdf8,#a78bfa)',
                        }}
                      />
                      {t(option.label)}
                    </button>
                  );
                })}
              </div>
            </div>
            {slider(
              snow.density,
              30,
              250,
              t('Snow-Density'),
              (next) => updateSnow({ density: next }),
              `${snow.density}%`,
            )}
            <div className='nvmd-row'>
              <div className='nvmd-row-b'>
                <b>{t('Snow-Drift')}</b>
              </div>
              <Switch
                checked={snow.drift}
                onCheckedChange={(value) => updateSnow({ drift: value })}
                aria-label={t('Snow-Drift')}
              />
            </div>
          </>
        )}
      </section>
    </div>
  );

  return (
    <div
      className={
        tabs ? 'nvmd-page-shell' : 'flex min-h-0 flex-1 flex-col gap-2.5 p-3'
      }
    >
      {tabs ? (
        tabs
      ) : (
        <PageHeader
          icon={Palette}
          title={t('Theme')}
          description={t('Theme-Tip')}
          actions={resetButton}
        />
      )}
      {body}
    </div>
  );
}
