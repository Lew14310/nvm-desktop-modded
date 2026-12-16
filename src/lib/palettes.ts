/** 「配色」：50 套预设强调色。默认 amber 沿用 design.css 原有琥珀色变量。 */
export type Palette = {
  id: string;
  name: string;
  color: string;
};

export const DEFAULT_PALETTE_ID = 'amber';

export const PALETTES: Palette[] = [
  { id: 'amber', name: 'Amber', color: '#b05a14' },
  { id: 'honey', name: 'Honey', color: '#c27803' },
  { id: 'apricot', name: 'Apricot', color: '#d97706' },
  { id: 'tangerine', name: 'Tangerine', color: '#ea580c' },
  { id: 'coral', name: 'Coral', color: '#e2553d' },
  { id: 'tomato', name: 'Tomato', color: '#dc2626' },
  { id: 'crimson', name: 'Crimson', color: '#be123c' },
  { id: 'rose', name: 'Rose', color: '#c2455a' },
  { id: 'berry', name: 'Berry', color: '#a61b53' },
  { id: 'magenta', name: 'Magenta', color: '#c026d3' },
  { id: 'fuchsia', name: 'Fuchsia', color: '#a21caf' },
  { id: 'orchid', name: 'Orchid', color: '#9d3fa8' },
  { id: 'violet', name: 'Violet', color: '#7c3aed' },
  { id: 'purple', name: 'Purple', color: '#7e22ce' },
  { id: 'indigo', name: 'Indigo', color: '#4f46e5' },
  { id: 'blue', name: 'Blue', color: '#2563eb' },
  { id: 'cobalt', name: 'Cobalt', color: '#1d4ed8' },
  { id: 'navy', name: 'Navy', color: '#1e3a8a' },
  { id: 'steel', name: 'Steel', color: '#3b6ea5' },
  { id: 'sky', name: 'Sky', color: '#0284c7' },
  { id: 'azure', name: 'Azure', color: '#0ea5e9' },
  { id: 'cyan', name: 'Cyan', color: '#0891b2' },
  { id: 'teal', name: 'Teal', color: '#0d9488' },
  { id: 'turquoise', name: 'Turquoise', color: '#14b8a6' },
  { id: 'emerald', name: 'Emerald', color: '#059669' },
  { id: 'jade', name: 'Jade', color: '#0f766e' },
  { id: 'forest', name: 'Forest', color: '#15803d' },
  { id: 'green', name: 'Green', color: '#16a34a' },
  { id: 'leaf', name: 'Leaf', color: '#4d7c0f' },
  { id: 'lime', name: 'Lime', color: '#65a30d' },
  { id: 'olive', name: 'Olive', color: '#6b7f1a' },
  { id: 'moss', name: 'Moss', color: '#4f6f2a' },
  { id: 'pine', name: 'Pine', color: '#2f6f4f' },
  { id: 'mint', name: 'Mint', color: '#2a9d8f' },
  { id: 'sage', name: 'Sage', color: '#6b8f71' },
  { id: 'gold', name: 'Gold', color: '#b7791f' },
  { id: 'ochre', name: 'Ochre', color: '#a16207' },
  { id: 'bronze', name: 'Bronze', color: '#9c5c2e' },
  { id: 'copper', name: 'Copper', color: '#b4532a' },
  { id: 'terracotta', name: 'Terracotta', color: '#c0563b' },
  { id: 'brick', name: 'Brick', color: '#a63d2f' },
  { id: 'wine', name: 'Wine', color: '#7a1f3d' },
  { id: 'maroon', name: 'Maroon', color: '#8b2635' },
  { id: 'plum', name: 'Plum', color: '#7e3f8f' },
  { id: 'mauve', name: 'Mauve', color: '#9a5b8c' },
  { id: 'lavender', name: 'Lavender', color: '#7b6bd6' },
  { id: 'slate', name: 'Slate', color: '#64748b' },
  { id: 'graphite', name: 'Graphite', color: '#4b5563' },
  { id: 'walnut', name: 'Walnut', color: '#7c5a3a' },
  { id: 'cocoa', name: 'Cocoa', color: '#6b4226' },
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
