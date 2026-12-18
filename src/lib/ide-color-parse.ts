/**
 * CSS 颜色解析（纯函数）：供 Vue SFC 的 `<style>` 块与内联 `style` 属性提供色块 / 取色器。
 * 只解析静态写法（hex / rgb(a) / hsl(a)），`var(--x)` 等动态值不产生色块。
 */

export type IdeRgba = {
  red: number;
  green: number;
  blue: number;
  alpha: number;
};

export type IdeColorMatch = {
  start: number;
  length: number;
  text: string;
  color: IdeRgba;
};

export type IdeStyleRange = { start: number; end: number };

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function parseAlphaToken(token: string | undefined): number {
  if (token === undefined) return 1;
  const raw = token.trim();
  if (!raw) return 1;
  const percent = raw.endsWith('%');
  const value = parseFloat(raw);
  if (!Number.isFinite(value)) return 1;
  return clamp(percent ? value / 100 : value, 0, 1);
}

function parseChannelToken(token: string | undefined): number | null {
  if (token === undefined) return null;
  const raw = token.trim();
  if (!raw) return null;
  const value = parseFloat(raw);
  if (!Number.isFinite(value)) return null;
  const channel = raw.endsWith('%') ? value * 2.55 : value;
  return clamp(Math.round(channel), 0, 255);
}

function parsePercentToken(token: string | undefined): number | null {
  if (token === undefined) return null;
  const raw = token.trim();
  if (!raw) return null;
  const value = parseFloat(raw);
  if (!Number.isFinite(value)) return null;
  return clamp(raw.endsWith('%') ? value / 100 : value / 100, 0, 1);
}

function hslToRgb(hueDeg: number, saturation: number, lightness: number) {
  const hue = ((hueDeg % 360) + 360) % 360;
  const sat = clamp(saturation, 0, 1);
  const light = clamp(lightness, 0, 1);
  const chroma = (1 - Math.abs(2 * light - 1)) * sat;
  const x = chroma * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - chroma / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) [r, g, b] = [chroma, x, 0];
  else if (hue < 120) [r, g, b] = [x, chroma, 0];
  else if (hue < 180) [r, g, b] = [0, chroma, x];
  else if (hue < 240) [r, g, b] = [0, x, chroma];
  else if (hue < 300) [r, g, b] = [x, 0, chroma];
  else [r, g, b] = [chroma, 0, x];
  return { red: r + m, green: g + m, blue: b + m };
}

function parseHexColor(token: string): IdeRgba | null {
  const hex = token.slice(1);
  if (
    hex.length !== 3 &&
    hex.length !== 4 &&
    hex.length !== 6 &&
    hex.length !== 8
  ) {
    return null;
  }
  if (!/^[0-9a-fA-F]+$/.test(hex)) return null;
  const full =
    hex.length <= 4
      ? hex
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : hex;
  const red = parseInt(full.slice(0, 2), 16) / 255;
  const green = parseInt(full.slice(2, 4), 16) / 255;
  const blue = parseInt(full.slice(4, 6), 16) / 255;
  const alpha = full.length === 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1;
  return { red, green, blue, alpha };
}

export function parseCssColor(token: string): IdeRgba | null {
  const text = token.trim();
  if (!text) return null;
  if (text.startsWith('#')) return parseHexColor(text);
  const fn = /^(rgba?|hsla?)\(([^()]*)\)$/i.exec(text);
  if (!fn) return null;
  const kind = (fn[1] ?? '').toLowerCase();
  const parts = (fn[2] ?? '')
    .trim()
    .split(/[\s,/]+/)
    .filter(Boolean);
  if (parts.length < 3 || parts.length > 4) return null;
  if (kind.startsWith('rgb')) {
    const red = parseChannelToken(parts[0]);
    const green = parseChannelToken(parts[1]);
    const blue = parseChannelToken(parts[2]);
    if (red === null || green === null || blue === null) return null;
    return {
      red: red / 255,
      green: green / 255,
      blue: blue / 255,
      alpha: parseAlphaToken(parts[3]),
    };
  }
  const hue = parseFloat(parts[0] ?? '');
  const saturation = parsePercentToken(parts[1]);
  const lightness = parsePercentToken(parts[2]);
  if (!Number.isFinite(hue) || saturation === null || lightness === null) {
    return null;
  }
  return {
    ...hslToRgb(hue, saturation, lightness),
    alpha: parseAlphaToken(parts[3]),
  };
}

const COLOR_PATTERN =
  /#[0-9a-fA-F]{3,8}(?![0-9a-fA-F])|\b(?:rgba?|hsla?)\([^()]*\)/gi;

export function findCssColors(text: string): IdeColorMatch[] {
  const matches: IdeColorMatch[] = [];
  COLOR_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null = COLOR_PATTERN.exec(text);
  while (match) {
    const raw = match[0];
    const color = parseCssColor(raw);
    if (color) {
      matches.push({
        start: match.index,
        length: raw.length,
        text: raw,
        color,
      });
    }
    match = COLOR_PATTERN.exec(text);
  }
  return matches;
}

function toByte(channel: number) {
  return clamp(Math.round(channel * 255), 0, 255);
}

export function formatCssColor(color: IdeRgba): string {
  const red = toByte(color.red);
  const green = toByte(color.green);
  const blue = toByte(color.blue);
  if (color.alpha >= 0.999) {
    return `#${[red, green, blue]
      .map((value) => value.toString(16).padStart(2, '0'))
      .join('')}`;
  }
  const alpha = Math.round(clamp(color.alpha, 0, 1) * 1000) / 1000;
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function inRanges(index: number, ranges: IdeStyleRange[]) {
  return ranges.some((range) => index >= range.start && index < range.end);
}

/**
 * 扫描 Vue SFC 里所有可显示色块的颜色：
 * 1. `<style>` 块内容；2. 模板 / 脚本里内联 `style="..."` 属性（跳过 script 块）。
 */
export function findVueColors(
  source: string,
  styleRanges: IdeStyleRange[],
  scriptRanges: IdeStyleRange[] = [],
): IdeColorMatch[] {
  const found: IdeColorMatch[] = [];
  for (const range of styleRanges) {
    const slice = source.slice(range.start, range.end);
    for (const match of findCssColors(slice)) {
      found.push({
        start: range.start + match.start,
        length: match.length,
        text: match.text,
        color: match.color,
      });
    }
  }
  const inline = /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  let match: RegExpExecArray | null = inline.exec(source);
  while (match) {
    const attrStart = match.index;
    if (
      !inRanges(attrStart, styleRanges) &&
      !inRanges(attrStart, scriptRanges)
    ) {
      const value = match[1] ?? match[2] ?? '';
      const quoteIndex = match[0].search(/["']/);
      const valueOffset = attrStart + (quoteIndex >= 0 ? quoteIndex + 1 : 0);
      for (const color of findCssColors(value)) {
        found.push({
          start: valueOffset + color.start,
          length: color.length,
          text: color.text,
          color: color.color,
        });
      }
    }
    match = inline.exec(source);
  }
  found.sort((a, b) => a.start - b.start);
  const merged: IdeColorMatch[] = [];
  let lastEnd = -1;
  for (const item of found) {
    if (item.start < lastEnd) continue;
    merged.push(item);
    lastEnd = item.start + item.length;
  }
  return merged;
}
