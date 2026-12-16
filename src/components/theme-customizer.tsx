import { Check, Palette, RotateCcw } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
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
import { NavPosition, Themes } from '@/types';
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
    <label className='min-w-0 space-y-1.5' htmlFor={id}>
      <span className='block text-[0.6875rem] text-muted-foreground'>
        {label}
      </span>
      <Input
        key={value}
        id={id}
        type='number'
        min={min}
        max={max}
        step={1}
        defaultValue={value}
        className='h-8 bg-surface-40 text-xs'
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

  const selectionClassName =
    'outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover';
  const resetButton = (
    <Button
      variant='ghost'
      size='icon-xs'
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
      <RotateCcw className='size-3.5' />
    </Button>
  );
  return (
    <div className='flex min-h-0 flex-1 flex-col gap-2.5'>
      {tabs ? (
        <div className='flex shrink-0 items-center gap-2'>
          {tabs}
          <div className='ml-auto shrink-0'>{resetButton}</div>
        </div>
      ) : (
        <PageHeader
          icon={Palette}
          title={t('Theme')}
          description={t('Theme-Tip')}
          actions={resetButton}
        />
      )}
      <div
        data-slot='panel-scroller'
        className='scrollbar-hidden @container min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pb-2'
      >
        <fieldset className='min-w-0 space-y-2'>
          <legend className='text-xs font-medium'>
            {t('Settings-Appearance')}
          </legend>
          <div className='grid grid-cols-3 gap-1.5'>
            {LANGUAGE_OPTIONS.map(({ value, label }) => {
              const isActive = settings.locale === value;
              return (
                <button
                  key={value}
                  type='button'
                  aria-pressed={isActive}
                  onClick={() => applySetting({ locale: value })}
                  className={cn(
                    selectionClassName,
                    'h-8 cursor-pointer truncate rounded-lg border border-border/60 bg-surface-40 text-[0.6875rem] transition-colors hover:bg-surface-60',
                    isActive &&
                      'border-primary/50 bg-primary/10 font-medium text-primary',
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <div className='grid grid-cols-3 gap-1.5'>
            {[
              { value: Themes.System, label: t('System-Default') },
              { value: Themes.Light, label: t('Light') },
              { value: Themes.Dark, label: t('Dark') },
            ].map(({ value, label }) => {
              const isActive = settings.theme === value;
              return (
                <button
                  key={value}
                  type='button'
                  aria-pressed={isActive}
                  onClick={() => applySetting({ theme: value })}
                  className={cn(
                    selectionClassName,
                    'h-8 cursor-pointer truncate rounded-lg border border-border/60 bg-surface-40 text-[0.6875rem] transition-colors hover:bg-surface-60',
                    isActive &&
                      'border-primary/50 bg-primary/10 font-medium text-primary',
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </fieldset>
        <fieldset className='min-w-0 space-y-2'>
          <legend className='text-xs font-medium'>
            {t('Settings-Window')}
          </legend>
          <div className='grid grid-cols-4 gap-1.5'>
            {[
              { value: NavPosition.Left, label: t('Nav-Left') },
              { value: NavPosition.Right, label: t('Nav-Right') },
              { value: NavPosition.Top, label: t('Nav-Top') },
              { value: NavPosition.Bottom, label: t('Nav-Bottom') },
            ].map(({ value, label }) => {
              const isActive =
                (settings.nav_position ?? NavPosition.Left) === value;
              return (
                <button
                  key={value}
                  type='button'
                  aria-pressed={isActive}
                  onClick={() => applySetting({ nav_position: value })}
                  className={cn(
                    selectionClassName,
                    'h-8 cursor-pointer truncate rounded-lg border border-border/60 bg-surface-40 text-[0.6875rem] transition-colors hover:bg-surface-60',
                    isActive &&
                      'border-primary/50 bg-primary/10 font-medium text-primary',
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <div className='grid grid-cols-2 gap-1.5'>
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
        </fieldset>
        <fieldset className='min-w-0 space-y-2'>
          <legend className='text-xs font-medium'>{t('Palette')}</legend>
          <div className='grid grid-cols-5 gap-1.5 @min-[28rem]:grid-cols-8 @min-[46rem]:grid-cols-10'>
            {PALETTES.map((palette) => {
              const isActive =
                (color.palette ?? DEFAULT_PALETTE_ID) === palette.id;
              return (
                <button
                  key={palette.id}
                  type='button'
                  title={palette.name}
                  aria-label={palette.name}
                  aria-pressed={isActive}
                  onClick={() =>
                    updateColor({
                      palette: palette.id,
                      theme: '',
                    })
                  }
                  className={cn(
                    selectionClassName,
                    'group flex min-w-0 cursor-pointer flex-col items-center gap-1 rounded-lg px-1 py-1.5 hover:bg-muted',
                    isActive && 'bg-primary/8',
                  )}
                >
                  <span
                    className={cn(
                      'grid size-7 place-items-center rounded-full text-white shadow-xs transition-transform group-hover:scale-110 motion-reduce:transition-none',
                      isActive &&
                        'ring-2 ring-foreground/60 ring-offset-2 ring-offset-background',
                    )}
                    style={{ backgroundColor: palette.color }}
                  >
                    {isActive && <Check className='size-3' strokeWidth={3} />}
                  </span>
                  <span
                    className={cn(
                      'w-full truncate text-center text-[0.5625rem] text-muted-foreground',
                      isActive && 'font-medium text-foreground',
                    )}
                  >
                    {palette.name}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>
        <fieldset className='min-w-0 space-y-2'>
          <legend className='text-xs font-medium'>{t('Radius')}</legend>
          <div className='grid grid-cols-5 gap-1 rounded-xl bg-surface-60 p-1'>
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
                  className={cn(
                    selectionClassName,
                    'flex cursor-pointer flex-col items-center gap-2 rounded-lg px-1 py-2.5 text-muted-foreground hover:text-foreground',
                    isActive && 'bg-background text-foreground shadow-xs',
                  )}
                >
                  <span
                    aria-hidden='true'
                    className='size-5 bg-current/15'
                    style={{
                      borderRadius: value || '0.625rem',
                    }}
                  />
                  <span className='text-[0.625rem]'>{t(label)}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* 面板与卡片：透明度 / 模糊度 */}
        <fieldset className='min-w-0 space-y-2'>
          <legend className='text-xs font-medium'>
            {t('Surface-Settings')}
          </legend>
          <div className='space-y-1.5 rounded-lg bg-surface-40 px-3 py-2.5'>
            <label className='flex items-center justify-between text-xs'>
              <span>{t('Surface-Panel')}</span>
              <span className='tabular-nums text-muted-foreground'>
                {surface.panelAlpha}%
              </span>
            </label>
            <input
              type='range'
              min={0}
              max={100}
              value={surface.panelAlpha}
              aria-label={t('Surface-Panel')}
              onChange={(event) => {
                setPanelAlpha(Number(event.target.value));
                setSurface(surfaceState());
              }}
              className='w-full accent-[var(--primary)]'
            />
            <label className='flex items-center justify-between text-xs'>
              <span>{t('Surface-Card')}</span>
              <span className='tabular-nums text-muted-foreground'>
                {surface.cardAlpha}%
              </span>
            </label>
            <input
              type='range'
              min={0}
              max={100}
              value={surface.cardAlpha}
              aria-label={t('Surface-Card')}
              onChange={(event) => {
                setCardAlpha(Number(event.target.value));
                setSurface(surfaceState());
              }}
              className='w-full accent-[var(--primary)]'
            />
            <label className='flex items-center justify-between text-xs'>
              <span>{t('Surface-Blur')}</span>
              <span className='tabular-nums text-muted-foreground'>
                {surface.blur}px
              </span>
            </label>
            <input
              type='range'
              min={0}
              max={60}
              value={surface.blur}
              aria-label={t('Surface-Blur')}
              onChange={(event) => {
                setBlur(Number(event.target.value));
                setSurface(surfaceState());
              }}
              className='w-full accent-[var(--primary)]'
            />
          </div>
        </fieldset>

        {/* 飘雪：面板氛围特效 */}
        <fieldset className='min-w-0 space-y-2'>
          <legend className='text-xs font-medium'>{t('Snow')}</legend>
          <label className='flex cursor-pointer items-center justify-between rounded-lg bg-surface-40 px-3 py-2 text-xs'>
            <span>{t('Snow-Enable')}</span>
            <Switch
              checked={snow.enabled}
              onCheckedChange={(value) => updateSnow({ enabled: value })}
            />
          </label>

          {snow.enabled && (
            <div className='space-y-2.5 rounded-lg bg-surface-40 px-3 py-2.5'>
              {/* 样式：圆点 / 星形 / 雪花 / 自定义文字 */}
              <div className='space-y-1.5'>
                <span className='text-xs'>{t('Snow-Shape')}</span>
                <div className='grid grid-cols-4 gap-1'>
                  {SNOW_SHAPES.map((option) => {
                    const isActive = snow.shape === option.value;
                    return (
                      <button
                        key={option.value}
                        type='button'
                        aria-pressed={isActive}
                        onClick={() => updateSnow({ shape: option.value })}
                        className={cn(
                          selectionClassName,
                          'cursor-pointer rounded-md py-1.5 text-[0.625rem] text-muted-foreground transition-colors hover:text-foreground',
                          isActive && 'bg-background text-foreground shadow-xs',
                        )}
                      >
                        {t(option.label)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 选「文字」才需要填内容 */}
              {snow.shape === 'text' && (
                <Input
                  value={snow.text}
                  maxLength={8}
                  placeholder={t('Snow-Text-Placeholder')}
                  aria-label={t('Snow-Text-Placeholder')}
                  onChange={(event) => updateSnow({ text: event.target.value })}
                  className='h-7 text-xs'
                />
              )}

              {/* 配色：单色 / 七彩 / 渐变 */}
              <div className='space-y-1.5'>
                <span className='text-xs'>{t('Snow-Tone')}</span>
                <div className='grid grid-cols-3 gap-1'>
                  {SNOW_TONES.map((option) => {
                    const isActive = snow.tone === option.value;
                    return (
                      <button
                        key={option.value}
                        type='button'
                        aria-pressed={isActive}
                        onClick={() => updateSnow({ tone: option.value })}
                        className={cn(
                          selectionClassName,
                          'flex cursor-pointer items-center justify-center gap-1.5 rounded-md py-1.5 text-[0.625rem] text-muted-foreground transition-colors hover:text-foreground',
                          isActive && 'bg-background text-foreground shadow-xs',
                        )}
                      >
                        <span
                          aria-hidden='true'
                          className='size-2.5 rounded-full'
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

              {/* 雪量 */}
              <div className='space-y-1.5'>
                <label className='flex items-center justify-between text-xs'>
                  <span>{t('Snow-Density')}</span>
                  <span className='tabular-nums text-muted-foreground'>
                    {snow.density}%
                  </span>
                </label>
                <input
                  type='range'
                  min={30}
                  max={250}
                  step={10}
                  value={snow.density}
                  aria-label={t('Snow-Density')}
                  onChange={(event) =>
                    updateSnow({ density: Number(event.target.value) })
                  }
                  className='w-full accent-[var(--primary)]'
                />
              </div>

              <label className='flex cursor-pointer items-center justify-between text-xs'>
                <span>{t('Snow-Drift')}</span>
                <Switch
                  checked={snow.drift}
                  onCheckedChange={(value) => updateSnow({ drift: value })}
                />
              </label>
            </div>
          )}
        </fieldset>
      </div>
    </div>
  );
}
