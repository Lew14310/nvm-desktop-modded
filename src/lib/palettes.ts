/** 「配色」：50 套预设强调色。默认 amber 沿用 design.css 原有琥珀色变量。 */
export type Palette = {
  id: string;
  name: string;
  /** 中文名，配色卡悬停提示里和英文名并排展示 */
  zh: string;
  color: string;
};

export const DEFAULT_PALETTE_ID = 'amber';

export const PALETTES: Palette[] = [
  { id: 'amber', name: 'Amber', zh: '琥珀', color: '#b05a14' },
  { id: 'honey', name: 'Honey', zh: '蜂蜜', color: '#c27803' },
  { id: 'apricot', name: 'Apricot', zh: '杏黄', color: '#d97706' },
  { id: 'tangerine', name: 'Tangerine', zh: '橘橙', color: '#ea580c' },
  { id: 'coral', name: 'Coral', zh: '珊瑚', color: '#e2553d' },
  { id: 'tomato', name: 'Tomato', zh: '番茄', color: '#dc2626' },
  { id: 'crimson', name: 'Crimson', zh: '深红', color: '#be123c' },
  { id: 'rose', name: 'Rose', zh: '玫瑰', color: '#c2455a' },
  { id: 'berry', name: 'Berry', zh: '莓红', color: '#a61b53' },
  { id: 'magenta', name: 'Magenta', zh: '洋红', color: '#c026d3' },
  { id: 'fuchsia', name: 'Fuchsia', zh: '紫红', color: '#a21caf' },
  { id: 'orchid', name: 'Orchid', zh: '兰紫', color: '#9d3fa8' },
  { id: 'violet', name: 'Violet', zh: '紫罗兰', color: '#7c3aed' },
  { id: 'purple', name: 'Purple', zh: '紫', color: '#7e22ce' },
  { id: 'indigo', name: 'Indigo', zh: '靛蓝', color: '#4f46e5' },
  { id: 'blue', name: 'Blue', zh: '蓝', color: '#2563eb' },
  { id: 'cobalt', name: 'Cobalt', zh: '钴蓝', color: '#1d4ed8' },
  { id: 'navy', name: 'Navy', zh: '藏青', color: '#1e3a8a' },
  { id: 'steel', name: 'Steel', zh: '钢蓝', color: '#3b6ea5' },
  { id: 'sky', name: 'Sky', zh: '天蓝', color: '#0284c7' },
  { id: 'azure', name: 'Azure', zh: '蔚蓝', color: '#0ea5e9' },
  { id: 'cyan', name: 'Cyan', zh: '青', color: '#0891b2' },
  { id: 'teal', name: 'Teal', zh: '水鸭', color: '#0d9488' },
  { id: 'turquoise', name: 'Turquoise', zh: '绿松', color: '#14b8a6' },
  { id: 'emerald', name: 'Emerald', zh: '祖母绿', color: '#059669' },
  { id: 'jade', name: 'Jade', zh: '玉绿', color: '#0f766e' },
  { id: 'forest', name: 'Forest', zh: '森林', color: '#15803d' },
  { id: 'green', name: 'Green', zh: '绿', color: '#16a34a' },
  { id: 'leaf', name: 'Leaf', zh: '叶绿', color: '#4d7c0f' },
  { id: 'lime', name: 'Lime', zh: '黄绿', color: '#65a30d' },
  { id: 'olive', name: 'Olive', zh: '橄榄', color: '#6b7f1a' },
  { id: 'moss', name: 'Moss', zh: '苔绿', color: '#4f6f2a' },
  { id: 'pine', name: 'Pine', zh: '松绿', color: '#2f6f4f' },
  { id: 'mint', name: 'Mint', zh: '薄荷', color: '#2a9d8f' },
  { id: 'sage', name: 'Sage', zh: '鼠尾草', color: '#6b8f71' },
  { id: 'gold', name: 'Gold', zh: '金', color: '#b7791f' },
  { id: 'ochre', name: 'Ochre', zh: '赭', color: '#a16207' },
  { id: 'bronze', name: 'Bronze', zh: '古铜', color: '#9c5c2e' },
  { id: 'copper', name: 'Copper', zh: '铜', color: '#b4532a' },
  { id: 'terracotta', name: 'Terracotta', zh: '赤陶', color: '#c0563b' },
  { id: 'brick', name: 'Brick', zh: '砖红', color: '#a63d2f' },
  { id: 'wine', name: 'Wine', zh: '酒红', color: '#7a1f3d' },
  { id: 'maroon', name: 'Maroon', zh: '栗红', color: '#8b2635' },
  { id: 'plum', name: 'Plum', zh: '紫', color: '#7e3f8f' },
  { id: 'mauve', name: 'Mauve', zh: '藕紫', color: '#9a5b8c' },
  { id: 'lavender', name: 'Lavender', zh: '薰衣草', color: '#7b6bd6' },
  { id: 'slate', name: 'Slate', zh: '石板', color: '#64748b' },
  { id: 'graphite', name: 'Graphite', zh: '石墨', color: '#4b5563' },
  { id: 'walnut', name: 'Walnut', zh: '胡桃', color: '#7c5a3a' },
  { id: 'cocoa', name: 'Cocoa', zh: '可可', color: '#6b4226' },
];

export function findPalette(id?: string | null): Palette | undefined {
  if (!id) return undefined;
  return PALETTES.find((palette) => palette.id === id);
}

/** 默认 amber 直接用 design.css 的原有琥珀变量；其余预设写 --nv-palette 覆盖。 */
export function applyPalette(palette?: Palette | null) {
  const root = document.documentElement;
  if (!palette || palette.id === DEFAULT_PALETTE_ID) {
    delete root.dataset.palette;
    root.style.removeProperty('--nv-palette');
    return;
  }
  root.dataset.palette = 'preset';
  root.style.setProperty('--nv-palette', palette.color);
}

export function applyStoredPalette() {
  try {
    const raw = localStorage.getItem('nvmd-ui-theme');
    if (!raw) return;
    const parsed = JSON.parse(raw) as { palette?: string };
    applyPalette(findPalette(parsed?.palette));
  } catch {
    // storage unavailable: keep default
  }
}
