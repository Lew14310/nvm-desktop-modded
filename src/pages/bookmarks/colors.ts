/** 纯色图标的调色板，编辑器与自动兜底共用 */
export const TILE_COLORS = [
  '#f59e0b',
  '#22c55e',
  '#10b981',
  '#3b82f6',
  '#6366f1',
  '#a855f7',
  '#ec4899',
  '#ef4444',
  '#f97316',
  '#eab308',
  '#84cc16',
  '#14b8a6',
  '#06b6d4',
  '#8b5cf6',
  '#d946ef',
  '#78716c',
  '#64748b',
];

/** 同一域名始终得到同一个色相，兜底方块不会闪色 */
export function hueOf(text: string) {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) % 360;
  }
  return hash;
}

export function colorFor(text: string) {
  return `hsl(${hueOf(text)} 46% 52%)`;
}
