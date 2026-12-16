/** v3.2 强调色：5 套，由 html[data-accent] 驱动 design.css 里的 --nv-accent-* 变量 */
export const ACCENTS = [
  'amber',
  'indigo',
  'emerald',
  'rose',
  'violet',
] as const;
export type Accent = (typeof ACCENTS)[number];

export const DEFAULT_ACCENT: Accent = 'amber';
export const ACCENT_STORAGE_KEY = 'nvmd-ui-theme';

/** 旧版 16 套强调色 / 整页主题名 → 新版 5 套强调色 */
const LEGACY_MAP: Record<string, Accent> = {
  amber: 'amber',
  orange: 'amber',
  yellow: 'amber',
  lime: 'amber',
  indigo: 'indigo',
  blue: 'indigo',
  sky: 'indigo',
  cyan: 'indigo',
  emerald: 'emerald',
  green: 'emerald',
  teal: 'emerald',
  rose: 'rose',
  red: 'rose',
  pink: 'rose',
  violet: 'violet',
  purple: 'violet',
  fuchsia: 'violet',
};

export function resolveAccent(theme?: string | null): Accent {
  if (!theme) return DEFAULT_ACCENT;
  return LEGACY_MAP[theme] ?? DEFAULT_ACCENT;
}

export function applyAccent(accent: Accent = DEFAULT_ACCENT) {
  const root = document.documentElement;
  if (root.dataset.accent !== accent) root.dataset.accent = accent;
}

/** 启动渲染前读一次本地存储里的强调色，避免首屏闪默认色 */
export function readStoredAccent(): Accent {
  try {
    const raw = localStorage.getItem(ACCENT_STORAGE_KEY);
    if (!raw) return DEFAULT_ACCENT;
    const parsed = JSON.parse(raw) as { theme?: string };
    return resolveAccent(parsed?.theme);
  } catch {
    return DEFAULT_ACCENT;
  }
}
