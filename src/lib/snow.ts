import { markUiPreferenceChange } from './ui-stamp';

/** 面板飘雪开关，默认关：想看的自己去主题里打开 */
const ENABLED_KEY = 'nvmd.snow.enabled';
/** 粒子密度倍率（百分比），100 为默认 */
const DENSITY_KEY = 'nvmd.snow.density';
/** 粒子形状 */
const SHAPE_KEY = 'nvmd.snow.shape';
/** 「文字」样式下飘落的内容 */
const TEXT_KEY = 'nvmd.snow.text';
/** 配色：单色 / 七彩 / 渐变 */
const TONE_KEY = 'nvmd.snow.tone';
/** 面板底部积雪 */
const DRIFT_KEY = 'nvmd.snow.drift';

/** 改完广播：首页那块画布和主题页的控件各自跟上 */
export const SNOW_CHANGED = 'nvmd-snow-change';

export type SnowShape = 'dot' | 'star' | 'flake' | 'text';
export type SnowTone = 'solid' | 'rainbow' | 'gradient';

export type SnowState = {
  enabled: boolean;
  /** 粒子数倍率（%）：30 很淡，250 像暴雪 */
  density: number;
  shape: SnowShape;
  /** shape 为 text 时真正飘下来的字，留空则退回 ❄ */
  text: string;
  tone: SnowTone;
  /** 落到面板底部堆起来，而不是直接消失 */
  drift: boolean;
};

const SHAPES: SnowShape[] = ['dot', 'star', 'flake', 'text'];
const TONES: SnowTone[] = ['solid', 'rainbow', 'gradient'];

/** 一个字太长会把格子撑爆，够了 */
const MAX_TEXT = 8;

const read = (key: string, fallback: string) => {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
};

const clampDensity = (value: number) =>
  Math.min(250, Math.max(30, Number.isFinite(value) ? value : 100));

const pick = <T extends string>(list: T[], value: string, fallback: T): T =>
  list.includes(value as T) ? (value as T) : fallback;

export const snowState = (): SnowState => ({
  enabled: read(ENABLED_KEY, 'false') === 'true',
  density: clampDensity(Number(read(DENSITY_KEY, '100'))),
  shape: pick(SHAPES, read(SHAPE_KEY, 'dot'), 'dot'),
  text: read(TEXT_KEY, '').slice(0, MAX_TEXT),
  tone: pick(TONES, read(TONE_KEY, 'solid'), 'solid'),
  // 默认堆雪：多数人要的就是「真实下雪」，不想堆再去关
  drift: read(DRIFT_KEY, 'true') === 'true',
});

/**
 * 一次改一项或几项。
 *
 * 存储写失败不影响当次显示：先落盘再广播，画布和控件都从 snowState() 重新读。
 */
export const updateSnow = (patch: Partial<SnowState>) => {
  const next = { ...snowState(), ...patch };
  const values: [string, string][] = [
    [ENABLED_KEY, String(next.enabled)],
    [DENSITY_KEY, String(clampDensity(next.density))],
    [SHAPE_KEY, pick(SHAPES, next.shape, 'dot')],
    [TEXT_KEY, next.text.slice(0, MAX_TEXT)],
    [TONE_KEY, pick(TONES, next.tone, 'solid')],
    [DRIFT_KEY, String(next.drift)],
  ];
  try {
    for (const [key, value] of values) localStorage.setItem(key, value);
    // 界面里改过外观，记下时间：AI 写的旧配置不该在下次启动时盖回来
    markUiPreferenceChange();
  } catch {
    // 隐私模式 / 存储被禁用时静默降级，不影响界面
  }
  window.dispatchEvent(new Event(SNOW_CHANGED));
};
