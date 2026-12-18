import { describe, expect, it } from 'vitest';

import {
  cleanBookmarkLabel,
  sortBookmarks,
  toggleBookmarkInList,
  type IdeBookmark,
} from './ide-bookmarks';

const item = (path: string, line: number, label = ''): IdeBookmark => ({
  path,
  line,
  label,
});

describe('ide-bookmarks', () => {
  it('toggles a new bookmark on and off', () => {
    const added = toggleBookmarkInList([], item('C:/p/a.ts', 3, 'const a = 1'));
    expect(added.added).toBe(true);
    expect(added.next).toHaveLength(1);
    expect(added.next[0]).toEqual(item('C:/p/a.ts', 3, 'const a = 1'));

    const removed = toggleBookmarkInList(added.next, item('C:/p/a.ts', 3));
    expect(removed.added).toBe(false);
    expect(removed.removed).toEqual(item('C:/p/a.ts', 3, 'const a = 1'));
    expect(removed.next).toEqual([]);
  });

  it('keeps bookmarks from different lines and files', () => {
    let list: IdeBookmark[] = [item('C:/p/b.ts', 9)];
    list = toggleBookmarkInList(list, item('C:/p/a.ts', 12)).next;
    list = toggleBookmarkInList(list, item('C:/p/a.ts', 2)).next;
    expect(list.map((entry) => `${entry.path}:${entry.line}`)).toEqual([
      'C:/p/a.ts:2',
      'C:/p/a.ts:12',
      'C:/p/b.ts:9',
    ]);
  });

  it('sorts by path then line', () => {
    expect(
      sortBookmarks([
        item('C:/p/b.ts', 1),
        item('C:/p/a.ts', 9),
        item('C:/p/a.ts', 2),
      ]).map((entry) => `${entry.path}:${entry.line}`),
    ).toEqual(['C:/p/a.ts:2', 'C:/p/a.ts:9', 'C:/p/b.ts:1']);
  });

  it('cleans and truncates labels', () => {
    expect(cleanBookmarkLabel('  const   a = 1  ')).toBe('const a = 1');
    const long = 'x'.repeat(120);
    expect(cleanBookmarkLabel(long)).toHaveLength(80);
    expect(cleanBookmarkLabel(long).endsWith('…')).toBe(true);
  });
});
