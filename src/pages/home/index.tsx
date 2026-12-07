import { ThemeCustomizer } from '@/components/theme-customizer';
import { UpdateButton } from '@/components/update-button';
import { EnvVarsButton } from '@/components/env-vars-button';
import { Button } from '@/components/ui';
import { SidebarProvider } from '@/components/ui/sidebar';
import {
  BookOpen,
  Coffee,
  FolderGit2,
  NotebookPen,
  Puzzle,
  Star,
  Terminal,
} from 'lucide-react';
import { lazy, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';

import { cn, getSystem } from '@/lib/utils';
import {
  applyBackgroundAlpha,
  backgroundState,
  currentBackgroundSrc,
} from '@/lib/background';
import { getCurrent } from '@/services/api';
import { useAppContext } from '@/app-context';
import { NavPosition } from '@/types';
import { useTranslation } from 'react-i18next';

const Tip = lazy(() => import('./tip'));
const Configuration = lazy(() => import('./configuration'));
const Setting = lazy(() => import('./setting'));

// Each panel is its own sheet of glass over the OS-frosted window behind it.
const surfaceClassName = 'glass-panel';

const RUNTIME_TABS = [
  {
    key: 'bookmark',
    label: '收藏夹',
    icon: Star,
    translation: true,
  },
  { key: 'node', label: 'NODE', icon: Terminal, translation: false },
  { key: 'jdk', label: 'JDK', icon: Coffee, translation: false },
  {
    key: 'cloudProject',
    label: 'Cloud project',
    icon: FolderGit2,
    translation: true,
  },
  {
    key: 'memo',
    label: '备忘录',
    icon: NotebookPen,
    translation: true,
  },
  {
    key: 'feHelper',
    label: 'FeHelper',
    icon: Puzzle,
    translation: true,
  },
  {
    key: 'novel',
    label: 'Novel',
    icon: BookOpen,
    translation: true,
  },
] as const;

type RuntimeTab = (typeof RUNTIME_TABS)[number]['key'];

const Home: React.FC = () => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { settings } = useAppContext();

  // Old settings may still hold `top`/`bottom`; anything but `right` falls back left.
  const navPosition =
    settings.nav_position === NavPosition.Right
      ? NavPosition.Right
      : NavPosition.Left;
  // The runtime lives in the URL, so switching tabs is a real page switch.
  const isJdk = pathname.startsWith('/jdk');
  const isCloudProject = pathname.startsWith('/cloud-project');
  const isNovel = pathname.startsWith('/novels');
  const isMemo = pathname.startsWith('/memos');
  const isFeHelper = pathname.startsWith('/fehelper');
  const isBookmark = pathname.startsWith('/bookmarks');
  const activeRuntime: RuntimeTab = isBookmark
    ? 'bookmark'
    : isFeHelper
      ? 'feHelper'
      : isNovel
        ? 'novel'
        : isMemo
          ? 'memo'
          : isCloudProject
            ? 'cloudProject'
            : isJdk
              ? 'jdk'
              : 'node';

  // Replay the enter animation on every switch. The wrapper is keyed by route
  // too, but a leftover element would silently skip the transition, and a hard
  // cut is exactly what this is meant to avoid.
  const contentRef = useRef<HTMLDivElement>(null);

  // 动态背景：主题抽屉改视频/透明度/开关后通过自定义事件通知这里。
  const [bgState, setBgState] = useState(backgroundState);
  useEffect(() => {
    applyBackgroundAlpha();
    const onChange = () => {
      applyBackgroundAlpha();
      setBgState(backgroundState());
    };
    window.addEventListener('nvmd-background-change', onChange);
    return () => window.removeEventListener('nvmd-background-change', onChange);
  }, []);

  useEffect(() => {
    const node = contentRef.current;
    if (!node) return;
    node.classList.remove('nvmd-page-enter');
    // Force a reflow so the removed animation name is actually committed.
    node.getBoundingClientRect();
    node.classList.add('nvmd-page-enter');
    // Drop the class once it settles: a filled animation keeps an identity
    // transform applied, which would make this wrapper the containing block
    // for every `fixed` layer the pages render.
    const settled = () => node.classList.remove('nvmd-page-enter');
    node.addEventListener('animationend', settled);
    return () => node.removeEventListener('animationend', settled);
  }, [activeRuntime, pathname]);

  useEffect(() => {
    const unlisted = getCurrent().listen<string>(
      'nvm-desktop://app-migration-error',
      async () => {
        toast.error(t('Migration-error'), {
          duration: 8000,
        });
      },
    );

    return () => {
      unlisted.then((fn) => fn());
    };
  }, [t]);

  return (
    <SidebarProvider className='h-svh min-h-0 [--sidebar-width:clamp(13.5rem,15vw,16.5rem)]! [--sidebar-width-icon:3rem]! overflow-hidden'>
      <div
        className={cn(
          'relative isolate flex min-h-0 min-w-0 flex-1 overflow-hidden rounded-xl',
          // 开视频背景 → 玻璃压在视频上；关掉 → 不铺底，直接透出桌面
          bgState.enabled ? 'nvmd-video-bg' : 'nvmd-clear-bg',
        )}
      >
        {/* 动态视频背景，玻璃面板会把它模糊成底层光晕 */}
        {bgState.enabled && (
          <video
            key={currentBackgroundSrc(bgState)}
            className='pointer-events-none absolute inset-0 -z-20 size-full object-cover'
            src={currentBackgroundSrc(bgState)}
            autoPlay
            loop
            muted
            playsInline
            preload='metadata'
          />
        )}
        {navPosition === NavPosition.Left && (
          <HeaderNav activeRuntime={activeRuntime} navSide='left' />
        )}
        <main
          className={cn(
            surfaceClassName,
            'min-h-0 min-w-0 flex-1 overflow-hidden px-4 pt-2',
            navPosition === NavPosition.Left && 'border-l border-border/60',
            navPosition === NavPosition.Right && 'border-r border-border/60',
          )}
        >
          {/* Cap reading width on wide windows while preserving the full table height. */}
          <div
            ref={contentRef}
            key={`${activeRuntime}:${pathname}`}
            className='nvmd-page-enter mx-auto h-full min-h-0 w-full max-w-6xl'
          >
            <Outlet />
          </div>
        </main>
        {navPosition === NavPosition.Right && (
          <HeaderNav activeRuntime={activeRuntime} navSide='right' />
        )}
      </div>
    </SidebarProvider>
  );
};

function HeaderNav({
  activeRuntime,
  navSide,
}: {
  activeRuntime: RuntimeTab;
  navSide: 'left' | 'right';
}) {
  const platform = getSystem();

  return (
    <header
      data-tauri-drag-region
      className={cn(
        surfaceClassName,
        'flex h-full w-40 shrink-0 select-none flex-col p-2',
        navSide === 'left' ? 'rounded-l-xl' : 'rounded-r-xl',
      )}
    >
      <RuntimeNav activeRuntime={activeRuntime} />
      {platform !== 'macos' && (
        <div className='mt-auto flex flex-wrap justify-center gap-1 border-t border-border/50 pt-2'>
          {[
            ...(platform === 'windows'
              ? [{ key: 'env-vars', component: <EnvVarsButton /> }]
              : []),
            { key: 'update', component: <UpdateButton /> },
            { key: 'theme', component: <ThemeCustomizer /> },
            { key: 'tip', component: <Tip /> },
            { key: 'configuration', component: <Configuration /> },
            { key: 'setting', component: <Setting /> },
          ].map(({ key, component }) => (
            <div key={key}>{component}</div>
          ))}
        </div>
      )}
    </header>
  );
}

function RuntimeNav({ activeRuntime }: { activeRuntime: RuntimeTab }) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <div
      role='tablist'
      aria-label='Runtime'
      className='flex min-h-0 flex-col gap-1'
    >
      {RUNTIME_TABS.map(({ key, label, icon: Icon, translation }) => {
        const selected = activeRuntime === key;
        return (
          <Button
            key={key}
            role='tab'
            aria-selected={selected}
            data-state={selected ? 'active' : 'inactive'}
            variant='ghost'
            size='sm'
            onClick={() => {
              if (key === 'jdk') navigate('/jdk');
              else if (key === 'cloudProject') navigate('/cloud-project');
              else if (key === 'memo') navigate('/memos');
              else if (key === 'feHelper') navigate('/fehelper');
              else if (key === 'bookmark') navigate('/bookmarks');
              else if (key === 'novel') navigate('/novels');
              else if (activeRuntime !== 'node') navigate('/versions');
            }}
            className={cn(
              'h-9 w-full justify-start gap-2 rounded-lg px-3 text-xs',
              'font-medium tracking-wide transition-colors motion-reduce:transition-none',
              selected
                ? 'bg-muted text-foreground shadow-sm ring-1 ring-border/60 ring-inset hover:bg-muted'
                : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
            )}
          >
            <Icon className='size-4' strokeWidth={1.7} aria-hidden='true' />
            {translation ? t(key) : label}
          </Button>
        );
      })}
    </div>
  );
}

export default Home;
