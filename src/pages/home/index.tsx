import { Button } from '@/components/ui';
import { SidebarProvider } from '@/components/ui/sidebar';
import {
  BookOpen,
  Coffee,
  FolderGit2,
  NotebookPen,
  Settings,
  Star,
  Terminal,
  Variable,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';

import { cn, getSystem } from '@/lib/utils';
import {
  applyBackgroundAlpha,
  backgroundState,
  currentBackgroundSrc,
} from '@/lib/background';
import { getCurrent } from '@/services/api';
import { openEnvVariables } from '@/services/cmds';
import { useAppContext } from '@/app-context';
import { NavPosition } from '@/types';
import { useTranslation } from 'react-i18next';
import Onboarding from './onboarding';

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
                navSide={navPosition === NavPosition.Bottom ? 'bottom' : 'top'}
              />
              {content}
            </div>
          ) : (
            <>
              {navPosition === NavPosition.Left && (
                <HeaderNav activeNav={activeNav} navSide='left' />
              )}
              {content}
              {navPosition === NavPosition.Right && (
                <HeaderNav activeNav={activeNav} navSide='right' />
              )}
            </>
          )}
        </div>
      </SidebarProvider>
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
  // 主题 / 提示 / 配置 是「设置」的二级菜单，一级高亮都落在设置上
  if (
    pathname.startsWith('/setting') ||
    pathname.startsWith('/theme') ||
    pathname.startsWith('/tip') ||
    pathname.startsWith('/configuration')
  )
    return 'setting';
  return 'node';
}

function HeaderNav({
  activeNav,
  navSide,
}: {
  activeNav: NavKey;
  navSide: 'left' | 'right' | 'top' | 'bottom';
}) {
  const horizontal = navSide === 'top' || navSide === 'bottom';

  if (horizontal) {
    return (
      <header
        data-tauri-drag-region
        className={cn(
          surfaceClassName,
          'w-full shrink-0 select-none p-2',
          navSide === 'top' ? 'rounded-t-xl' : 'rounded-b-xl',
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
          'transition-[width,border-radius,outline-color] duration-200 ease-out motion-reduce:transition-none',
          // 收起时只圆「贴窗口」那一侧，贴内容那侧留直角——和顶部/底部的
          // rounded-t-xl / rounded-b-xl 一致，否则圆角会和内容面板的直边咬出缺口。
          isLeft ? 'left-0 rounded-l-xl' : 'right-0 rounded-r-xl',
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
  const platform = getSystem();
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

  const items: NavItem[] =
    platform === 'windows'
      ? [...NAV_ITEMS, { key: 'env-vars', label: 'Env-Vars', icon: Variable }]
      : NAV_ITEMS;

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

        const handleClick = async () => {
          if (path) {
            navigate(path);
            return;
          }
          // 环境变量是动作项，不跳路由
          try {
            await openEnvVariables();
          } catch (error) {
            toast.error(t('Env-Vars-Failed'), { description: String(error) });
          }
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
            onClick={() => void handleClick()}
            className={cn(
              'relative z-10 h-9 shrink-0 justify-start gap-2 rounded-lg px-3 text-xs',
              'font-medium tracking-wide whitespace-nowrap transition-colors motion-reduce:transition-none',
              horizontal && 'min-w-0',
              // 收起时图标居中；悬停展开后回到「图标 + 全称」的常规排布
              !horizontal &&
                'w-full justify-center gap-0 px-0 group-hover/nav:justify-start group-hover/nav:gap-2 group-hover/nav:px-3',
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
                'truncate',
                // `w-0` 而不是 `min-w-0`：flex 的收缩只会把 label 压到剩余空间
                // （24px），透明但仍然占位，图标就被挤到左边了。
                !horizontal &&
                  'w-0 opacity-0 transition-opacity duration-150 group-hover/nav:w-auto group-hover/nav:opacity-100',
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
