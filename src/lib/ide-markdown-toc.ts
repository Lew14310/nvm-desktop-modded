/**
 * Markdown 预览目录（TOC）：从源码提取标题行、生成稳定 slug，供目录跟随滚动与点击跳转。
 */

export interface IdeMarkdownHeading {
  level: number;
  text: string;
  /** 1 起始源码行号 */
  line: number;
  id: string;
}

export function slugifyHeading(text: string): string {
  const plain = text
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_~]/g, '')
    .trim()
    .toLowerCase();
  const slug = plain
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return slug || 'section';
}

/** 提取 ATX 标题（跳过 fenced code block 内的 # 行） */
export function extractMarkdownHeadings(source: string): IdeMarkdownHeading[] {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const out: IdeMarkdownHeading[] = [];
  const used = new Map<string, number>();
  let fence: string | null = null;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    const fenceMatch = /^\s*(```+|~~~+)/.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1]![0]!;
      if (fence === null) fence = marker;
      else if (fence === marker) fence = null;
      continue;
    }
    if (fence !== null) continue;
    const match = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (!match) continue;
    const raw = (match[2] ?? '').trim();
    if (!raw) continue;
    const base = slugifyHeading(raw);
    const count = used.get(base) ?? 0;
    used.set(base, count + 1);
    out.push({
      level: match[1]!.length,
      text: raw.replace(/[*_`~]/g, ''),
      line: index + 1,
      id: count === 0 ? base : `${base}-${count}`,
    });
  }
  return out;
}

/** 源文件滚动比例 → 预览滚动比例（0~1），无滚动空间时返回 0 */
export function scrollRatio(
  scrollTop: number,
  scrollHeight: number,
  clientHeight: number,
): number {
  const max = scrollHeight - clientHeight;
  if (!Number.isFinite(max) || max <= 0) return 0;
  return Math.min(1, Math.max(0, scrollTop / max));
}

/**
 * 根据预览滚动位置找到当前高亮的标题下标。
 * offsets 为各标题元素相对滚动容器顶部的偏移（按顺序）。
 */
export function activeHeadingIndex(
  offsets: readonly number[],
  scrollTop: number,
  threshold = 24,
): number {
  let active = 0;
  for (let index = 0; index < offsets.length; index += 1) {
    if ((offsets[index] ?? 0) - threshold <= scrollTop) active = index;
    else break;
  }
  return active;
}
