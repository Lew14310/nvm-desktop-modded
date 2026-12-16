/**
 * Vendored `theme-switch-animation@0.7.1` (dist/index.mjs, MIT).
 * Only the surface used by the app is declared here.
 */

export declare const ThemeAnimationType: {
  readonly CIRCLE: 'circle';
  readonly CIRCLE_BLUR: 'circle-blur';
  readonly SQUARE: 'square';
  readonly DIAMOND: 'diamond';
  readonly RECTANGLE: 'rectangle';
  readonly HEXAGON: 'hexagon';
  readonly TRIANGLE: 'triangle';
  readonly STAR: 'star';
  readonly BLINDS: 'blinds';
  readonly SCAN: 'scan';
  readonly QR_GRID: 'qr-grid';
  readonly RIPPLE: 'ripple';
  readonly CLOCK_SWEEP: 'clock-sweep';
  readonly FAN: 'fan';
  readonly CURTAIN: 'curtain';
};

export type ThemeAnimationType =
  (typeof ThemeAnimationType)[keyof typeof ThemeAnimationType];

export type ThemeAnimationDirection = 'ltr' | 'rtl' | 'ttb' | 'btt';
export type ThemeAnimationCellShape = 'square' | 'dot';

export interface ThemeAnimationOptions {
  animationType?: ThemeAnimationType;
  darkClassName?: string;
  duration?: number;
  easing?: string;
  blurAmount?: number;
  direction?: ThemeAnimationDirection;
  slatWidth?: number;
  cellSize?: number;
  cellShape?: ThemeAnimationCellShape;
  waveWidth?: number;
  bladeCount?: number;
  reverse?: boolean | 'auto';
}

export interface RectProvider {
  getBoundingClientRect(): {
    left: number;
    top: number;
    width: number;
    height: number;
  };
}

export interface RunThemeTransitionParams {
  domUpdate: () => void | Promise<void>;
  options?: ThemeAnimationOptions;
  trigger?: RectProvider | null;
  doc?: Document | null;
  nextIsDark?: boolean;
  /** 忽略系统“减少动态效果”设置，强制播放转场（应用内主题切换需要显式动画） */
  force?: boolean;
}

export interface RunThemeTransitionResult {
  animated: boolean;
  finished: Promise<void>;
}

export declare function runThemeTransition(
  params: RunThemeTransitionParams,
): RunThemeTransitionResult;

export declare function supportsViewTransition(
  doc: Document | null | undefined,
): boolean;

export declare function prefersReducedMotion(
  win: Pick<Window, 'matchMedia'> | null | undefined,
): boolean;
