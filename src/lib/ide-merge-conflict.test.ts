import { describe, expect, it } from 'vitest';

import {
  parseConflictBlocks,
  resolveAllConflicts,
  resolveConflictBlock,
} from './ide-merge-conflict';

const CONFLICT = [
  'line before',
  '<<<<<<< HEAD',
  'const value = 1;',
  '=======',
  'const value = 2;',
  '>>>>>>> feature',
  'line after',
  '',
].join('\n');

describe('ide-merge-conflict', () => {
  it('解析冲突区块并保留标签与两侧内容', () => {
    const blocks = parseConflictBlocks(CONFLICT);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      startLine: 2,
      separatorLine: 4,
      endLine: 6,
      oursLabel: 'HEAD',
      theirsLabel: 'feature',
      ours: 'const value = 1;',
      theirs: 'const value = 2;',
    });
  });

  it('逐块采用当前/传入/两者', () => {
    const block = parseConflictBlocks(CONFLICT)[0]!;
    expect(resolveConflictBlock(CONFLICT, block, 'ours').text).toBe(
      'line before\nconst value = 1;\nline after\n',
    );
    expect(resolveConflictBlock(CONFLICT, block, 'theirs').text).toBe(
      'line before\nconst value = 2;\nline after\n',
    );
    expect(resolveConflictBlock(CONFLICT, block, 'both').text).toBe(
      'line before\nconst value = 1;\nconst value = 2;\nline after\n',
    );
  });

  it('解析带基准段（diff3）的冲突块', () => {
    const source = [
      '<<<<<<< ours',
      'a',
      '||||||| base',
      'b',
      '=======',
      'c',
      '>>>>>>> theirs',
    ].join('\n');
    const block = parseConflictBlocks(source)[0]!;
    expect(block.base).toBe('b');
    expect(block.ours).toBe('a');
    expect(block.theirs).toBe('c');
  });

  it('一次解决所有块', () => {
    const source = `${CONFLICT}\n${CONFLICT}`;
    const result = resolveAllConflicts(source, 'theirs');
    expect(result.count).toBe(2);
    expect(result.text).not.toContain('<<<<<<<');
  });
});
