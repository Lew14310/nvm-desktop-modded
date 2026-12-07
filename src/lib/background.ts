import { convertFileSrc } from '@tauri-apps/api/core';

/** 随应用打包的默认背景视频（public/backgrounds，跟着安装包一起发）。 */
export const DEFAULT_BACKGROUND_SRC =
  '/backgrounds/v1gtq7dc8gtc3o4ra5d0om3mek5n.mp4';

/** 当前远端背景视频地址（在线播放用，离线时才有本地缓存）。 */
const REMOTE_KEY = 'nvmd.background.remote';
/** 当前远端背景视频的本地缓存绝对路径（Tauri asset 协议可读）。 */
const LOCAL_KEY = 'nvmd.background.local';
/** 自定义背景视频：绝对路径。 */
const CUSTOM_KEY = 'nvmd.background.custom';
/** id -> 本地路径，记录哪些在线视频已经下载过。 */
const CACHE_KEY = 'nvmd.background.cache';
/** 背景开关：关闭时整窗是普通纯色界面。 */
const ENABLED_KEY = 'nvmd.background.enabled';
/** 面板 / 卡片不透明度（0-100，越大越不透）。 */
const PANEL_KEY = 'nvmd.background.panelAlpha';
const CARD_KEY = 'nvmd.background.cardAlpha';
/** 玻璃面板模糊半径（px）。 */
const BLUR_KEY = 'nvmd.background.blur';

export const DEFAULT_PANEL_ALPHA = 58;
export const DEFAULT_CARD_ALPHA = 46;
export const DEFAULT_BLUR = 16;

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

const clamp = (value: number, max = 100) =>
  Math.min(max, Math.max(0, Number.isFinite(value) ? value : 0));

export type BackgroundState = {
  /** 自定义视频路径，优先级最高 */
  custom: string;
  /** 远端视频直链 */
  remote: string;
  /** 远端视频的本地缓存路径 */
  local: string;
  enabled: boolean;
  panelAlpha: number;
  cardAlpha: number;
  blur: number;
};

export const backgroundState = (): BackgroundState => ({
  custom: read(CUSTOM_KEY, ''),
  remote: read(REMOTE_KEY, ''),
  local: read(LOCAL_KEY, ''),
  enabled: read(ENABLED_KEY, 'true') === 'true',
  panelAlpha: clamp(Number(read(PANEL_KEY, String(DEFAULT_PANEL_ALPHA)))),
  cardAlpha: clamp(Number(read(CARD_KEY, String(DEFAULT_CARD_ALPHA)))),
  blur: clamp(Number(read(BLUR_KEY, String(DEFAULT_BLUR))), 60),
});

/** 选了在线/自定义视频：清掉自定义文件与旧的本地缓存路径，保证三者只有一个是有效的 */
export const setBackgroundVideo = (remote: string, local = '') => {
  write(REMOTE_KEY, remote);
  write(LOCAL_KEY, local);
  write(CUSTOM_KEY, '');
};
export const setCustomVideo = (path: string) => {
  write(CUSTOM_KEY, path);
  if (path) {
    write(REMOTE_KEY, '');
    write(LOCAL_KEY, '');
  }
};
export const setBackgroundEnabled = (enabled: boolean) =>
  write(ENABLED_KEY, String(enabled));
export const setPanelAlpha = (value: number) =>
  write(PANEL_KEY, String(clamp(value)));
export const setCardAlpha = (value: number) =>
  write(CARD_KEY, String(clamp(value)));
export const setBlur = (value: number) =>
  write(BLUR_KEY, String(clamp(value, 60)));

/** 一键回到初始外观：内置背景 + 默认透明度 / 模糊度，已下载的缓存保留 */
export const resetBackground = () => {
  write(REMOTE_KEY, '');
  write(LOCAL_KEY, '');
  write(CUSTOM_KEY, '');
  write(ENABLED_KEY, 'true');
  write(PANEL_KEY, String(DEFAULT_PANEL_ALPHA));
  write(CARD_KEY, String(DEFAULT_CARD_ALPHA));
  write(BLUR_KEY, String(DEFAULT_BLUR));
};

/** 已下载的背景视频：id -> 本地路径 */
export const readBackgroundCache = (): Record<string, string> => {
  try {
    return JSON.parse(read(CACHE_KEY, '{}')) as Record<string, string>;
  } catch {
    return {};
  }
};

export const cacheBackground = (id: string, path: string) => {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ ...readBackgroundCache(), [id]: path }),
    );
  } catch {
    // 存不下就只当次生效
  }
};

/** 把透明度 / 模糊度写进 CSS 变量，由 glass-panel.css 读取。 */
export const applyBackgroundAlpha = () => {
  const { panelAlpha, cardAlpha, blur } = backgroundState();
  const root = document.documentElement;
  root.style.setProperty('--nvmd-panel-alpha', String(panelAlpha));
  root.style.setProperty('--nvmd-card-alpha', String(cardAlpha));
  root.style.setProperty('--nvmd-blur', String(blur));
};

/** 当前背景的播放地址：本地文件走 asset 协议，在线视频走 http，都没有就用内置视频。 */
export const currentBackgroundSrc = (state: BackgroundState) => {
  if (state.custom) return convertFileSrc(state.custom);
  if (state.local) return convertFileSrc(state.local);
  return state.remote || DEFAULT_BACKGROUND_SRC;
};
