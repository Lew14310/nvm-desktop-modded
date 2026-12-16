import { markUiPreferenceChange } from './ui-stamp';

/** 面板 / 卡片不透明度（0-100，越大越不透）。 */
const PANEL_KEY = 'nvmd.background.panelAlpha';
const CARD_KEY = 'nvmd.background.cardAlpha';
/** 玻璃面板模糊半径（px）。 */
const BLUR_KEY = 'nvmd.background.blur';

/** 默认值版本：改过默认外观就 +1，老用户 Upgrade 时跟着对齐一次 */
const DEFAULTS_VERSION = '4';
const VERSION_KEY = 'nvmd.background.defaultsVersion';

/** 外观变化事件：主题面板改透明度 / 模糊度后通知外壳重新读取 */
export const SURFACE_CHANGED = 'nvmd-surface-change';

/** 面板完全透明、卡片一层薄玻璃 */
export const DEFAULT_PANEL_ALPHA = 0;
export const DEFAULT_CARD_ALPHA = 40;
export const DEFAULT_BLUR = 0;

const read = (key: string, fallback: string) => {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
};

const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
    // 界面里改过外观，记下时间：AI 写的旧配置不该在下次启动时盖回来
    markUiPreferenceChange();
  } catch {
    // 隐私模式 / 存储被禁用时静默降级，不影响界面
  }
  window.dispatchEvent(new Event(SURFACE_CHANGED));
};

const clamp = (value: number, max = 100) =>
  Math.min(max, Math.max(0, Number.isFinite(value) ? value : 0));

export type SurfaceState = {
  panelAlpha: number;
  cardAlpha: number;
  blur: number;
};

/** 升级到新默认外观：透明度 / 模糊度对齐一次，之后用户怎么调就怎么存 */
const syncDefaults = () => {
  try {
    if (localStorage.getItem(VERSION_KEY) === DEFAULTS_VERSION) return;
    localStorage.setItem(VERSION_KEY, DEFAULTS_VERSION);
    localStorage.setItem(PANEL_KEY, String(DEFAULT_PANEL_ALPHA));
    localStorage.setItem(CARD_KEY, String(DEFAULT_CARD_ALPHA));
    localStorage.setItem(BLUR_KEY, String(DEFAULT_BLUR));
  } catch {
    // 存储不可用时用默认值兜底即可
  }
};

export const surfaceState = (): SurfaceState => {
  syncDefaults();
  return {
    panelAlpha: clamp(Number(read(PANEL_KEY, String(DEFAULT_PANEL_ALPHA)))),
    cardAlpha: clamp(Number(read(CARD_KEY, String(DEFAULT_CARD_ALPHA)))),
    blur: clamp(Number(read(BLUR_KEY, String(DEFAULT_BLUR))), 60),
  };
};

export const setPanelAlpha = (value: number) =>
  write(PANEL_KEY, String(clamp(value)));
export const setCardAlpha = (value: number) =>
  write(CARD_KEY, String(clamp(value)));
export const setBlur = (value: number) =>
  write(BLUR_KEY, String(clamp(value, 60)));

/** 一键回到初始透明度 / 模糊度 */
export const resetSurface = () => {
  write(PANEL_KEY, String(DEFAULT_PANEL_ALPHA));
  write(CARD_KEY, String(DEFAULT_CARD_ALPHA));
  write(BLUR_KEY, String(DEFAULT_BLUR));
};

/** 把透明度 / 模糊度写进 CSS 变量，由面板样式读取。 */
export const applySurfacePrefs = () => {
  const { panelAlpha, cardAlpha, blur } = surfaceState();
  const root = document.documentElement;
  root.style.setProperty('--nvmd-panel-alpha', String(panelAlpha));
  root.style.setProperty('--nvmd-card-alpha', String(cardAlpha));
  root.style.setProperty('--nvmd-blur', String(blur));
};
