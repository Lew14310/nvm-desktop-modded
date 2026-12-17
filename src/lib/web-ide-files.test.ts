import { describe, expect, it } from 'vitest';

import {
  BLANK_FILE_TEMPLATE,
  NEW_ENTRY_TEMPLATES,
  ancestorsUnderRoot,
  canMoveEntryToDir,
  duplicateName,
  findEntryByPath,
  flattenVisibleEntries,
  formatFileSize,
  isSameOrInside,
  parentDir,
  remapPathAfterRename,
  remapTreeAfterRename,
  removeTreeUnder,
  sortIdeEntries,
  validateEntryName,
} from './web-ide-files';

describe('validateEntryName', () => {
  it('普通文件名、带扩展名、隐藏文件都合法', () => {
    expect(validateEntryName('App.vue')).toBeNull();
    expect(validateEntryName('.editorconfig')).toBeNull();
    expect(validateEntryName('Dockerfile')).toBeNull();
  });

  it('允许带子路径（如 .devcontainer/devcontainer.json）', () => {
    expect(validateEntryName('.devcontainer/devcontainer.json')).toBeNull();
    expect(validateEntryName('a/b/c.txt')).toBeNull();
  });

  it('空串或纯空白报 empty', () => {
    expect(validateEntryName('')).toBe('empty');
    expect(validateEntryName('   ')).toBe('empty');
  });

  it('非法字符报 illegal', () => {
    expect(validateEntryName('a<b')).toBe('illegal');
    expect(validateEntryName('a:b')).toBe('illegal');
    expect(validateEntryName('a?b')).toBe('illegal');
    expect(validateEntryName('a\u0000b')).toBe('illegal');
  });

  it('绝对路径、..、多余斜杠报 traversal', () => {
    expect(validateEntryName('/etc/passwd')).toBe('traversal');
    expect(validateEntryName('../x')).toBe('traversal');
    expect(validateEntryName('a/../b')).toBe('traversal');
    expect(validateEntryName('a//b')).toBe('traversal');
    expect(validateEntryName('a/')).toBe('traversal');
    expect(validateEntryName('./a')).toBe('traversal');
  });
});

describe('parentDir', () => {
  it('posix 与 windows 都能取父目录', () => {
    expect(parentDir('/a/b/c.txt')).toBe('/a/b');
    expect(parentDir('C:\\project\\src\\main.ts')).toBe('C:\\project\\src');
  });

  it('顶层路径返回根', () => {
    expect(parentDir('/a')).toBe('/');
    expect(parentDir('C:\\a')).toBe('C:\\');
  });
});

describe('isSameOrInside', () => {
  it('自身与子路径为真', () => {
    expect(isSameOrInside('/a/b', '/a/b')).toBe(true);
    expect(isSameOrInside('/a/b/c.txt', '/a/b')).toBe(true);
    expect(isSameOrInside('C:\\a\\b\\c.txt', 'C:\\a\\b')).toBe(true);
  });

  it('同前缀但不是子路径为假', () => {
    expect(isSameOrInside('/a/bc', '/a/b')).toBe(false);
    expect(isSameOrInside('/a/other', '/a/b')).toBe(false);
  });
});

describe('remapPathAfterRename', () => {
  it('目录自身与里面所有路径都换前缀', () => {
    expect(remapPathAfterRename('/p/src', '/p/src', '/p/app')).toBe('/p/app');
    expect(remapPathAfterRename('/p/src/a.ts', '/p/src', '/p/app')).toBe(
      '/p/app/a.ts',
    );
  });

  it('不在目录内的路径保持不变', () => {
    expect(remapPathAfterRename('/p/src2/a.ts', '/p/src', '/p/app')).toBe(
      '/p/src2/a.ts',
    );
  });
});

describe('NEW_ENTRY_TEMPLATES', () => {
  it('顺序与 JetBrains 新建菜单一致且 key 唯一', () => {
    expect(NEW_ENTRY_TEMPLATES.map((item) => item.key)).toEqual([
      'scratch',
      'folder',
      'vue',
      'javascript',
      'typescript',
      'tsconfig',
      'html',
      'stylesheet',
      'package-json',
      'dockerfile',
      'devcontainer',
      'http',
      'openapi',
      'editorconfig',
      'datasource',
    ]);
    expect(new Set(NEW_ENTRY_TEMPLATES.map((item) => item.key)).size).toBe(
      NEW_ENTRY_TEMPLATES.length,
    );
  });

  it('只有「目录」是 dir，其它都是带默认名的文件', () => {
    const folders = NEW_ENTRY_TEMPLATES.filter((item) => item.kind === 'dir');
    expect(folders.map((item) => item.key)).toEqual(['folder']);
    for (const item of NEW_ENTRY_TEMPLATES) {
      expect(item.defaultName.length).toBeGreaterThan(0);
      expect(validateEntryName(item.defaultName)).toBeNull();
    }
  });

  it('配置文件带初始内容，Vue 组件带 SFC 模板', () => {
    const vue = NEW_ENTRY_TEMPLATES.find((item) => item.key === 'vue')!;
    expect(vue.content).toContain('<template>');
    expect(vue.content).toContain('<script setup>');
    const tsconfig = NEW_ENTRY_TEMPLATES.find(
      (item) => item.key === 'tsconfig',
    )!;
    expect(() => JSON.parse(tsconfig.content)).not.toThrow();
    expect(JSON.parse(tsconfig.content).compilerOptions).toBeTruthy();
  });
});

describe('sortIdeEntries', () => {
  const entries = [
    { name: 'b.ts', path: '/p/b.ts', isDir: false, mtime: 100 },
    { name: 'zdir', path: '/p/zdir', isDir: true, mtime: 50 },
    { name: 'a.ts', path: '/p/a.ts', isDir: false, mtime: 300 },
    { name: 'Adir', path: '/p/Adir', isDir: true, mtime: 200 },
  ];

  it('default 按名称：目录在前、忽略大小写', () => {
    expect(sortIdeEntries(entries).map((item) => item.name)).toEqual([
      'Adir',
      'zdir',
      'a.ts',
      'b.ts',
    ]);
  });

  it('time 模式：目录仍在前，同组内修改时间新的在前', () => {
    expect(sortIdeEntries(entries, 'time').map((item) => item.name)).toEqual([
      'Adir',
      'zdir',
      'a.ts',
      'b.ts',
    ]);
    const files = [
      { name: 'old.ts', path: '/p/old.ts', isDir: false, mtime: 10 },
      { name: 'new.ts', path: '/p/new.ts', isDir: false, mtime: 20 },
    ];
    expect(sortIdeEntries(files, 'time').map((item) => item.name)).toEqual([
      'new.ts',
      'old.ts',
    ]);
  });

  it('不改动入参数组', () => {
    const copy = [...entries];
    sortIdeEntries(copy, 'time');
    expect(copy).toEqual(entries);
  });
});

describe('duplicateName', () => {
  it('保留扩展名放 copy', () => {
    expect(duplicateName('App.vue')).toBe('App copy.vue');
    expect(duplicateName('a.test.ts')).toBe('a.test copy.ts');
  });

  it('目录、隐藏文件不带扩展名', () => {
    expect(duplicateName('src')).toBe('src copy');
    expect(duplicateName('.gitignore')).toBe('.gitignore copy');
  });
});

describe('ancestorsUnderRoot', () => {
  it('文件返回从 root 下一层到父目录', () => {
    expect(ancestorsUnderRoot('/p', '/p/src/a/b.ts')).toEqual([
      '/p/src',
      '/p/src/a',
    ]);
    expect(ancestorsUnderRoot('/p', '/p/top.ts')).toEqual([]);
  });

  it('目录本身不包含在内', () => {
    expect(ancestorsUnderRoot('/p', '/p/src/a')).toEqual(['/p/src']);
    expect(ancestorsUnderRoot('/p', '/p/src')).toEqual([]);
  });

  it('root 自身与外部路径返回空', () => {
    expect(ancestorsUnderRoot('/p', '/p')).toEqual([]);
    expect(ancestorsUnderRoot('/p', '/other/a')).toEqual([]);
  });

  it('Windows 路径同样成立', () => {
    expect(ancestorsUnderRoot('C:\\proj', 'C:\\proj\\src\\a.ts')).toEqual([
      'C:\\proj\\src',
    ]);
  });
});

describe('remapTreeAfterRename / removeTreeUnder / findEntryByPath / flatten', () => {
  const tree = {
    '/p': [
      { name: 'src', path: '/p/src', isDir: true, mtime: 1 },
      { name: 'old.ts', path: '/p/old.ts', isDir: false, mtime: 2 },
    ],
    '/p/src': [{ name: 'a.ts', path: '/p/src/a.ts', isDir: false, mtime: 3 }],
  };

  it('目录改名后键与条目路径同步，条目名取新 basename', () => {
    const next = remapTreeAfterRename(tree, '/p/src', '/p/app');
    expect(next['/p/src']).toBeUndefined();
    expect(next['/p']?.map((item) => `${item.name}:${item.path}`)).toEqual([
      'app:/p/app',
      'old.ts:/p/old.ts',
    ]);
    expect(next['/p/app']).toEqual([
      { name: 'a.ts', path: '/p/app/a.ts', isDir: false, mtime: 3 },
    ]);
  });

  it('文件改名只改对应条目', () => {
    const next = remapTreeAfterRename(tree, '/p/old.ts', '/p/new.ts');
    expect(next['/p']?.map((item) => item.name)).toEqual(['src', 'new.ts']);
    expect(next['/p/src']).toEqual(tree['/p/src']);
  });

  it('removeTreeUnder 删掉自身与内部所有键', () => {
    const next = removeTreeUnder(tree, '/p/src');
    expect(Object.keys(next)).toEqual(['/p']);
  });

  it('findEntryByPath 跨所有已加载目录查找', () => {
    expect(findEntryByPath(tree, '/p/src/a.ts')?.name).toBe('a.ts');
    expect(findEntryByPath(tree, '/p/none.ts')).toBeNull();
  });

  it('flattenVisibleEntries 只展开已展开目录，顺序与树一致', () => {
    expect(
      flattenVisibleEntries(tree['/p'], tree, new Set(['/p/src'])).map(
        (item) => item.name,
      ),
    ).toEqual(['src', 'a.ts', 'old.ts']);
    expect(
      flattenVisibleEntries(tree['/p'], tree, new Set()).map(
        (item) => item.name,
      ),
    ).toEqual(['src', 'old.ts']);
  });

  it('BLANK_FILE_TEMPLATE 是空白文件模板', () => {
    expect(BLANK_FILE_TEMPLATE.kind).toBe('file');
    expect(BLANK_FILE_TEMPLATE.content).toBe('');
    expect(validateEntryName(BLANK_FILE_TEMPLATE.defaultName)).toBeNull();
  });
});

describe('formatFileSize', () => {
  it('B / KB / MB 换算与小数位', () => {
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(-5)).toBe('0 B');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(1024)).toBe('1 KB');
    expect(formatFileSize(1536)).toBe('1.5 KB');
    expect(formatFileSize(1024 * 1024)).toBe('1 MB');
    expect(formatFileSize(12.6 * 1024 * 1024)).toBe('13 MB');
  });
});

describe('canMoveEntryToDir', () => {
  it('不能把目录拖进自己或自己的子目录，不能原地放', () => {
    expect(canMoveEntryToDir('/p/src', true, '/p/src')).toBe(false);
    expect(canMoveEntryToDir('/p/src', true, '/p/src/sub')).toBe(false);
    expect(canMoveEntryToDir('/p/a.ts', false, '/p')).toBe(false);
  });

  it('文件拖进别的目录或目录拖进兄弟目录允许', () => {
    expect(canMoveEntryToDir('/p/src/a.ts', false, '/p/lib')).toBe(true);
    expect(canMoveEntryToDir('/p/src/a.ts', false, '/p/lib/sub')).toBe(true);
    expect(canMoveEntryToDir('/p/src', true, '/p/lib')).toBe(true);
  });
});
