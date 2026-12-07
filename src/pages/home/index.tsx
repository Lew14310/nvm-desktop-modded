import { ThemeCustomizer } from '@/components/theme-customizer';
import { GlobalEnvironment } from '@/components/global-environment';
import { UpdateButton } from '@/components/update-button';
import { EnvVarsButton } from '@/components/env-vars-button';
import { Button } from '@/components/ui';
import { SidebarProvider, useSidebar } from '@/components/ui/sidebar';
import {
  BookOpen,
  Coffee,
  FolderGit2,
  FolderTree,
  Folder,
  HardDrive,
  Layers,
  NotebookPen,
  Puzzle,
  Terminal,
  Wrench,
} from 'lucide-react';
import { lazy, useEffect, useRef } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';

import { cn, getSystem } from '@/lib/utils';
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
  { key: 'node', label: 'NODE', icon: Terminal, translation: false },
  { key: 'jdk', label: 'JDK', icon: Coffee, translation: false },
  {
    key: 'cloudProject',
    label: 'Cloud project',
    icon: FolderGit2,
    translation: true,
  },
  {
    key: 'itTools',
    label: 'it-tools工具箱',
    icon: Wrench,
    translation: false,
  },
  {
    key: 'memo',
    label: '备忘录',
    icon: NotebookPen,
    translation: false,
  },
  {
    key: 'feHelper',
    label: 'FeHelper',
    icon: Puzzle,
    translation: false,
  },
  {
    key: 'novel',
    label: 'Novel',
    icon: BookOpen,
    translation: true,
  },
] as const;

const RUNTIME_TABS_CONTENT = [
  //所有版本
  { path: '/versions', icon: Layers, key: 'Versions', label: 'Versions' },
  //已经安装
  { path: '/installed', icon: HardDrive, key: 'Installed', label: 'Installed' },
  //项目
  { path: '/projects', icon: Folder, key: 'Projects', label: 'Projects' },
  //分组
  { path: '/groups', icon: FolderTree, key: 'Groups', label: 'Groups' },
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
  const isItTools = pathname.startsWith('/it-tools');
  const isFeHelper = pathname.startsWith('/fehelper');
  const activeRuntime: RuntimeTab = isItTools
    ? 'itTools'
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
  const activeRuntimes = RUNTIME_TABS_CONTENT.find(
    ({ path }) => path === pathname,
  )?.key;

  // Replay the enter animation on every switch. The wrapper is keyed by route
  // too, but a leftover element would silently skip the transition, and a hard
  // cut is exactly what this is meant to avoid.
  const contentRef = useRef<HTMLDivElement>(null);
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
      <div className='flex min-h-0 min-w-0 flex-1 gap-2 p-2 md:pl-0'>
        {navPosition === NavPosition.Left && (
          <HeaderNav activeRuntime={activeRuntime} />
        )}
        <main
          className={cn(
            surfaceClassName,
            'min-h-0 min-w-0 flex-1 overflow-hidden rounded-xl px-4 pt-2',
          )}
        >
          <div className='flex flex-wrap items-center gap-2'>
            {activeRuntime === 'node' && (
              <div
                role='tablist'
                aria-label={t('Versions')}
                className='flex min-w-0 items-center gap-1'
              >
                {RUNTIME_TABS_CONTENT.map(
                  ({ key, label, icon: Icon, path }) => {
                    const selected = activeRuntimes === key;
                    return (
                      <SidebarLink
                        key={key}
                        to={path}
                        aria-label={t(label)}
                        aria-current={pathname === path ? 'page' : undefined}
                      >
                        <Button
                          role='tab'
                          aria-selected={selected}
                          data-state={selected ? 'active' : 'inactive'}
                          variant='ghost'
                          size='sm'
                          className={cn(
                            'h-7 min-w-11 gap-1.5 px-2 text-xs font-medium tracking-wide transition-colors motion-reduce:transition-none',
                            selected
                              ? 'bg-muted text-foreground shadow-sm ring-1 ring-border/60 ring-inset hover:bg-muted'
                              : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                          )}
                        >
                          <Icon
                            className='size-4'
                            strokeWidth={1.7}
                            aria-hidden='true'
                          />
                          {t(label)}
                        </Button>
                      </SidebarLink>
                    );
                  },
                )}
              </div>
            )}
            {activeRuntime === 'node' && (
              <div className='ml-auto shrink-0'>
                <GlobalEnvironment />
              </div>
            )}
          </div>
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
          <HeaderNav activeRuntime={activeRuntime} />
        )}
      </div>
    </SidebarProvider>
  );
};

function HeaderNav({ activeRuntime }: { activeRuntime: RuntimeTab }) {
  const platform = getSystem();

  return (
    <header
      data-tauri-drag-region
      className={cn(
        surfaceClassName,
        'flex h-full w-40 shrink-0 select-none flex-col rounded-xl p-2',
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
              else if (key === 'itTools') navigate('/it-tools');
              else if (key === 'memo') navigate('/memos');
              else if (key === 'feHelper') navigate('/fehelper');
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

function SidebarLink({ onClick, ...props }: React.ComponentProps<typeof Link>) {
  const { isMobile, setOpenMobile } = useSidebar();
  return (
    <Link
      {...props}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented && isMobile) setOpenMobile(false);
      }}
    />
  );
}

export default Home;
