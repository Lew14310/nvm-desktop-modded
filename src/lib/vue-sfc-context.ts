/**
 * Vue SFC 区块定位：判断某个鼠标/光标位置落在 template / script / style 哪一块里。
 * 纯字符串解析，不依赖 Monaco，方便补全、Emmet、lint 共用。
 */
export type VueBlock = 'template' | 'script' | 'style';

export type VueBlockRange = {
  block: VueBlock;
  /** 区块内容（不含起止标签）起始/结束偏移 */
  start: number;
  end: number;
};

function collectBlocks(text: string, tag: VueBlock, blocks: VueBlockRange[]) {
  const pattern = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}\\s*>`, 'gi');
  let match: RegExpExecArray | null = pattern.exec(text);
  while (match) {
    const openEnd = match.index + match[0].indexOf('>') + 1;
    const content = match[1] ?? '';
    blocks.push({ block: tag, start: openEnd, end: openEnd + content.length });
    match = pattern.exec(text);
  }
}

export function vueBlockRanges(text: string): VueBlockRange[] {
  const blocks: VueBlockRange[] = [];
  collectBlocks(text, 'script', blocks);
  collectBlocks(text, 'style', blocks);
  return blocks;
}

/** 光标偏移量在哪个区块：script / style 命中原样返回，其余一律算 template */
export function vueBlockAt(text: string, offset: number): VueBlock {
  let result: VueBlock = 'template';
  for (const range of vueBlockRanges(text)) {
    if (offset >= range.start && offset <= range.end) result = range.block;
  }
  return result;
}

/** 光标是否落在 `<script setup>`（含 `<script setup lang="ts">`）区块内 */
export function isVueScriptSetupAt(text: string, offset: number): boolean {
  const range = vueBlockRanges(text).find(
    (item) =>
      item.block === 'script' && offset >= item.start && offset <= item.end,
  );
  if (!range) return false;
  const openStart = text.lastIndexOf('<script', range.start);
  const openTag = openStart >= 0 ? text.slice(openStart, range.start) : '';
  return /\bsetup\b/i.test(openTag);
}
