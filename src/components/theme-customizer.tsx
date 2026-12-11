import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { convertFileSrc } from '@tauri-apps/api/core';
import {
  Check,
  Download,
  FolderOpen,
  LoaderCircle,
  Palette,
  RotateCcw,
  Video,
  X,
} from 'lucide-react';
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
  backgroundState,
  cacheBackground,
  readBackgroundCache,
  resetBackground,
  setBackgroundEnabled,
  setBackgroundVideo,
  setBlur,
  setCardAlpha,
  setCustomVideo,
  setPanelAlpha,
} from '@/lib/background';
import {
  SNOW_CHANGED,
  snowState,
  updateSnow,
  type SnowShape,
  type SnowTone,
} from '@/lib/snow';
import {
  applyWindowSize,
  backgroundCoverFill,
  backgroundVideoDownload,
  backgroundVideoList,
} from '@/services/cmds';
import { PageHeader } from '@/components/page-header';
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

const BASE_COLOR_DATA = [
  {
    name: 'neutral',
    label: 'Neutral',
    activeColor: {
      light: 'oklch(1 0 0)',
      dark: 'oklch(0.145 0 0)',
    },
  },
  {
    name: 'stone',
    label: 'Stone',
    activeColor: {
      light: 'oklch(1 0 0)',
      dark: 'oklch(0.147 0.004 49.25)',
    },
  },
  {
    name: 'zinc',
    label: 'Zinc',
    activeColor: {
      light: 'oklch(1 0 0)',
      dark: 'oklch(0.141 0.005 285.823)',
    },
  },
  {
    name: 'mauve',
    label: 'Mauve',
    activeColor: {
      light: 'oklch(1 0 0)',
      dark: 'oklch(0.145 0.008 326)',
    },
  },
  {
    name: 'olive',
    label: 'Olive',
    activeColor: {
      light: 'oklch(1 0 0)',
      dark: 'oklch(0.153 0.006 107.1)',
    },
  },
  {
    name: 'mist',
    label: 'Mist',
    activeColor: {
      light: 'oklch(1 0 0)',
      dark: 'oklch(0.148 0.004 228.8)',
    },
  },
  {
    name: 'taupe',
    label: 'Taupe',
    activeColor: {
      light: 'oklch(1 0 0)',
      dark: 'oklch(0.147 0.004 49.3)',
    },
  },
];
const FULL_THEME_DATA = [
  {
    name: 'claude',
    label: 'Claude',
    activeColor: {
      light: 'oklch(0.62 0.14 39.15)',
      dark: 'oklch(0.67 0.13 38.92)',
    },
  },
  {
    name: 'clean_slate',
    label: 'Clean Slate',
    activeColor: {
      light: 'oklch(0.59 0.20 277.06)',
      dark: 'oklch(0.68 0.16 276.93)',
    },
  },
  {
    name: 'corporate',
    label: 'Corporate',
    activeColor: {
      light: 'oklch(0.48 0.20 260.47)',
      dark: 'oklch(0.56 0.24 260.92)',
    },
  },
  {
    name: 'marvel',
    label: 'Marvel',
    activeColor: {
      light: 'oklch(0.55 0.22 27.03)',
      dark: 'oklch(0.55 0.22 27.03)',
    },
  },
  {
    name: 'nature',
    label: 'Nature',
    activeColor: {
      light: 'oklch(0.52 0.13 144.33)',
      dark: 'oklch(0.67 0.16 144.06)',
    },
  },
  {
    name: 'pastel_dreams',
    label: 'Pastel',
    activeColor: {
      light: 'oklch(0.71 0.16 293.40)',
      dark: 'oklch(0.79 0.12 295.97)',
    },
  },
  {
    name: 'perplexity',
    label: 'Perplexity',
    activeColor: {
      light: 'oklch(0.72 0.12 210.36)',
      dark: 'oklch(0.72 0.12 210.36)',
    },
  },
  {
    name: 'summer',
    label: 'Summer',
    activeColor: {
      light: 'oklch(0.70 0.17 28.12)',
      dark: 'oklch(0.70 0.17 28.12)',
    },
  },
  {
    name: 'vs_code',
    label: 'Vs Code',
    activeColor: {
      light: 'oklch(0.71 0.15 239.15)',
      dark: 'oklch(0.71 0.15 239.15)',
    },
  },
];
const THEME_DATA = [
  {
    name: 'amber',
    label: 'Amber',
    activeColor: {
      light: 'oklch(0.555 0.163 48.998)',
      dark: 'oklch(0.473 0.137 46.201)',
    },
  },
  {
    name: 'blue',
    label: 'Blue',
    activeColor: {
      light: 'oklch(0.488 0.243 264.376)',
      dark: 'oklch(0.424 0.199 265.638)',
    },
  },
  {
    name: 'cyan',
    label: 'Cyan',
    activeColor: {
      light: 'oklch(0.52 0.105 223.128)',
      dark: 'oklch(0.45 0.085 224.283)',
    },
  },
  {
    name: 'emerald',
    label: 'Emerald',
    activeColor: {
      light: 'oklch(0.508 0.118 165.612)',
      dark: 'oklch(0.432 0.095 166.913)',
    },
  },
  {
    name: 'fuchsia',
    label: 'Fuchsia',
    activeColor: {
      light: 'oklch(0.518 0.253 323.949)',
      dark: 'oklch(0.452 0.211 324.591)',
    },
  },
  {
    name: 'green',
    label: 'Green',
    activeColor: {
      light: 'oklch(0.532 0.157 131.589)',
      dark: 'oklch(0.453 0.124 130.933)',
    },
  },
  {
    name: 'indigo',
    label: 'Indigo',
    activeColor: {
      light: 'oklch(0.457 0.24 277.023)',
      dark: 'oklch(0.398 0.195 277.366)',
    },
  },
  {
    name: 'lime',
    label: 'Lime',
    activeColor: {
      light: 'oklch(0.532 0.157 131.589)',
      dark: 'oklch(0.453 0.124 130.933)',
    },
  },
  {
    name: 'orange',
    label: 'Orange',
    activeColor: {
      light: 'oklch(0.553 0.195 38.402)',
      dark: 'oklch(0.47 0.157 37.304)',
    },
  },
  {
    name: 'pink',
    label: 'Pink',
    activeColor: {
      light: 'oklch(0.525 0.223 3.958)',
      dark: 'oklch(0.459 0.187 3.815)',
    },
  },
  {
    name: 'purple',
    label: 'Purple',
    activeColor: {
      light: 'oklch(0.496 0.265 301.924)',
      dark: 'oklch(0.438 0.218 303.724)',
    },
  },
  {
    name: 'red',
    label: 'Red',
    activeColor: {
      light: 'oklch(0.505 0.213 27.518)',
      dark: 'oklch(0.444 0.177 26.899)',
    },
  },
  {
    name: 'rose',
    label: 'Rose',
    activeColor: {
      light: 'oklch(0.514 0.222 16.935)',
      dark: 'oklch(0.455 0.188 13.697)',
    },
  },
  {
    name: 'sky',
    label: 'Sky',
    activeColor: {
      light: 'oklch(0.5 0.134 242.749)',
      dark: 'oklch(0.443 0.11 240.79)',
    },
  },
  {
    name: 'teal',
    label: 'Teal',
    activeColor: {
      light: 'oklch(0.511 0.096 186.391)',
      dark: 'oklch(0.437 0.078 188.216)',
    },
  },
  {
    name: 'violet',
    label: 'Violet',
    activeColor: {
      light: 'oklch(0.491 0.27 292.581)',
      dark: 'oklch(0.432 0.232 292.759)',
    },
  },
  {
    name: 'yellow',
    label: 'Yellow',
    activeColor: {
      light: 'oklch(0.852 0.199 91.936)',
      dark: 'oklch(0.795 0.184 86.047)',
    },
  },
];
export const RADII = [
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

// Local theme classes let each preset preview its own semantic tokens in either mode.
function ThemePreview() {
  return (
    <span
      aria-hidden='true'
      className='flex h-12 w-full gap-1 rounded-md bg-background p-1.5'
    >
      <span className='flex w-5 shrink-0 flex-col gap-1 rounded-sm bg-muted p-1'>
        <span className='h-1 rounded-full bg-primary' />
        <span className='h-1 rounded-full bg-foreground/15' />
        <span className='h-1 rounded-full bg-foreground/15' />
      </span>
      <span className='flex flex-1 flex-col gap-1.5 p-0.5'>
        <span className='h-1 w-1/2 rounded-full bg-foreground/60' />
        <span className='flex flex-1 gap-1'>
          <span className='flex-1 rounded-sm bg-primary/20' />
          <span className='flex-1 rounded-sm bg-muted' />
        </span>
        <span className='h-1 w-2/3 rounded-full bg-foreground/15' />
      </span>
    </span>
  );
}

/**
 * 列表缩略图：只读本地封面（一张约 40KB 的 jpg）。
 *
 * 以前每个格子里挂的都是 `<video preload="auto">`，滚到可见就拉整段视频，
 * 而单个视频有 30 多 MB——这才是主题页一进去就卡的真正原因。
 */
function CoverThumb({ video }: { video: Nvmd.WallpaperVideo }) {
  if (video.cover) {
    return (
      <img
        src={convertFileSrc(video.cover)}
        alt=''
        loading='lazy'
        decoding='async'
        className='size-full object-cover'
      />
    );
  }
  // 封面还没补齐：先占位，绝不为了一张缩略图去下视频
  return (
    <span
      aria-hidden='true'
      className='absolute inset-0 animate-pulse bg-muted/70'
    />
  );
}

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
  const [bg, setBg] = useState(backgroundState);
  const [videos, setVideos] = useState<Nvmd.WallpaperVideo[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [cache, setCache] = useState(readBackgroundCache);
  const [busyId, setBusyId] = useState('');
  const [snow, setSnow] = useState(snowState);
  useEffect(() => {
    const onChange = () => setBg(backgroundState());
    window.addEventListener('nvmd-background-change', onChange);
    return () => window.removeEventListener('nvmd-background-change', onChange);
  }, []);
  useEffect(() => {
    const onChange = () => setSnow(snowState());
    window.addEventListener(SNOW_CHANGED, onChange);
    return () => window.removeEventListener(SNOW_CHANGED, onChange);
  }, []);

  const loadVideos = async () => {
    setListLoading(true);
    let list: Nvmd.WallpaperVideo[] = [];
    try {
      // 后端把列表落盘缓存一周，正常情况这条命令只读本地 JSON
      list = await backgroundVideoList();
    } catch {
      list = [];
    }
    setVideos(list);
    setListLoading(false);
    if (!list.some((video) => !video.cover)) return;

    // 首次（或新增了壁纸）时封面还没下过：补齐后换成静态图。
    // 失败也不清空列表，占位格照样能点选，下次进来再补。
    try {
      setVideos(await backgroundCoverFill());
    } catch {
      // 网络问题，留着占位即可
    }
  };

  // 内容体一挂载就拉一次列表（抽屉只在打开时挂载，页面则是常驻）。
  // 放到下一拍再拉：effect 里同步 setState 会触发级联渲染，React Compiler 也会跳过优化。
  useEffect(() => {
    const timer = setTimeout(() => void loadVideos(), 0);
    return () => clearTimeout(timer);
  }, []);

  /** 点选远端视频：已缓存直接切，没缓存先下载到本地再切 */
  const applyVideo = async (video: Nvmd.WallpaperVideo) => {
    if (busyId) return;
    const cached = cache[video.id];
    if (cached) {
      setBackgroundVideo(video.src, cached);
      return;
    }
    setBusyId(video.id);
    try {
      const path = await backgroundVideoDownload(video.id, video.src);
      cacheBackground(video.id, path);
      setCache(readBackgroundCache());
      setBackgroundVideo(video.src, path);
    } catch (err) {
      toast.error(String(err));
    } finally {
      setBusyId('');
    }
  };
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
  return (
    <div className='flex min-h-0 flex-1 flex-col gap-2.5'>
      <PageHeader
        icon={Palette}
        title={t('Theme')}
        description={t('Theme-Tip')}
        actions={
          <Button
            variant='ghost'
            size='icon-sm'
            title={t('Theme-Reset')}
            aria-label={t('Theme-Reset')}
            onClick={() => {
              // 颜色、圆角、动态背景一次回到初始外观，已下载的背景视频缓存不动
              updateColor(DEFAULT_COLOR);
              resetBackground();
              setBg(backgroundState());
              toast.success(t('Theme-Reset-Done'));
            }}
          >
            <RotateCcw className='size-3.5' />
          </Button>
        }
      />
      {tabs}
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
          <legend className='text-xs font-medium'>{t('Base Color')}</legend>
          <div className='grid grid-cols-7 gap-1.5'>
            {BASE_COLOR_DATA.map(({ name, label }) => {
              const isActive = color.baseColor === name;
              return (
                <button
                  key={name}
                  type='button'
                  aria-label={label}
                  aria-pressed={isActive}
                  title={label}
                  onClick={() => {
                    // Full presets override base tokens; leave the preset so the chosen base is visible.
                    const isFullTheme = FULL_THEME_DATA.some(
                      ({ name }) => name === color.theme,
                    );
                    updateColor({
                      baseColor: name,
                      ...(isFullTheme
                        ? {
                            theme: '',
                          }
                        : {}),
                    });
                  }}
                  className={cn(
                    selectionClassName,
                    'flex min-w-0 cursor-pointer flex-col items-center gap-2 rounded-lg py-2 hover:bg-muted',
                    isActive && 'bg-primary/8',
                  )}
                >
                  <span
                    className={`color-${name} relative flex h-9 w-full overflow-hidden rounded-md shadow-xs`}
                  >
                    <span aria-hidden='true' className='flex-1 bg-muted' />
                    <span aria-hidden='true' className='flex-1 bg-border' />
                    <span
                      aria-hidden='true'
                      className='flex-1 bg-muted-foreground'
                    />
                    {isActive && (
                      <span className='absolute inset-0 grid place-items-center'>
                        <span className='grid size-4 place-items-center rounded-full bg-background text-foreground shadow-xs'>
                          <Check className='size-3' />
                        </span>
                      </span>
                    )}
                  </span>
                  <span
                    className={cn(
                      'text-[0.625rem] text-muted-foreground',
                      isActive && 'font-medium text-foreground',
                    )}
                  >
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>
        <fieldset className='min-w-0 space-y-2'>
          <legend className='text-xs font-medium'>{t('Full Theme')}</legend>
          <div className='grid grid-cols-3 gap-2 @min-[28rem]:grid-cols-5'>
            {FULL_THEME_DATA.map(({ name, label }) => {
              const isActive = color.theme === name;
              return (
                <button
                  key={name}
                  type='button'
                  aria-pressed={isActive}
                  onClick={() =>
                    updateColor({
                      theme: isActive ? '' : name,
                    })
                  }
                  className={cn(
                    selectionClassName,
                    'group cursor-pointer rounded-lg bg-surface-40 p-1.5 text-left hover:bg-muted',
                    isActive && 'bg-primary/10',
                  )}
                >
                  <span className={`theme-${name} block rounded-md`}>
                    <ThemePreview />
                  </span>
                  <span className='flex items-center justify-between gap-1 px-0.5 pt-2 pb-0.5 text-[0.625rem]'>
                    <span
                      className={cn(
                        'truncate text-muted-foreground group-hover:text-foreground',
                        isActive && 'font-medium text-foreground',
                      )}
                    >
                      {label}
                    </span>
                    <span className='size-3 shrink-0'>
                      {isActive && <Check className='size-3 text-primary' />}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>
        <fieldset className='min-w-0 space-y-2'>
          <legend className='text-xs font-medium'>{t('Accent-Color')}</legend>
          <div className='grid grid-cols-8 justify-items-center gap-3 @min-[28rem]:grid-cols-9'>
            {THEME_DATA.map(({ name, label, activeColor }) => {
              const isActive = color.theme === name;
              return (
                <button
                  key={name}
                  type='button'
                  title={label}
                  aria-label={label}
                  aria-pressed={isActive}
                  onClick={() =>
                    updateColor({
                      theme: isActive ? '' : name,
                    })
                  }
                  // CSS variables resolve the swatch mode with the same dark variant as the app, including system mode.
                  style={
                    {
                      '--swatch-light': activeColor.light,
                      '--swatch-dark': activeColor.dark,
                    } as React.CSSProperties
                  }
                  className={cn(
                    selectionClassName,
                    'group grid size-8 cursor-pointer place-items-center rounded-full hover:bg-muted',
                  )}
                >
                  <span
                    className={cn(
                      'grid size-6 place-items-center rounded-full bg-(--swatch-light) text-background shadow-xs transition-[transform,box-shadow] group-hover:scale-110 motion-reduce:transition-none dark:bg-(--swatch-dark)',
                      isActive &&
                        'shadow-[0_0_0_0.1875rem_var(--popover),0_0_0_0.3125rem_color-mix(in_oklab,var(--swatch-light),transparent_60%)] dark:shadow-[0_0_0_0.1875rem_var(--popover),0_0_0_0.3125rem_color-mix(in_oklab,var(--swatch-dark),transparent_45%)]',
                    )}
                  >
                    {isActive && (
                      <span className='grid size-3.5 place-items-center rounded-full bg-background text-foreground'>
                        <Check className='size-2.5' strokeWidth={3} />
                      </span>
                    )}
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

        {/* 动态背景：开关 + 透明度 + 视频列表 */}
        <fieldset className='min-w-0 space-y-2'>
          <legend className='text-xs font-medium'>
            {t('Dynamic-Background')}
          </legend>
          <label className='flex cursor-pointer items-center justify-between rounded-lg bg-surface-40 px-3 py-2 text-xs'>
            <span>{t('Dynamic-Background-Enable')}</span>
            <Switch
              checked={bg.enabled}
              onCheckedChange={(value) => {
                setBackgroundEnabled(value);
                setBg(backgroundState());
              }}
            />
          </label>

          {bg.enabled && (
            <>
              <div className='space-y-1.5 rounded-lg bg-surface-40 px-3 py-2.5'>
                <label className='flex items-center justify-between text-xs'>
                  <span>{t('Dynamic-Background-Panel')}</span>
                  <span className='tabular-nums text-muted-foreground'>
                    {bg.panelAlpha}%
                  </span>
                </label>
                <input
                  type='range'
                  min={0}
                  max={100}
                  value={bg.panelAlpha}
                  aria-label={t('Dynamic-Background-Panel')}
                  onChange={(event) => {
                    setPanelAlpha(Number(event.target.value));
                    setBg(backgroundState());
                  }}
                  className='w-full accent-[var(--primary)]'
                />
                <label className='flex items-center justify-between text-xs'>
                  <span>{t('Dynamic-Background-Card')}</span>
                  <span className='tabular-nums text-muted-foreground'>
                    {bg.cardAlpha}%
                  </span>
                </label>
                <input
                  type='range'
                  min={0}
                  max={100}
                  value={bg.cardAlpha}
                  aria-label={t('Dynamic-Background-Card')}
                  onChange={(event) => {
                    setCardAlpha(Number(event.target.value));
                    setBg(backgroundState());
                  }}
                  className='w-full accent-[var(--primary)]'
                />
                <label className='flex items-center justify-between text-xs'>
                  <span>{t('Dynamic-Background-Blur')}</span>
                  <span className='tabular-nums text-muted-foreground'>
                    {bg.blur}px
                  </span>
                </label>
                <input
                  type='range'
                  min={0}
                  max={60}
                  value={bg.blur}
                  aria-label={t('Dynamic-Background-Blur')}
                  onChange={(event) => {
                    setBlur(Number(event.target.value));
                    setBg(backgroundState());
                  }}
                  className='w-full accent-[var(--primary)]'
                />
              </div>

              <div className='flex items-center justify-between gap-2'>
                <p className='text-[0.625rem] text-muted-foreground'>
                  {t('Dynamic-Background-Select')}
                </p>
                <div className='flex items-center gap-1'>
                  <Button
                    type='button'
                    variant='ghost'
                    size='sm'
                    title={t('Dynamic-Background-Default')}
                    className='h-7 gap-1 px-2 text-[0.625rem]'
                    onClick={() => {
                      setBackgroundVideo('');
                      setBg(backgroundState());
                    }}
                  >
                    <RotateCcw className='size-3' />
                    {t('Dynamic-Background-Default')}
                  </Button>
                  <Button
                    type='button'
                    variant='ghost'
                    size='sm'
                    className='h-7 gap-1 px-2 text-[0.625rem]'
                    onClick={async () => {
                      const picked = await openDialog({
                        multiple: false,
                        filters: [
                          {
                            name: t('Dynamic-Background-Video'),
                            extensions: ['mp4', 'webm', 'mov', 'm4v'],
                          },
                        ],
                      });
                      if (typeof picked === 'string' && picked) {
                        setCustomVideo(picked);
                        setBg(backgroundState());
                      }
                    }}
                  >
                    <FolderOpen className='size-3' />
                    {t('Dynamic-Background-Custom')}
                  </Button>
                </div>
              </div>

              {bg.custom && (
                <div className='flex items-center gap-2 rounded-md border border-primary/40 bg-primary/5 px-2 py-1.5'>
                  <Video className='size-3.5 shrink-0 text-primary' />
                  <span className='min-w-0 flex-1 truncate text-[0.625rem]'>
                    {t('Dynamic-Background-Custom')}:{' '}
                    {bg.custom.split(/[\\/]/).pop()}
                  </span>
                  <button
                    type='button'
                    aria-label={t('Dynamic-Background-Custom-Clear')}
                    title={t('Dynamic-Background-Custom-Clear')}
                    onClick={() => {
                      setCustomVideo('');
                      setBg(backgroundState());
                    }}
                    className='cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground'
                  >
                    <X className='size-3' />
                  </button>
                </div>
              )}

              {listLoading ? (
                <div className='flex h-16 items-center justify-center gap-2 rounded-lg bg-surface-40 text-[0.625rem] text-muted-foreground'>
                  <LoaderCircle className='size-3.5 animate-spin' />
                  {t('Dynamic-Background-Loading')}
                </div>
              ) : videos.length === 0 ? (
                <button
                  type='button'
                  onClick={() => void loadVideos()}
                  className='flex h-16 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-surface-40 text-[0.625rem] text-muted-foreground hover:text-foreground'
                >
                  <RotateCcw className='size-3.5' />
                  {t('Dynamic-Background-Retry')}
                </button>
              ) : (
                <div className='grid grid-cols-4 gap-1.5 @min-[28rem]:grid-cols-6'>
                  {videos.map((video, index) => {
                    const isActive = !bg.custom && bg.remote === video.src;
                    const isBusy = busyId === video.id;
                    const isCached = Boolean(cache[video.id]);
                    return (
                      <button
                        key={video.id}
                        type='button'
                        title={t('Dynamic-Background-Select')}
                        aria-pressed={isActive}
                        aria-busy={isBusy}
                        disabled={Boolean(busyId)}
                        onClick={() => void applyVideo(video)}
                        className={cn(
                          selectionClassName,
                          'group relative aspect-video cursor-pointer overflow-hidden rounded-md border border-border/60 bg-muted transition-colors disabled:cursor-progress',
                          isActive &&
                            'ring-2 ring-primary ring-offset-1 ring-offset-popover',
                        )}
                      >
                        <CoverThumb video={video} />
                        <span className='absolute right-0.5 bottom-0.5 rounded-xs bg-background/80 px-1 text-[0.5625rem] leading-tight tabular-nums'>
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        {!isCached && !isBusy && !isActive && (
                          <span className='absolute bottom-0.5 left-0.5 grid size-3.5 place-items-center rounded-full bg-background/80 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100'>
                            <Download className='size-2' strokeWidth={3} />
                          </span>
                        )}
                        {isBusy && (
                          <span className='absolute inset-0 grid place-items-center bg-background/60'>
                            <LoaderCircle className='size-4 animate-spin text-primary' />
                          </span>
                        )}
                        {isActive && (
                          <span className='absolute top-0.5 left-0.5 grid size-3.5 place-items-center rounded-full bg-primary text-primary-foreground'>
                            <Check className='size-2.5' strokeWidth={3} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </fieldset>

        {/* 飘雪：面板氛围特效，和动态背景互不影响 */}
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
