import { describe, expect, it } from 'vitest';

import {
  countIdeProblems,
  groupIdeProblems,
  mergeIdeProblems,
  sortIdeProblems,
  type IdeProblem,
} from './ide-problems';

function problem(partial: Partial<IdeProblem> & { path: string }): IdeProblem {
  return {
    line: 1,
    column: 1,
    severity: 'error',
    message: 'oops',
    source: 'typescript',
    ...partial,
  };
}

describe('ide-problems', () => {
  it('sorts by path, line, column and message', () => {
    const sorted = sortIdeProblems([
      problem({ path: '/p/b.ts', line: 2 }),
      problem({ path: '/p/a.ts', line: 9 }),
      problem({ path: '/p/a.ts', line: 3, column: 8 }),
      problem({ path: '/p/a.ts', line: 3, column: 2 }),
    ]);
    expect(
      sorted.map((item) => `${item.path}:${item.line}:${item.column}`),
    ).toEqual(['/p/a.ts:3:2', '/p/a.ts:3:8', '/p/a.ts:9:1', '/p/b.ts:2:1']);
  });

  it('groups by file and counts errors / warnings', () => {
    const items = [
      problem({ path: '/p/a.ts', line: 1, severity: 'warning' }),
      problem({ path: '/p/a.ts', line: 2 }),
      problem({ path: '/p/b.js', severity: 'warning' }),
    ];
    const groups = groupIdeProblems(items);
    expect(groups.map((group) => [group.name, group.items.length])).toEqual([
      ['a.ts', 2],
      ['b.js', 1],
    ]);
    expect(countIdeProblems(items)).toEqual({ errors: 1, warnings: 2 });
  });

  it('merges open markers and scan results without duplicates', () => {
    const entries = [
      problem({ path: '/p/open.ts', message: 'open marker', source: 'review' }),
      problem({ path: '/p/closed.ts', message: 'scan only', source: 'review' }),
      problem({ path: '/p/closed.ts', message: 'scan only', source: 'review' }),
      problem({ path: '/p/open.ts', message: 'stale scan', source: 'review' }),
    ];
    const merged = mergeIdeProblems(
      entries.slice(0, 1),
      entries.slice(1),
      new Set(['/p/open.ts']),
    );
    expect(merged.map((item) => `${item.path}:${item.message}`)).toEqual([
      '/p/open.ts:open marker',
      '/p/closed.ts:scan only',
    ]);
  });
});
