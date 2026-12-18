/**
 * Git 合并冲突标记解析：逐块采用当前（ours）/ 传入（theirs）/ 两者都保留。
 * 纯函数，不依赖 Monaco；行号 1 起始。
 */

export interface IdeConflictBlock {
  /** 块序号（0 起始） */
  index: number;
  /** `<<<<<<<` 所在行（1 起始） */
  startLine: number;
  /** `=======` 所在行（1 起始） */
  separatorLine: number;
  /** `>>>>>>>` 所在行（1 起始） */
  endLine: number;
  oursLabel: string;
  theirsLabel: string;
  ours: string;
  theirs: string;
  /** 若存在 `|||||||` 基准段，记录其内容 */
  base: string | null;
}

export type IdeConflictChoice = 'ours' | 'theirs' | 'both';

export function parseConflictBlocks(source: string): IdeConflictBlock[] {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const blocks: IdeConflictBlock[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (!line.startsWith('<<<<<<<')) {
      i += 1;
      continue;
    }
    const startLine = i + 1;
    const oursLabel = line.slice(7).trim();
    const ours: string[] = [];
    let base: string[] | null = null;
    const baseLines: string[] = [];
    const theirs: string[] = [];
    let separatorLine = -1;
    let endLine = -1;
    let theirsLabel = '';
    let stage: 'ours' | 'base' | 'theirs' = 'ours';
    let j = i + 1;
    for (; j < lines.length; j += 1) {
      const current = lines[j] ?? '';
      if (stage === 'ours' && current.startsWith('|||||||')) {
        stage = 'base';
        base = baseLines;
        continue;
      }
      if (stage !== 'theirs' && current.startsWith('=======')) {
        stage = 'theirs';
        separatorLine = j + 1;
        continue;
      }
      if (current.startsWith('>>>>>>>')) {
        endLine = j + 1;
        theirsLabel = current.slice(7).trim();
        break;
      }
      if (stage === 'ours') ours.push(current);
      else if (stage === 'base') baseLines.push(current);
      else theirs.push(current);
    }
    if (endLine > 0 && separatorLine > 0) {
      blocks.push({
        index: blocks.length,
        startLine,
        separatorLine,
        endLine,
        oursLabel,
        theirsLabel,
        ours: ours.join('\n'),
        theirs: theirs.join('\n'),
        base: base ? baseLines.join('\n') : null,
      });
      i = j + 1;
    } else {
      i += 1;
    }
  }
  return blocks;
}

function replacementLines(
  block: IdeConflictBlock,
  choice: IdeConflictChoice,
): string[] {
  if (choice === 'ours') return block.ours ? block.ours.split('\n') : [];
  if (choice === 'theirs') return block.theirs ? block.theirs.split('\n') : [];
  const parts: string[] = [];
  if (block.ours) parts.push(block.ours);
  if (block.theirs) parts.push(block.theirs);
  return parts.join('\n').split('\n');
}

/**
 * 按给定块与选择生成替换后的整份文本。
 * 只替换目标块；其余冲突块保持原样，方便用户逐个处理。
 */
export function resolveConflictBlock(
  source: string,
  block: IdeConflictBlock,
  choice: IdeConflictChoice,
): { text: string; count: number } {
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const replacement = replacementLines(block, choice);
  const next = [
    ...lines.slice(0, block.startLine - 1),
    ...replacement,
    ...lines.slice(block.endLine),
  ];
  return { text: next.join(eol), count: 1 };
}

/** 一次性解决全部冲突块 */
export function resolveAllConflicts(
  source: string,
  choice: IdeConflictChoice,
): { text: string; count: number } {
  let text = source;
  let count = 0;
  // 每次都从头重解析，避免行号漂移
  for (let guard = 0; guard < 500; guard += 1) {
    const blocks = parseConflictBlocks(text);
    const block = blocks[0];
    if (!block) break;
    text = resolveConflictBlock(text, block, choice).text;
    count += 1;
  }
  return { text, count };
}
