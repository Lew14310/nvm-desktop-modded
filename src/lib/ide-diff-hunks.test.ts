import { describe, expect, it } from 'vitest';

import { buildHunkPatch, parseUnifiedDiff } from './ide-diff-hunks';

const SAMPLE = [
  'diff --git a/src/a.ts b/src/a.ts',
  'index 1111111..2222222 100644',
  '--- a/src/a.ts',
  '+++ b/src/a.ts',
  '@@ -1,4 +1,4 @@',
  ' const a = 1;',
  '-const b = 2;',
  '+const b = 3;',
  ' const c = 4;',
  ' export { a, b, c };',
  '@@ -10,3 +10,4 @@ function demo() {',
  ' line1',
  '+line2',
  ' line3',
  ' line4',
  '',
].join('\n');

describe('ide-diff-hunks', () => {
  it('解析 hunk 头部与行类型', () => {
    const parsed = parseUnifiedDiff(SAMPLE);
    expect(parsed.oldPath).toBe('src/a.ts');
    expect(parsed.newPath).toBe('src/a.ts');
    expect(parsed.hunks).toHaveLength(2);
    expect(parsed.hunks[0]?.additions).toBe(1);
    expect(parsed.hunks[0]?.deletions).toBe(1);
    expect(parsed.hunks[0]?.lines.map((l) => l.kind)).toEqual([
      'context',
      'del',
      'add',
      'context',
      'context',
    ]);
  });

  it('按块拼出可应用补丁（保留文件头）', () => {
    const parsed = parseUnifiedDiff(SAMPLE);
    const patch = buildHunkPatch(parsed, [1]);
    expect(patch).toContain('diff --git a/src/a.ts b/src/a.ts');
    expect(patch).toContain('@@ -10,3 +10,4 @@');
    expect(patch).not.toContain('@@ -1,4 +1,4 @@');
  });
});
