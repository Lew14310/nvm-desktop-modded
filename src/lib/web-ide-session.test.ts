import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  IDE_RECENT_KEY,
  IDE_SESSION_KEY,
  normalizeSession,
  pushRecentFile,
  readRecentFiles,
  readSession,
  writeSession,
} from './web-ide-session';

function stubStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    },
  });
  return store;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('normalizeSession', () => {
  it('去重并限制激活文件必须在标签里', () => {
    expect(
      normalizeSession({
        tabs: ['/a', '/b', '/a', 3],
        active: '/c',
        expanded: ['/dir', '/dir'],
      }),
    ).toEqual({ tabs: ['/a', '/b'], active: '/a', expanded: ['/dir'] });
  });

  it('非对象回退空会话', () => {
    expect(normalizeSession(null)).toEqual({
      tabs: [],
      active: null,
      expanded: [],
    });
  });
});

describe('会话读写', () => {
  it('按项目根目录分别保存和读取', () => {
    const store = stubStorage();
    writeSession('/p1', {
      tabs: ['/p1/a.ts'],
      active: '/p1/a.ts',
      expanded: ['/p1/src'],
    });
    writeSession('/p2', {
      tabs: ['/p2/b.ts'],
      active: '/p2/b.ts',
      expanded: [],
    });
    expect(readSession('/p1')).toEqual({
      tabs: ['/p1/a.ts'],
      active: '/p1/a.ts',
      expanded: ['/p1/src'],
    });
    expect(readSession('/p2')?.active).toBe('/p2/b.ts');
    expect(readSession('/missing')).toBeNull();
    expect(JSON.parse(store.get(IDE_SESSION_KEY) ?? '{}')).toHaveProperty(
      '/p1',
    );
  });

  it('损坏的数据不会抛错', () => {
    stubStorage({ [IDE_SESSION_KEY]: '{bad', [IDE_RECENT_KEY]: 'nope' });
    expect(readSession('/p1')).toBeNull();
    expect(readRecentFiles('/p1')).toEqual([]);
  });
});

describe('最近文件', () => {
  it('新打开的文件排最前且去重', () => {
    stubStorage();
    pushRecentFile('/p1', '/p1/a.ts');
    pushRecentFile('/p1', '/p1/b.ts');
    pushRecentFile('/p1', '/p1/a.ts');
    expect(readRecentFiles('/p1')).toEqual(['/p1/a.ts', '/p1/b.ts']);
    expect(readRecentFiles('/p2')).toEqual([]);
  });
});
