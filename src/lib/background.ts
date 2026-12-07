import { BACKGROUND_VIDEOS, DEFAULT_BACKGROUND } from '@/data/backgrounds';

/** 用户选中的背景视频文件名（存 localStorage，随主题走）。 */
const VIDEO_KEY = 'nvmd.background.video';
/** 背景开关：关闭时整窗是普通纯色界面。 */
const ENABLED_KEY = 'nvmd.background.enabled';
/** 面板 / 卡片不透明度（0-100，越大越不透）。 */
const PANEL_KEY = 'nvmd.background.panelAlpha';
const CARD_KEY = 'nvmd.background.cardAlpha';

export const DEFAULT_PANEL_ALPHA = 58;
export const DEFAULT_CARD_ALPHA = 46;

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
  } catch {
    // 隐私模式 / 存储被禁用时静默降级，不影响界面
  }
  window.dispatchEvent(new Event('nvmd-background-change'));
};

const clamp = (value: number) => Math.min(100, Math.max(0, value));

export const backgroundState = () => {
  const name = read(VIDEO_KEY, DEFAULT_BACKGROUND);
  return {
    video: BACKGROUND_VIDEOS.some((v) => v.name === name)
      ? name
      : DEFAULT_BACKGROUND,
    enabled: read(ENABLED_KEY, 'true') === 'true',
    panelAlpha: clamp(Number(read(PANEL_KEY, String(DEFAULT_PANEL_ALPHA)))),
    cardAlpha: clamp(Number(read(CARD_KEY, String(DEFAULT_CARD_ALPHA)))),
  };
};

export const setBackgroundVideo = (name: string) => write(VIDEO_KEY, name);
export const setBackgroundEnabled = (enabled: boolean) =>
  write(ENABLED_KEY, String(enabled));
export const setPanelAlpha = (value: number) =>
  write(PANEL_KEY, String(clamp(value)));
export const setCardAlpha = (value: number) =>
  write(CARD_KEY, String(clamp(value)));

/** 把透明度写进 CSS 变量，由 glass-panel.css 读取。 */
export const applyBackgroundAlpha = () => {
  const { panelAlpha, cardAlpha } = backgroundState();
  const root = document.documentElement;
  root.style.setProperty('--nvmd-panel-alpha', String(panelAlpha));
  root.style.setProperty('--nvmd-card-alpha', String(cardAlpha));
};

/** 视频地址：public 目录下的静态资源，随应用分发。 */
export const backgroundSrc = (name: string) => `/backgrounds/${name}`;
