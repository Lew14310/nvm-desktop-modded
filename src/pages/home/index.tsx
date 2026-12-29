import { getVersion } from '@tauri-apps/api/app';
import { listen } from '@tauri-apps/api/event';
import { Moon, Sun, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation, useMatches, useNavigate } from 'react-router';
import { toast } from 'sonner';

import { useAppContext } from '@/app-context';
import { FlowBackground } from '@/components/flow-background';
import { Snow } from '@/components/snow';
import { TerminalDock } from '@/components/terminal-dock';
import { attachHorizontalWheel } from '@/lib/horizontal-wheel';
import { applySurfacePrefs, SURFACE_CHANGED } from '@/lib/surface-prefs';
import { comboFromEvent, formatCombo } from '@/lib/launcher-hotkey';
import { resolveHidden, resolveNav } from '@/lib/nav-order';
import {
  animateThemeIcon,
  isDarkTheme,
  runThemeSwitch,
} from '@/lib/theme-transition';
import { APP_VERSION } from '@/lib/app-version';
import { applyTheme, cn } from '@/lib/utils';
import { getCurrent } from '@/services/api';
import {
  bookmarkList,
  clipboardList,
  hidePanel,
  launcherOpen,
  launcherOverview,
  memoList,
  vCurrent,
} from '@/services/cmds';
import { SystemTheme, Themes } from '@/types';
import { AppTile } from './app-tile';
import {
  LauncherSearch,
  type LauncherSearchHandle,
  type PalettePage,
} from './launcher-search';
import { NAV_ITEMS, type NavItem, type NavKey } from './nav-items';
import Onboarding from './onboarding';
import { SidebarUpdateCard } from './sidebar-update-card';

/** 头部快捷条最多取多少条常用软件 */
const FAVORITES_LIMIT = 100;

type PageMeta = {
  title: string;
  literal?: boolean;
  desc: string;
};

const PAGE_META: Record<NavKey, PageMeta> = {
  bookmark: { title: 'bookmark', desc: 'Page-Desc-Bookmarks' },
  node: { title: 'NODE', literal: true, desc: 'Page-Desc-Node' },
  jdk: { title: 'JDK', literal: true, desc: 'Page-Desc-Jdk' },
  cloudProject: { title: 'cloudProject', desc: 'Page-Desc-Cloud' },
  memo: { title: 'memo', desc: 'Page-Desc-Memo' },
  clipboard: { title: 'clipboard', desc: 'Page-Desc-Clipboard' },
  tools: { title: 'Tools', desc: 'Page-Desc-Tools' },
  commands: { title: 'commands', desc: 'Page-Desc-Commands' },
  netlog: { title: 'netlog', desc: 'Page-Desc-Netlog' },
  novel: { title: 'novel', desc: 'Page-Desc-Novel' },
  setting: { title: 'Setting', desc: 'Page-Desc-Setting' },
  'env-vars': { title: 'Tools', desc: 'Page-Desc-Tools' },
};

/** 侧栏分组：按设计稿分成工作台 / 记录 / 工具，其余（设置等）沉底 */
const NAV_GROUPS: {
  id: string;
  labelKey: string;
  keys: NavKey[];
}[] = [
  {
    id: 'workbench',
    labelKey: 'Nav-Group-Workbench',
    keys: ['bookmark', 'node', 'jdk', 'cloudProject'],
  },
  {
    id: 'records',
    labelKey: 'Nav-Group-Records',
    keys: ['memo', 'clipboard', 'novel'],
  },
  {
    id: 'tools',
    labelKey: 'Nav-Group-Tools',
    keys: ['tools', 'commands', 'netlog'],
  },
];

const GROUPED_KEYS = new Set<NavKey>(NAV_GROUPS.flatMap((group) => group.keys));

/** 当前高亮项：路由前缀 → 导航 key。 */
function activeNavKey(pathname: string): NavKey {
  if (pathname.startsWith('/bookmarks')) return 'bookmark';
  if (pathname.startsWith('/tools')) return 'tools';
  if (pathname.startsWith('/commands')) return 'commands';
  if (pathname.startsWith('/netlog')) return 'netlog';
  if (pathname.startsWith('/novels')) return 'novel';
  if (pathname.startsWith('/memos')) return 'memo';
  if (pathname.startsWith('/clipboard')) return 'clipboard';
  if (pathname.startsWith('/cloud-project')) return 'cloudProject';
  if (pathname.startsWith('/jdk')) return 'jdk';
  // 主题 / 提示 / 配置 / AI 联动 / 收藏夹配置 是「设置」的二级菜单，一级高亮都落在设置上
  if (
    pathname.startsWith('/setting') ||
    pathname.startsWith('/translation') ||
    pathname.startsWith('/theme') ||
    pathname.startsWith('/tip') ||
    pathname.startsWith('/configuration') ||
    pathname.startsWith('/mcp') ||
    pathname.startsWith('/launcher') ||
    pathname.startsWith('/menu')
  )
    return 'setting';
  return 'node';
}

function shortNodeVersion(version: string) {
  const match = /^v?(\d+)\.(\d+)/.exec(version.trim());
  return match ? `v${match[1]}.${match[2]}` : version.trim();
}

const Home: React.FC = () => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { settings, updateSetting } = useAppContext();
  const navigate = useNavigate();
  // 网页版 IDE 是独立路由（/:项目名，id 为 web-ide）：隐藏侧栏与启动栏，让页面铺满
  const matches = useMatches();
  const isWebIde = matches.some((match) => match.id === 'web-ide');
  const activeNav = activeNavKey(pathname);

  // 启动后落到设置里的默认菜单：路由的 initialEntries 写死 /bookmarks，
  // 挂载时补跳一次；之后设置再变也不把用户从当前页弹走。
  const bootNavRef = useRef(false);
  useEffect(() => {
    if (bootNavRef.current) return;
    bootNavRef.current = true;
    // 网页 IDE 是直达页面（new tab 打开的 /项目名），不要被默认菜单兜底跳走
    if (isWebIde) return;
    const key = settings.default_nav?.trim();
    if (!key) return;
    const visible = resolveNav(
      NAV_ITEMS,
      settings.nav_order,
      resolveHidden(settings.nav_hidden),
    ).filter((item) => item.path);
    const target = visible.find((item) => item.key === key) ?? visible[0];
    if (target?.path && target.path !== pathname) {
      navigate(target.path, { replace: true });
    }
  }, [
    isWebIde,
    navigate,
    pathname,
    settings.default_nav,
    settings.nav_order,
    settings.nav_hidden,
  ]);

  // Replay the enter animation on every page switch (keyed by top-level nav).
  const contentRef = useRef<HTMLDivElement>(null);
  const primedRef = useRef(false);
  const lastDirRef = useRef(-1);

  useEffect(() => {
    const node = contentRef.current;
    if (!node) return;
    if (!primedRef.current) {
      primedRef.current = true;
      return;
    }
    let dir = Math.floor(Math.random() * 8);
    if (dir === lastDirRef.current) {
      dir = (dir + 1 + Math.floor(Math.random() * 7)) % 8;
    }
    lastDirRef.current = dir;
    node.dataset.enterDir = String(dir);

    node.classList.remove('nvmd-page-enter');
    node.getBoundingClientRect();
    node.classList.add('nvmd-page-enter');
    const settled = (event: AnimationEvent) => {
      if (event.target !== node) return;
      node.classList.remove('nvmd-page-enter');
    };
    node.addEventListener('animationend', settled);
    const fallback = setTimeout(
      () => node.classList.remove('nvmd-page-enter'),
      700,
    );
    return () => {
      node.removeEventListener('animationend', settled);
      clearTimeout(fallback);
    };
  }, [activeNav]);

  const searchRef = useRef<LauncherSearchHandle>(null);
  const themeBtnRef = useRef<HTMLButtonElement>(null);

  // 常用软件（按置顶 + 打开次数排序）
  const [favorites, setFavorites] = useState<Nvmd.LauncherHit[]>([]);
  const [hotkeysOn, setHotkeysOn] = useState(true);

  const refreshFavorites = useCallback(async () => {
    try {
      const overview = await launcherOverview(FAVORITES_LIMIT);
      setFavorites(overview.apps);
      setHotkeysOn(overview.hotkeys);
    } catch {
      // 读不到记录就当没有常用软件，不影响搜索
    }
  }, []);

  // 侧栏计数与当前 Node 版本
  const [counts, setCounts] = useState<{
    bookmarks?: number;
    memos?: number;
    clipboard?: number;
    nodeVersion?: string;
  }>({});
  const refreshCounts = useCallback(async () => {
    const [bookmarks, memos, clips, current] = await Promise.allSettled([
      bookmarkList(),
      memoList(),
      clipboardList(),
      vCurrent(false),
    ]);
    setCounts({
      bookmarks:
        bookmarks.status === 'fulfilled' && Array.isArray(bookmarks.value)
          ? bookmarks.value.length
          : undefined,
      memos:
        memos.status === 'fulfilled' && Array.isArray(memos.value)
          ? memos.value.length
          : undefined,
      clipboard:
        clips.status === 'fulfilled' && Array.isArray(clips.value)
          ? clips.value.length
          : undefined,
      nodeVersion:
        current.status === 'fulfilled' && typeof current.value === 'string'
          ? current.value
          : undefined,
    });
  }, []);

  // 应用版本（品牌副标题 + 兜底）
  const [version, setVersion] = useState(APP_VERSION);
  useEffect(() => {
    let cancelled = false;
    getVersion()
      .then((value) => {
        if (!cancelled && value) setVersion(value);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // 搜索框默认常驻聚焦、输入即下拉；外部快捷键只负责把焦点交给它
  const focusSearch = useCallback((select = false) => {
    searchRef.current?.focus(select);
  }, []);

  const openFavorite = useCallback(
    async (path: string) => {
      // 先收面板再开程序：面板置顶，留着会把新窗口压在下面
      void hidePanel();
      try {
        await launcherOpen(path);
      } catch {
        toast.error(t('Launcher-Open-Failed'));
      }
      void refreshFavorites();
    },
    [refreshFavorites, t],
  );

  // 打开搜索结果：同 openFavorite，并从结果列表里按 hit 触发
  const openHit = useCallback(
    (hit?: Nvmd.LauncherHit) => {
      if (!hit) return;
      void openFavorite(hit.path);
    },
    [openFavorite],
  );

  // 面板内快捷键：只在这个 webview 有焦点时才收事件
  useEffect(() => {
    // 网页 IDE 页面自己设置标题（项目名），启动器快捷键也不在编辑器里抢键
    if (isWebIde) return;
    document.title = '首页';
    if (!hotkeysOn) return;
    const map = new Map<string, string>();
    for (const app of favorites) {
      if (app.shortcut) map.set(app.shortcut, app.path);
    }
    if (!map.size) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const combo = comboFromEvent(event);
      if (!combo) return;
      const path = map.get(combo);
      if (!path) return;
      event.preventDefault();
      void openFavorite(path);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [hotkeysOn, favorites, openFavorite, isWebIde]);

  // 全局快捷键：Ctrl/⌘+K、Alt+Space 聚焦搜索框；不在输入时直接打字也把首字送进搜索框
  useEffect(() => {
    // 网页 IDE 页面里键盘归编辑器：不能让单键输入被拿去聚焦搜索框
    if (isWebIde) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      const target = event.target as HTMLElement | null;
      const editing =
        !!target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          // Monaco 新版用 EditContext 接管输入，事件目标是普通 div（不是 textarea）
          'editContext' in target ||
          !!target.closest?.('.monaco-editor'));
      const mod = event.ctrlKey || event.metaKey;

      if (
        mod &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'k'
      ) {
        event.preventDefault();
        focusSearch(true);
        return;
      }
      if (event.altKey && (event.code === 'Space' || event.key === ' ')) {
        event.preventDefault();
        focusSearch(true);
        return;
      }
      if (editing || mod || event.altKey) return;
      if (event.key.length === 1 && event.key !== ' ') {
        event.preventDefault();
        searchRef.current?.focusWithSeed(event.key);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusSearch, isWebIde]);

  useEffect(() => {
    // 开发窗口不渲染首页启动器，不用拉常用软件与侧栏计数
    if (isWebIde) return;
    const prime = window.setTimeout(() => {
      void refreshFavorites();
      void refreshCounts();
    }, 0);
    let disposed = false;
    let off: (() => void) | undefined;

    // 每次面板露面：把焦点放回搜索框，并对一次常用软件/计数
    void listen('nvmd-panel-shown', () => {
      window.setTimeout(() => focusSearch(), 0);
      void refreshFavorites();
      void refreshCounts();
    })
      .then((fn) => {
        if (disposed) fn();
        else off = fn;
      })
      .catch(() => {});

    const onFocus = () => {
      void refreshFavorites();
      void refreshCounts();
    };
    window.addEventListener('focus', onFocus);

    return () => {
      window.clearTimeout(prime);
      disposed = true;
      off?.();
      window.removeEventListener('focus', onFocus);
    };
  }, [refreshFavorites, refreshCounts, focusSearch, isWebIde]);

  // 面板 / 卡片透明度与模糊度：主题页调整后写入 CSS 变量
  useEffect(() => {
    applySurfacePrefs();
    const onChange = () => applySurfacePrefs();
    window.addEventListener(SURFACE_CHANGED, onChange);
    return () => window.removeEventListener(SURFACE_CHANGED, onChange);
  }, []);

  useEffect(() => {
    const unlisted = getCurrent().listen<string>(
      'nvm-desktop://app-migration-error',
      async () => {
        toast.error(t('Migration-error'), { duration: 8000 });
      },
    );
    return () => {
      unlisted.then((fn) => fn());
    };
  }, [t]);

  // 顶栏主题按钮：随机遮罩动效 + 写入设置
  useEffect(() => {
    const onSwitched = () => animateThemeIcon(themeBtnRef.current);
    window.addEventListener('nvmd-theme-switched', onSwitched);
    return () => window.removeEventListener('nvmd-theme-switched', onSwitched);
  }, []);

  const toggleTheme = () => {
    const nextIsDark = !isDarkTheme();
    const nextTheme = nextIsDark ? Themes.Dark : Themes.Light;
    runThemeSwitch({
      trigger: themeBtnRef.current,
      nextIsDark,
      mutate: () =>
        applyTheme(nextIsDark ? SystemTheme.Dark : SystemTheme.Light),
    });
    void updateSetting({ ...settings, theme: nextTheme }).catch((err) =>
      toast.error(String(err)),
    );
  };

  // 导航：保持自定义顺序 / 显隐，再按设计稿分组
  const resolvedNav = resolveNav(
    NAV_ITEMS,
    settings.nav_order,
    resolveHidden(settings.nav_hidden),
  );
  const labelOf = (item: NavItem) =>
    item.literal ? item.label : t(item.label);

  const grouped = NAV_GROUPS.map((group) => ({
    ...group,
    items: resolvedNav.filter((item) => group.keys.includes(item.key)),
  })).filter((group) => group.items.length > 0);
  const bottomItems = resolvedNav.filter((item) => !GROUPED_KEYS.has(item.key));

  const palettePages: PalettePage[] = resolvedNav
    .filter((item) => item.path)
    .map((item) => ({
      key: item.key,
      label: labelOf(item),
      path: item.path as string,
      icon: item.icon,
    }));

  const meta = PAGE_META[activeNav] ?? PAGE_META.node;
  const pageTitle = meta.literal ? meta.title : t(meta.title);
  const pageDesc = t(meta.desc);

  const navBadge = (key: NavKey) => {
    if (key === 'node') {
      const value = counts.nodeVersion?.trim();
      if (!value) return null;
      return <span className='nvmd-nav-pill'>{shortNodeVersion(value)}</span>;
    }
    const count =
      key === 'bookmark'
        ? counts.bookmarks
        : key === 'memo'
          ? counts.memos
          : key === 'clipboard'
            ? counts.clipboard
            : undefined;
    if (count === undefined) return null;
    return <span className='nvmd-nav-count'>{count}</span>;
  };

  const renderNavItem = (item: NavItem) => {
    const Icon: LucideIcon = item.icon;
    const selected = activeNav === item.key;
    const label = labelOf(item);
    return (
      <button
        key={item.key}
        type='button'
        title={label}
        aria-current={selected ? 'page' : undefined}
        className={cn('nvmd-nav-item', selected && 'active')}
        onClick={() => {
          if (item.path) navigate(item.path);
        }}
      >
        <Icon strokeWidth={1.7} aria-hidden='true' />
        <span className='nvmd-nav-name'>{label}</span>
        {navBadge(item.key)}
      </button>
    );
  };

  return (
    <div
      className={cn(
        'nvmd-home relative h-dvh w-full overflow-hidden',
        isWebIde && 'is-web-ide-open',
      )}
    >
      {!isWebIde && <FlowBackground />}
      <div className='nvmd-app'>
        <aside className='nvmd-sidebar' data-tauri-drag-region>
          <div className='nvmd-brand-row' data-tauri-drag-region>
            <span className='nvmd-brand-mark' aria-hidden='true'>
              <svg
                viewBox='0 0 24 24'
                fill='none'
                stroke='currentColor'
                strokeWidth='2.2'
                strokeLinecap='round'
                strokeLinejoin='round'
              >
                <path d='M5 19V5l14 14V5' />
              </svg>
            </span>
            <div className='nvmd-brand-text'>
              <strong>NVM Desktop</strong>
              <span>
                v{version} · {t('Brand-Tagline')}
              </span>
            </div>
          </div>

          <nav className='nvmd-nav' aria-label={t('Nav-Aria')}>
            {grouped.map((group) => (
              <div key={group.id} className='contents'>
                <div className='nvmd-nav-label'>{t(group.labelKey)}</div>
                {group.items.map(renderNavItem)}
              </div>
            ))}
            <div className='nvmd-nav-spacer' />
            <div className='nvmd-side-divider' />
            {bottomItems.map(renderNavItem)}
          </nav>

          <SidebarUpdateCard />
        </aside>

        <section className='nvmd-content'>
          {/* 常驻启动栏：搜索入口 + 常用软件 + 主题切换，切换任何页面都不消失 */}
          <div
            className='nvmd-launcher'
            role='toolbar'
            aria-label={t('Common-Apps')}
            data-tauri-drag-region
          >
            <LauncherSearch
              ref={searchRef}
              favorites={favorites}
              pages={palettePages}
              onOpenHit={openHit}
              onOpenPage={(path) => {
                navigate(path);
              }}
            />
            <div className='nvmd-pinned-apps' ref={attachHorizontalWheel}>
              {favorites.slice(0, 12).map((app) => (
                <button
                  key={app.path}
                  type='button'
                  title={
                    app.shortcut
                      ? `${app.path}\n${formatCombo(app.shortcut)}`
                      : app.path
                  }
                  className='nvmd-pinned'
                  onClick={() => void openFavorite(app.path)}
                >
                  <AppTile hit={app} className='nvmd-pin-ico' />
                  <span className='nvmd-pin-name'>{app.name}</span>
                  {app.shortcut && <kbd>{formatCombo(app.shortcut)}</kbd>}
                </button>
              ))}
            </div>
            <button
              ref={themeBtnRef}
              type='button'
              className='nvmd-icon-btn nvmd-launcher-theme'
              title={`${t('Theme-Toggle')} (Ctrl + Shift + L)`}
              aria-label={t('Theme-Toggle')}
              onClick={toggleTheme}
            >
              <Moon
                className='nvmd-only-light'
                data-theme-icon
                aria-hidden='true'
              />
              <Sun
                className='nvmd-only-dark'
                data-theme-icon
                aria-hidden='true'
              />
            </button>
          </div>

          {![
            'bookmark',
            'node',
            'jdk',
            'cloudProject',
            'memo',
            'clipboard',
            'tools',
            'commands',
            'netlog',
            'setting',
          ].includes(activeNav) && (
            <header className='nvmd-topbar' data-tauri-drag-region>
              <div className='nvmd-topbar-title'>
                <h2>{pageTitle}</h2>
                <p>{pageDesc}</p>
              </div>
            </header>
          )}

          <div className='nvmd-pages'>
            <div
              ref={contentRef}
              key={activeNav}
              className={cn(
                'nvmd-page',
                activeNav === 'bookmark' && 'nvmd-page--bookmark',
              )}
            >
              <Outlet />
            </div>
          </div>
          <TerminalDock docked={isWebIde} />
        </section>
      </div>

      {!isWebIde && <Snow />}
      {/* 引导常驻挂载：首次启动自动弹，「提示」页点重播也靠它；网页 IDE 是独立页面不弹 */}
      {!isWebIde && <Onboarding />}
    </div>
  );
};

export default Home;
