import { Button } from '@/components/ui';
import { SidebarProvider } from '@/components/ui/sidebar';
import {
  BookOpen,
  Coffee,
  FolderGit2,
  NotebookPen,
  Search,
  Settings,
  Star,
  Terminal,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';

import { listen } from '@tauri-apps/api/event';
import { cn } from '@/lib/utils';
import {
  applyBackgroundAlpha,
  backgroundState,
  currentBackgroundSrc,
} from '@/lib/background';
import { getCurrent } from '@/services/api';
import {
  launcherOpen,
  launcherOverview,
  launcherSearch,
} from '@/services/cmds';
import { comboFromEvent, formatCombo } from '@/lib/launcher-hotkey';
import { useAppContext } from '@/app-context';
import { NavPosition } from '@/types';
import { useTranslation } from 'react-i18next';
import Onboarding from './onboarding';
import { LauncherGlyph } from './launcher-glyph';

// Each panel is its own sheet of glass over the OS-frosted window behind it.
const surfaceClassName = 'glass-panel';

/**
 * 强制回流：读一次几何量，逼浏览器先把刚写进 style 的改动「落定」。
 * 水滴要重播形变动画时，必须先把 class 摘掉、让回流生效，再加回去，
 * 否则同一个动画帧内摘了又加，浏览器会认为没发生过变化，动画不重播。
 */
const forceReflow = (element: HTMLElement) =>
  void element.getBoundingClientRect();

type NavKey =
  | 'bookmark'
  | 'node'
  | 'jdk'
  | 'cloudProject'
  | 'memo'
  | 'tools'
  | 'novel'
  | 'setting'
  | 'env-vars';

type NavItem = {
  key: NavKey;
  /** i18n key；`literal` 为真时直接当文案用（NODE / JDK 这类不翻译） */
  label: string;
  literal?: boolean;
  icon: LucideIcon;
  /** 有 path 的项是路由页，没有的是动作项（如 Windows 环境变量） */
  path?: string;
};

const NAV_ITEMS: NavItem[] = [
  { key: 'bookmark', label: 'bookmark', icon: Star, path: '/bookmarks' },
  {
    key: 'node',
    label: 'NODE',
    literal: true,
    icon: Terminal,
    path: '/versions',
  },
  { key: 'jdk', label: 'JDK', literal: true, icon: Coffee, path: '/jdk' },
  {
    key: 'cloudProject',
    label: 'cloudProject',
    icon: FolderGit2,
    path: '/cloud-project',
  },
  { key: 'memo', label: 'memo', icon: NotebookPen, path: '/memos' },
  { key: 'tools', label: 'Tools', icon: Wrench, path: '/tools' },
  { key: 'novel', label: 'novel', icon: BookOpen, path: '/novels' },
  // 设置底下是二级菜单（设置 / 主题 / 提示 / 配置），见 setting-tabs.tsx。
  // 「版本与更新」已经并入设置页（UpdatePanel 就在 setting.tsx 里），不再单独占一栏。
  { key: 'setting', label: 'Setting', icon: Settings, path: '/setting' },
];

const Home: React.FC = () => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { settings } = useAppContext();

  // Old settings may still hold `top`/`bottom`; unknown values fall back left.
  const navPosition =
    settings.nav_position === NavPosition.Right
      ? NavPosition.Right
      : settings.nav_position === NavPosition.Top
        ? NavPosition.Top
        : settings.nav_position === NavPosition.Bottom
          ? NavPosition.Bottom
          : NavPosition.Left;

  const activeNav = activeNavKey(pathname);

  // Replay the enter animation on every page switch. The wrapper is keyed by
  // the top-level nav key only, so tabs inside a page (node 的版本/已安装/项目/分组)
  // swap content without replaying the whole-page transition.
  const contentRef = useRef<HTMLDivElement>(null);
  // 首次打开不播入场动画：应用启动时整块从某个方位闪进来太吵。
  const primedRef = useRef(false);
  // 上一次的切入方位。不能存在 DOM 上——容器按 activeNav 重新挂载，dataset 会跟着丢。
  const lastDirRef = useRef(-1);

  // 只有快捷键唤起才显示顶部那条「搜索系统软件」；托盘唤起保持原布局。
  // 后端在 show 之前先发模式事件，所以这里设好状态再露面，不会闪一帧。
  const [shortcutMode, setShortcutMode] = useState(false);
  const launcherRef = useRef<HTMLInputElement>(null);

  // 启动器：查询串、结果、当前选中项。输入防抖 180ms，避免每敲一个字都扫一次盘。
  const [launcherQuery, setLauncherQuery] = useState('');
  const [launcherHits, setLauncherHits] = useState<Nvmd.LauncherHit[]>([]);
  const [launcherActive, setLauncherActive] = useState(0);
  const launcherSeq = useRef(0); // 乱序保护：只认最后一次查询的结果

  // 常用软件（按置顶 + 打开次数排序，最多 10 条）：头部快捷条和面板内快捷键共用
  const [favorites, setFavorites] = useState<Nvmd.LauncherHit[]>([]);
  const [hotkeysOn, setHotkeysOn] = useState(true);

  const refreshFavorites = useCallback(async () => {
    try {
      const overview = await launcherOverview(10);
      setFavorites(overview.apps);
      setHotkeysOn(overview.hotkeys);
    } catch {
      // 读不到记录就当没有常用软件，不影响搜索
    }
  }, []);

  /** 从快捷条 / 快捷键打开：同样要刷新计数，否则排序跟不上 */
  const openFavorite = useCallback(
    async (path: string) => {
      try {
        await launcherOpen(path);
      } catch {
        toast.error(t('Launcher-Open-Failed'));
      }
      void refreshFavorites();
    },
    [refreshFavorites, t],
  );

  // 面板内快捷键：只在这个 webview 有焦点时才收事件，面板收起后按键归别的程序
  useEffect(() => {
    if (!shortcutMode || !hotkeysOn) return;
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
      setLauncherQuery('');
      setLauncherHits([]);
      void openFavorite(path);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [shortcutMode, hotkeysOn, favorites, openFavorite]);

  useEffect(() => {
    const query = launcherQuery.trim();
    // 空查询不发起搜索；结果/选中项的清空由事件回调（输入、唤起、打开）负责。
    if (!shortcutMode || !query) return;
    const seq = ++launcherSeq.current;
    const timer = window.setTimeout(() => {
      launcherSearch(query)
        .then((hits) => {
          if (seq !== launcherSeq.current) return; // 已被更新的查询覆盖
          setLauncherHits(hits);
          setLauncherActive(0);
        })
        .catch(() => {
          if (seq === launcherSeq.current) setLauncherHits([]);
        });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [launcherQuery, shortcutMode]);

  // 打开结果：用系统默认方式，随后清空查询；计数变了顺手刷新头部快捷条
  const openHit = (hit?: Nvmd.LauncherHit) => {
    if (!hit) return;
    launcherOpen(hit.path)
      .catch(() => toast.error(t('Launcher-Open-Failed')))
      .finally(() => void refreshFavorites());
    setLauncherQuery('');
    setLauncherHits([]);
  };

  const onLauncherKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setLauncherActive((i) =>
        launcherHits.length ? (i + 1) % launcherHits.length : 0,
      );
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setLauncherActive((i) =>
        launcherHits.length
          ? (i - 1 + launcherHits.length) % launcherHits.length
          : 0,
      );
    } else if (event.key === 'Enter') {
      event.preventDefault();
      openHit(launcherHits[launcherActive]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setLauncherQuery('');
      setLauncherHits([]);
    }
  };

  useEffect(() => {
    let disposed = false;
    const offs: Array<() => void> = [];
    const keep = (off: () => void) => {
      if (disposed) off();
      else offs.push(off);
    };

    // show 之前先切布局，避免窗口露面后再跳一下
    void listen<boolean>('nvmd-panel-mode', ({ payload }) => {
      setShortcutMode(payload);
      if (payload) {
        // 每次快捷键唤起都从空白开始，不残留上次的搜索词与结果
        launcherSeq.current++;
        setLauncherQuery('');
        setLauncherHits([]);
        setLauncherActive(0);
        // 计数/置顶可能刚在设置页改过，唤起时对一次账
        void refreshFavorites();
      }
    })
      .then(keep)
      .catch(() => {});

    // 聚焦必须等窗口真正可见：隐藏的 WebView 里 focus() 不生效。
    // setTimeout(0) 是宏任务，保证 React 已经把上面那次 setState 提交成 DOM。
    void listen('nvmd-panel-shown', () => {
      window.setTimeout(() => launcherRef.current?.focus(), 0);
    })
      .then(keep)
      .catch(() => {});

    return () => {
      disposed = true;
      offs.forEach((off) => off());
    };
  }, [refreshFavorites]);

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
    // 首帧只做「上膛」，不播动画
    if (!primedRef.current) {
      primedRef.current = true;
      return;
    }
    // 八个方位随机切入；和上一次撞上就顺移一格，避免连续同一侧
    let dir = Math.floor(Math.random() * 8);
    if (dir === lastDirRef.current) {
      dir = (dir + 1 + Math.floor(Math.random() * 7)) % 8;
    }
    lastDirRef.current = dir;
    node.dataset.enterDir = String(dir);

    node.classList.remove('nvmd-page-enter');
    // Force a reflow so the removed animation name is actually committed.
    node.getBoundingClientRect();
    node.classList.add('nvmd-page-enter');
    // Drop the class once it settles: a filled animation keeps an identity
    // transform applied, which would make this wrapper the containing block
    // for every `fixed` layer the pages render. Blocks inside animate too, so
    // only the wrapper's own animationend counts.
    const settled = (event: AnimationEvent) => {
      if (event.target !== node) return;
      node.classList.remove('nvmd-page-enter');
    };
    node.addEventListener('animationend', settled);
    // 动画被中断（快速连点导航）时 animationend 不会来，留个兜底收尾
    const fallback = setTimeout(
      () => node.classList.remove('nvmd-page-enter'),
      700,
    );
    return () => {
      node.removeEventListener('animationend', settled);
      clearTimeout(fallback);
    };
    // 只跟顶层页签走：同一页里的子模块切换不该整页重演
  }, [activeNav]);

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

  const content = (
    <main
      className={cn(
        surfaceClassName,
        'min-h-0 min-w-0 flex-1 overflow-hidden px-4 pt-2',
        navPosition === NavPosition.Left && 'border-l border-border/60',
        navPosition === NavPosition.Right && 'border-r border-border/60',
        navPosition === NavPosition.Top && 'border-t border-border/60',
        navPosition === NavPosition.Bottom && 'border-b border-border/60',
      )}
    >
      {/* Cap reading width on wide windows while preserving the full table height. */}
      <div
        ref={contentRef}
        key={activeNav}
        className='mx-auto h-full min-h-0 w-full max-w-6xl'
      >
        <Outlet />
      </div>
    </main>
  );

  return (
    <>
      {/* 外层竖排：快捷键唤起时顶部多一条整宽搜索栏，内容区 flex-1 吃掉剩余高度。
          窗口总高由后端在设置值之上再加 56px，所以内容区高度保持不变。 */}
      <div className='flex h-svh min-h-0 flex-col overflow-hidden'>
        <SidebarProvider className='min-h-0! flex-1 [--sidebar-width:clamp(13.5rem,15vw,16.5rem)]! [--sidebar-width-icon:3rem]! overflow-hidden'>
          <div
            className={cn(
              'relative isolate flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl',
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
            {shortcutMode && (
              <div className='nvmd-launcher-wrap relative z-30 w-full shrink-0'>
                {/* 常用软件快捷条：按置顶 + 打开次数排，最多 10 个。
                    放在搜索框上方，鼠标点或按各自快捷键都能直接开。 */}
                {favorites.length > 0 && (
                  <div
                    className='nvmd-favs'
                    // 这一条只有横向可滚，但鼠标滚轮发的是 deltaY，
                    // 浏览器不会自动转成横向；不接一下的话滚轮完全推不动。
                    // 滚到两端后不拦事件，剩下的交给外层。
                    onWheel={(event) => {
                      const row = event.currentTarget;
                      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) {
                        return;
                      }
                      const max = row.scrollWidth - row.clientWidth;
                      if (max <= 0) return;
                      const next = Math.min(
                        Math.max(row.scrollLeft + event.deltaY, 0),
                        max,
                      );
                      if (next !== row.scrollLeft) {
                        row.scrollLeft = next;
                        event.stopPropagation();
                      }
                    }}
                  >
                    {favorites.map((app) => (
                      <button
                        key={app.path}
                        type='button'
                        title={
                          app.shortcut
                            ? `${app.path}\n${formatCombo(app.shortcut)}`
                            : app.path
                        }
                        onClick={() => void openFavorite(app.path)}
                        className={cn(
                          'nvmd-fav',
                          app.pinned && 'nvmd-fav-pinned',
                        )}
                      >
                        <LauncherGlyph hit={app} className='size-[18px]' />
                        <span className='nvmd-fav-name'>
                          {app.name}
                          {app.ext && (
                            <span className='nvmd-fav-ext'>.{app.ext}</span>
                          )}
                        </span>
                        {app.shortcut && (
                          <kbd className='nvmd-fav-kbd'>
                            {formatCombo(app.shortcut)}
                          </kbd>
                        )}
                      </button>
                    ))}
                  </div>
                )}
                <div className='glass-panel nvmd-launcher relative flex h-14 w-full items-center px-4'>
                  <Search
                    className='nvmd-launcher-icon pointer-events-none absolute left-4 size-4'
                    strokeWidth={2}
                    aria-hidden='true'
                  />
                  <input
                    ref={launcherRef}
                    type='text'
                    autoFocus
                    value={launcherQuery}
                    onChange={(event) => {
                      const value = event.target.value;
                      setLauncherQuery(value);
                      if (!value.trim()) {
                        launcherSeq.current++; // 作废在途查询
                        setLauncherHits([]);
                        setLauncherActive(0);
                      }
                    }}
                    onKeyDown={onLauncherKeyDown}
                    aria-label={t('Launcher-Placeholder')}
                    placeholder={t('Launcher-Placeholder')}
                    className='nvmd-launcher-input h-full w-full bg-transparent text-sm outline-none'
                  />
                  <span
                    className='nvmd-launcher-kbd pointer-events-none absolute right-4 text-[11px]'
                    aria-hidden='true'
                  >
                    {(settings.shortcut?.trim() || 'Alt+Space')
                      .split('+')
                      .map((part) => part.trim())
                      .filter(Boolean)
                      .join(' + ')}
                  </span>
                </div>

                {/* 结果下拉：程序在前、文档在后，绝对定位浮在内容之上。
                    不挂 glass-panel：无背景模式下 .nvmd-clear-bg .glass-panel
                    会把底色清成透明，结果直接压在收藏卡片上读不清。 */}
                {launcherQuery.trim() && (
                  <div className='nvmd-launcher-results absolute inset-x-0 top-full mt-1 max-h-[min(26rem,60vh)] overflow-y-auto overscroll-contain rounded-xl p-1.5'>
                    {launcherHits.length === 0 ? (
                      <div className='px-3 py-6 text-center text-xs text-muted-foreground'>
                        {t('Launcher-No-Result')}
                      </div>
                    ) : (
                      launcherHits.map((hit, index) => {
                        const prev = launcherHits[index - 1];
                        const showAppLabel =
                          hit.kind === 'app' && prev?.kind !== 'app';
                        const showDocLabel =
                          hit.kind === 'doc' && prev?.kind !== 'doc';
                        return (
                          <Fragment key={`${hit.kind}:${hit.path}`}>
                            {(showAppLabel || showDocLabel) && (
                              <div className='nvmd-launcher-group px-2.5 pt-1.5 pb-1 text-[10px] font-medium tracking-wider text-muted-foreground/70'>
                                {showAppLabel
                                  ? t('Launcher-Apps')
                                  : t('Launcher-Docs')}
                              </div>
                            )}
                            <button
                              type='button'
                              onMouseEnter={() => setLauncherActive(index)}
                              onClick={() => openHit(hit)}
                              className={cn(
                                'nvmd-launcher-hit flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors',
                                index === launcherActive
                                  ? 'nvmd-launcher-hit-active bg-primary/12 text-foreground'
                                  : 'text-foreground/80 hover:bg-foreground/5',
                              )}
                            >
                              <LauncherGlyph hit={hit} />
                              <span className='min-w-0 flex-1 truncate'>
                                {hit.name}
                              </span>
                              {hit.pinned && (
                                <Star
                                  className='size-3 shrink-0 fill-current text-primary/70'
                                  aria-hidden='true'
                                />
                              )}
                              {hit.shortcut && (
                                <kbd className='nvmd-launcher-kbd shrink-0 text-[10px]'>
                                  {formatCombo(hit.shortcut)}
                                </kbd>
                              )}
                              <span className='nvmd-launcher-ext shrink-0 text-[10px] text-muted-foreground/60'>
                                {hit.ext.toUpperCase()}
                              </span>
                            </button>
                          </Fragment>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            )}
            <div className='flex min-h-0 min-w-0 flex-1'>
              {navPosition === NavPosition.Top ||
              navPosition === NavPosition.Bottom ? (
                // 上下模式：导航条压在内容一侧，整页变成上下两段
                <div
                  className={cn(
                    'flex min-h-0 min-w-0 flex-1 flex-col',
                    navPosition === NavPosition.Bottom && 'flex-col-reverse',
                  )}
                >
                  <HeaderNav
                    activeNav={activeNav}
                    navSide={
                      navPosition === NavPosition.Bottom ? 'bottom' : 'top'
                    }
                    flatTop={shortcutMode}
                  />
                  {content}
                </div>
              ) : (
                <>
                  {navPosition === NavPosition.Left && (
                    <HeaderNav
                      activeNav={activeNav}
                      navSide='left'
                      flatTop={shortcutMode}
                    />
                  )}
                  {content}
                  {navPosition === NavPosition.Right && (
                    <HeaderNav
                      activeNav={activeNav}
                      navSide='right'
                      flatTop={shortcutMode}
                    />
                  )}
                </>
              )}
            </div>
          </div>
        </SidebarProvider>
      </div>
      {/* 引导是常驻挂载的：首次启动自动弹，「提示」页点重播也靠它 */}
      <Onboarding />
    </>
  );
};

/** 当前高亮项：路由前缀 → 导航 key。 */
function activeNavKey(pathname: string): NavKey {
  if (pathname.startsWith('/bookmarks')) return 'bookmark';
  if (pathname.startsWith('/tools')) return 'tools';
  if (pathname.startsWith('/novels')) return 'novel';
  if (pathname.startsWith('/memos')) return 'memo';
  if (pathname.startsWith('/cloud-project')) return 'cloudProject';
  if (pathname.startsWith('/jdk')) return 'jdk';
  // 主题 / 提示 / 配置 / AI 联动 / 收藏夹配置 是「设置」的二级菜单，一级高亮都落在设置上
  if (
    pathname.startsWith('/setting') ||
    pathname.startsWith('/theme') ||
    pathname.startsWith('/tip') ||
    pathname.startsWith('/configuration') ||
    pathname.startsWith('/mcp') ||
    pathname.startsWith('/launcher')
  )
    return 'setting';
  return 'node';
}

function HeaderNav({
  activeNav,
  navSide,
  flatTop = false,
}: {
  activeNav: NavKey;
  navSide: 'left' | 'right' | 'top' | 'bottom';
  /** 上方已经有搜索栏：去掉自己那半边圆角，否则接缝处会裂出一道弧 */
  flatTop?: boolean;
}) {
  const horizontal = navSide === 'top' || navSide === 'bottom';

  if (horizontal) {
    return (
      <header
        data-tauri-drag-region
        className={cn(
          surfaceClassName,
          'w-full shrink-0 select-none p-2',
          navSide === 'top' ? (flatTop ? '' : 'rounded-t-xl') : 'rounded-b-xl',
        )}
      >
        <NavList activeNav={activeNav} orientation='horizontal' />
      </header>
    );
  }

  // 左右：默认收起成图标轨，只显示图标。占位层宽度固定（w-14），
  // 展开用的是绝对定位浮层（hover 时 w-44），所以鼠标移入拉伸时
  // 是盖在内容上浮出来的，不会把内容挤走。
  const isLeft = navSide === 'left';

  return (
    <div className='relative h-full w-14 shrink-0 self-stretch'>
      <header
        data-tauri-drag-region
        className={cn(
          surfaceClassName,
          'group/nav absolute inset-y-0 z-20 w-14 select-none overflow-hidden p-2',
          // 展开是一段「拉开抽屉」：宽度、圆角、描边、投影走同一条缓出曲线。
          // 不要加 motion-reduce:transition-none——系统开了「减少动态效果」时
          // 会把整条过渡直接关掉，展开就变成硬切，正是之前看着「没有动画」的原因。
          'transition-[width,border-radius,outline-color,filter] duration-[360ms] ease-[cubic-bezier(0.16,1,0.3,1)]',
          // 收起时只圆「贴窗口」那一侧，贴内容那侧留直角——和顶部/底部的
          // rounded-t-xl / rounded-b-xl 一致，否则圆角会和内容面板的直边咬出缺口。
          flatTop
            ? isLeft
              ? 'left-0 rounded-bl-xl'
              : 'right-0 rounded-br-xl'
            : isLeft
              ? 'left-0 rounded-l-xl'
              : 'right-0 rounded-r-xl',
          // 悬停浮起后是一张完整的浮层卡片
          'hover:w-44 hover:rounded-xl hover:outline-1 hover:outline-border/70',
          'hover:[filter:drop-shadow(0_16px_36px_rgb(15_15_25/0.35))]',
          isLeft ? 'left-0' : 'right-0',
        )}
      >
        <NavList activeNav={activeNav} orientation='rail' />
      </header>
    </div>
  );
}

function NavList({
  activeNav,
  orientation,
}: {
  activeNav: NavKey;
  orientation: 'horizontal' | 'rail';
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const horizontal = orientation === 'horizontal';
  const scrollerRef = useTopWheelScroll<HTMLDivElement>(horizontal);

  // 选中块是一颗会走的「水滴」：绝对定位在列表里，位置靠 CSS 变量喂进去。
  // 横排拉 X 轴、竖排拉 Y 轴，两套 keyframes 只差一个轴（见 transitions.css）。
  const dropletRef = useRef<HTMLSpanElement>(null);
  // 上一次摆位时的页签：''＝还没摆过，和当前相同＝重复触发（StrictMode 会跑两遍）
  const lastNavRef = useRef('');

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const droplet = dropletRef.current;
    if (!scroller || !droplet) return;

    /** 走到一半就别让其它信号插队，否则过渡会被瞬间跳过去 */
    let travelUntil = 0;

    /**
     * 用 offset* 而不是 getBoundingClientRect：窗口进场时祖先还挂着 scale 动画，
     * rect 是被缩放过的（首帧会把水滴量成 0.73 倍），offsetWidth/offsetLeft 是纯
     * 布局值，不吃 transform；它也是相对 offsetParent（这个 relative 的列表）的，
     * 滚动时不用再加 scrollLeft。
     */
    const apply = (mode: 'instant' | 'track' | 'drop') => {
      const active = scroller.querySelector<HTMLElement>(
        '[aria-selected="true"]',
      );
      if (!active) return;

      const x = active.offsetLeft;
      const y = active.offsetTop;
      // 上一段还没走完就又换页签：形变要「接力」而不是重播。
      // 重播会 remove/re-add 动画类，shape 瞬间弹回 scale(1) 再重新拉长，肉眼就是闪一下。
      let chaining = false;

      if (mode === 'drop') {
        chaining = performance.now() < travelUntil;
        travelUntil = performance.now() + 520;
        // 拉伸锚点放在「后方」：向右/向下走就锚左边/顶部，色块才会朝目的地
        // 抽长（像被吸过去）；锚在正中就只是原地鼓一下，看不出流动。
        // ★ 方向必须按「此刻真实所在位置」判断，不能用上一次的目标位置：
        //   半途改点别处时上一次目标是旧终点，会把锚点放到反方向、朝后拉。
        const here = new DOMMatrixReadOnly(getComputedStyle(droplet).transform);
        droplet.style.setProperty(
          '--nvmd-tab-origin',
          horizontal
            ? x >= here.m41
              ? '0% 50%'
              : '100% 50%'
            : y >= here.m42
              ? '50% 0%'
              : '50% 100%',
        );
      }

      if (mode === 'instant') droplet.classList.add('nvmd-tab-instant');

      droplet.style.width = `${active.offsetWidth}px`;
      droplet.style.height = `${active.offsetHeight}px`;
      droplet.style.transform = `translate3d(${x}px, ${y}px, 0)`;

      if (mode === 'instant') {
        // 先在「无过渡」状态下把位置提交掉，再放开过渡
        forceReflow(droplet);
        droplet.classList.remove('nvmd-tab-instant');
        return;
      }
      if (mode === 'track') return;

      // 只有换页签才播形变：沿移动轴拉长再回弹；接力时不重播，让它自然跑完
      if (!chaining) {
        droplet.dataset.axis = horizontal ? 'x' : 'y';
        droplet.classList.remove('nvmd-tab-drop');
        forceReflow(droplet);
        droplet.classList.add('nvmd-tab-drop');
      }
    };

    const previous = lastNavRef.current;
    lastNavRef.current = activeNav;
    // 首次就位只摆位（否则会从 0,0 飞过来）；重复触发也只跟位，不播形变
    apply(
      previous === '' ? 'instant' : previous === activeNav ? 'track' : 'drop',
    );

    // 图标轨展开/收起、窗口缩放时按钮一直在变宽，跟住它；
    // 但正在「走」的时候不插队，否则会把过渡顶掉。
    const observer = new ResizeObserver(() => {
      if (performance.now() < travelUntil) return;
      apply('track');
    });
    observer.observe(scroller);

    return () => observer.disconnect();
    // scrollerRef 是 useRef 拿的稳定对象，进依赖只是为了让 lint 满意
  }, [activeNav, horizontal, scrollerRef]);

  const items: NavItem[] = NAV_ITEMS;

  return (
    <div
      ref={scrollerRef}
      role='tablist'
      aria-label='Navigation'
      aria-orientation={horizontal ? 'horizontal' : 'vertical'}
      className={cn(
        'relative flex min-h-0 min-w-0 gap-1',
        // 左右：竖排、可上下滚动；上下：横排、可左右滚动
        horizontal
          ? 'flex-row overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
          : 'flex-1 flex-col overflow-y-auto overflow-x-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
      )}
    >
      {/* 选中块画在按钮下面，按钮需要 z-10 才压得住它 */}
      <span
        ref={dropletRef}
        aria-hidden='true'
        data-axis={horizontal ? 'x' : 'y'}
        className='nvmd-tab-droplet'
      >
        <span />
      </span>
      {items.map(({ key, label, literal, icon: Icon, path }) => {
        const selected = activeNav === key;
        const text = literal ? label : t(label);

        const handleClick = () => {
          if (path) navigate(path);
        };

        return (
          <Button
            key={key}
            role='tab'
            aria-selected={selected}
            data-state={selected ? 'active' : 'inactive'}
            title={text}
            variant='ghost'
            size='sm'
            onClick={handleClick}
            className={cn(
              'relative z-10 h-9 shrink-0 justify-start gap-2 rounded-lg px-3 text-xs',
              'font-medium tracking-wide whitespace-nowrap transition-colors',
              horizontal && 'min-w-0',
              // 收起时靠 px-3 + 图标 16px 正好把图标顶在 40px 轨道的正中，
              // 所以不需要 justify-center / px-0 那一套切换——否则展开的瞬间
              // 布局会「跳」一下，看着像没有过渡。
              !horizontal && 'w-full',
              // 选中态只换字色——底色交给会走的水滴，不然会有两块
              selected
                ? 'text-foreground'
                : 'text-muted-foreground hover:bg-muted/40 hover:text-foreground',
            )}
          >
            <Icon
              className='size-4 shrink-0'
              strokeWidth={1.7}
              aria-hidden='true'
            />
            <span
              className={cn(
                // 不用 truncate：`text-overflow: ellipsis` 会在滑出途中先甩出「…」，
                // 换成纯裁剪，文字是干净地从图标右侧被拉出来的。
                'overflow-hidden whitespace-nowrap',
                // 用 max-width 过渡（0 → 8rem）而不是 w-0 → w-auto：
                // 只有确定长度才能插值，文字才是「被拉出来」而不是突然出现。
                // flex-1 让它在展开后停在剩余宽度上，长文案直接裁掉不撑破浮层。
                !horizontal &&
                  'max-w-0 flex-1 overflow-hidden whitespace-nowrap opacity-0 transition-[max-width,opacity] duration-[320ms] ease-[cubic-bezier(0.16,1,0.3,1)] group-hover/nav:max-w-32 group-hover/nav:opacity-100',
              )}
            >
              {text}
            </span>
          </Button>
        );
      })}
    </div>
  );
}

/**
 * 顶部布局下，滚轮上下滚要变成横向滚动。
 * React 的 onWheel 走被动监听，preventDefault 无效，这里用原生监听拿回控制权。
 */
function useTopWheelScroll<T extends HTMLElement>(enabled: boolean) {
  const ref = useRef<T>(null);

  useEffect(() => {
    const node = ref.current;
    if (!enabled || !node) return;

    const onWheel = (event: WheelEvent) => {
      // 内容没溢出就不拦，交给浏览器
      if (node.scrollWidth <= node.clientWidth) return;
      // 触控板的左右手势保持原样，只接管纵向滚轮
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      event.preventDefault();
      node.scrollLeft += event.deltaY;
    };

    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [enabled]);

  return ref;
}

export default Home;
