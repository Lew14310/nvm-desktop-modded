import {
  ThemeAnimationType,
  runThemeTransition,
  supportsViewTransition,
} from '@/vendor/theme-switch-animation.mjs';
import type {
  RectProvider,
  ThemeAnimationDirection,
  ThemeAnimationOptions,
} from '@/vendor/theme-switch-animation.mjs';

/**
 * 所有主题 / 强调色切换统一走 theme-switch-animation：
 * 15 种遮罩动画洗牌袋随机，一轮内不重复，新一轮首项避开上轮末项；
 * 方向、叶片数、格子形状和时长同步随机。设计取自设计稿 v3.2。
 */

type AnimationEntry = { type: ThemeAnimationType; label: string };

const ANIMATIONS: AnimationEntry[] = [
  { type: ThemeAnimationType.CIRCLE, label: '圆形扩散' },
  { type: ThemeAnimationType.CIRCLE_BLUR, label: '模糊圆扩散' },
  { type: ThemeAnimationType.SQUARE, label: '方形展开' },
  { type: ThemeAnimationType.DIAMOND, label: '菱形展开' },
  { type: ThemeAnimationType.RECTANGLE, label: '矩形展开' },
  { type: ThemeAnimationType.HEXAGON, label: '六边形展开' },
  { type: ThemeAnimationType.TRIANGLE, label: '三角形展开' },
  { type: ThemeAnimationType.STAR, label: '星形展开' },
  { type: ThemeAnimationType.BLINDS, label: '百叶窗' },
  { type: ThemeAnimationType.SCAN, label: '扫描光束' },
  { type: ThemeAnimationType.QR_GRID, label: '方块格阵' },
  { type: ThemeAnimationType.RIPPLE, label: '水滴涟漪' },
  { type: ThemeAnimationType.CLOCK_SWEEP, label: '时钟扫开' },
  { type: ThemeAnimationType.FAN, label: '扇叶旋开' },
  { type: ThemeAnimationType.CURTAIN, label: '双开门' },
];

const DIRECTIONS: ThemeAnimationDirection[] = ['ltr', 'rtl', 'ttb', 'btt'];
const DIR_ARROW: Record<ThemeAnimationDirection, string> = {
  ltr: '→',
  rtl: '←',
  ttb: '↓',
  btt: '↑',
};

const randInt = (min: number, max: number) =>
  min + Math.floor(Math.random() * (max - min + 1));
const pick = <T>(list: readonly T[]): T =>
  list[Math.floor(Math.random() * list.length)];

let animBag: AnimationEntry[] = [];
let lastAnimType: ThemeAnimationType | '' = '';
let lastLabel = '随机 · 15 种';

// 正在播放的遮罩转场数：点击切换后 settings 异步回流时，
// useTheme 不能把同一次切换再当成一次新切换而重复抽动画。
let switchesInFlight = 0;

function beginSwitch() {
  switchesInFlight += 1;
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    switchesInFlight = Math.max(0, switchesInFlight - 1);
  };
}

export function isThemeSwitchInFlight() {
  return switchesInFlight > 0;
}

export function getLastThemeAnimationLabel() {
  return lastLabel;
}

function drawThemeAnimation(accentOnly: boolean): {
  options: ThemeAnimationOptions;
  label: string;
} {
  if (!animBag.length) {
    // 洗牌袋：15 种动画一轮内不重复，且新一轮首项避开上一轮末项
    animBag = ANIMATIONS.slice();
    for (let i = animBag.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [animBag[i], animBag[j]] = [animBag[j], animBag[i]];
    }
    if (animBag.length > 1 && animBag[0].type === lastAnimType) {
      animBag.push(animBag.shift() as AnimationEntry);
    }
  }
  const entry = animBag.shift() as AnimationEntry;
  lastAnimType = entry.type;

  const options: ThemeAnimationOptions = {
    animationType: entry.type,
    duration: accentOnly ? randInt(52, 64) * 10 : randInt(64, 86) * 10,
    easing: 'cubic-bezier(.32, 0, .2, 1)',
    // 主题：变深时展开、变浅时收拢（插件忽略不支持 reverse 的类型）；强调色始终展开
    reverse: accentOnly ? false : 'auto',
  };

  let label = entry.label;
  switch (entry.type) {
    case ThemeAnimationType.CIRCLE_BLUR:
      options.blurAmount = pick([2, 3, 4]);
      break;
    case ThemeAnimationType.BLINDS:
      options.direction = pick(DIRECTIONS);
      options.slatWidth = pick([48, 56, 64, 72, 88, 104]);
      label += ` ${DIR_ARROW[options.direction]}`;
      break;
    case ThemeAnimationType.SCAN:
      options.direction = pick(DIRECTIONS);
      label += ` ${DIR_ARROW[options.direction]}`;
      break;
    case ThemeAnimationType.QR_GRID:
      options.direction = pick(DIRECTIONS);
      options.cellSize = pick([48, 56, 64, 72, 80]);
      options.cellShape = Math.random() < 0.45 ? 'dot' : 'square';
      label += `${options.cellShape === 'dot' ? ' · 圆点 ' : ' · 方块 '}${DIR_ARROW[options.direction]}`;
      break;
    case ThemeAnimationType.RIPPLE:
      options.waveWidth = pick([14, 18, 22, 26]);
      break;
    case ThemeAnimationType.FAN:
      options.bladeCount = pick([6, 7, 8, 9, 10, 12]);
      label += ` · ${options.bladeCount} 片`;
      break;
    case ThemeAnimationType.CURTAIN:
      options.direction = pick(DIRECTIONS);
      label += ` · ${options.direction === 'ltr' || options.direction === 'rtl' ? '横向' : '纵向'}`;
      break;
    default:
      break;
  }

  lastLabel = label;
  return { options, label };
}

/* 记录最近一次点击的触发元素：View Transition 以它为圆心/起点展开 */
let lastTrigger: Element | null = null;
if (typeof document !== 'undefined') {
  document.addEventListener(
    'pointerdown',
    (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      lastTrigger =
        target.closest('button, [role="button"], a, [data-theme-trigger]') ??
        target;
    },
    true,
  );
}

export function getLastThemeTrigger(): RectProvider | null {
  if (lastTrigger instanceof Element && lastTrigger.isConnected) {
    return lastTrigger;
  }
  return null;
}

export function isDarkTheme(): boolean {
  const root = document.documentElement;
  return root.classList.contains('dark') || root.dataset.theme === 'dark';
}

/* 旧引擎（无 View Transitions）降级：短暂颜色过渡 */
let fadeTimer: number | undefined;
function flashThemeTransition() {
  const root = document.documentElement;
  root.classList.add('theme-fading');
  window.clearTimeout(fadeTimer);
  fadeTimer = window.setTimeout(() => {
    root.classList.remove('theme-fading');
  }, 480);
}

export type ThemeSwitchTarget = {
  trigger?: RectProvider | Element | null;
  accentOnly?: boolean;
  nextIsDark?: boolean;
  mutate: () => void;
};

function runMaskSwitch({
  trigger,
  accentOnly = false,
  mutate,
  nextIsDark,
}: ThemeSwitchTarget & { nextIsDark: boolean }) {
  const anim = drawThemeAnimation(accentOnly);
  // Windows 关闭“窗口动画效果”时 WebView 会报 prefers-reduced-motion: reduce，
  // 但主题切换的遮罩动效是本应用的明确需求，必须忽略该信号强制播放。
  const fallback = !supportsViewTransition(document);
  if (fallback) flashThemeTransition();

  const triggerEl =
    trigger instanceof Element ? trigger : (trigger ?? getLastThemeTrigger());

  const endSwitch = beginSwitch();
  let result;
  try {
    result = runThemeTransition({
      doc: document,
      trigger: triggerEl,
      nextIsDark,
      options: anim.options,
      domUpdate: mutate,
      force: true,
    });
  } catch (error) {
    endSwitch();
    throw error;
  }
  if (!result.animated) endSwitch();
  result.finished.then(endSwitch, endSwitch);
  return result;
}

/** 主题切换（浅↔深）：变深展开、变浅收拢 */
export function runThemeSwitch(target: ThemeSwitchTarget) {
  const result = runMaskSwitch({
    ...target,
    nextIsDark: target.nextIsDark ?? isDarkTheme(),
  });
  const label = lastLabel;
  result.finished
    .then(() => {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('nvmd-theme-switched', { detail: { label } }),
        );
      }
    })
    .catch(() => {});
  return result;
}

/* 页面切换：与主题切换同一套 15 种随机遮罩动效，从点击的导航项展开新页面。
   与主题切换分开标记，页面 effect 看到它就不再叠旧 3D 入场，避免新页面截图是透明态。 */
let pageSwitchPending = false;
export function consumePageSwitchMask() {
  if (!pageSwitchPending) return false;
  pageSwitchPending = false;
  return true;
}

export type PageSwitchTarget = {
  trigger?: RectProvider | Element | null;
  mutate: () => void;
};

export function runPageSwitch({ trigger, mutate }: PageSwitchTarget) {
  // 不支持 View Transitions 时退回旧页面入场动画
  if (!supportsViewTransition(document)) {
    mutate();
    return null;
  }
  const anim = drawThemeAnimation(true);
  const triggerEl =
    trigger instanceof Element ? trigger : (trigger ?? getLastThemeTrigger());
  pageSwitchPending = true;
  // 兜底清标记：避免以后非遮罩跳转也被跳过入场动画
  window.setTimeout(() => {
    pageSwitchPending = false;
  }, 1200);
  const result = runThemeTransition({
    doc: document,
    trigger: triggerEl,
    nextIsDark: true,
    options: {
      ...anim.options,
      duration: randInt(50, 66) * 10,
      reverse: false,
      easing: 'cubic-bezier(.32,0,.2,1)',
    },
    domUpdate: mutate,
    force: true,
  });
  if (!result.animated) pageSwitchPending = false;
  return result;
}

/** 强调色切换：始终正向展开，时长更短 */
export function runAccentSwitch(target: ThemeSwitchTarget) {
  return runMaskSwitch({
    ...target,
    accentOnly: true,
    nextIsDark: isDarkTheme(),
  });
}

/** 顶栏主题按钮的图标弹入动效（设计稿：rotate(-80deg) scale(.55) → 1） */
export function animateThemeIcon(scope?: ParentNode | null) {
  const host = scope ?? document;
  const icons = Array.from(
    host.querySelectorAll<HTMLElement>('[data-theme-icon]'),
  );
  for (const icon of icons) {
    if (typeof icon.animate !== 'function') continue;
    if (window.getComputedStyle(icon).display === 'none') continue;
    icon.animate(
      [
        { transform: 'rotate(-80deg) scale(.55)', opacity: 0 },
        { transform: 'rotate(0deg) scale(1)', opacity: 1 },
      ],
      { duration: 420, easing: 'cubic-bezier(.34, 1.4, .6, 1)' },
    );
  }
}
