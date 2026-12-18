import { describe, expect, it, vi } from 'vitest';

vi.mock('monaco-editor', () => ({}));
vi.mock('@/services/cmds', () => ({ webIdeStat: vi.fn() }));

import {
  findImportSpecifierAtLine,
  importResolutionCandidates,
  isLocalImportSpecifier,
} from './ide-import-links';

describe('ide-import-links', () => {
  it('finds relative import specifier under cursor', () => {
    const line = `import SelfDivision from './Component/content/selfDivision/selfDivision.vue'`;
    const quote = line.indexOf("'");
    const hit = findImportSpecifierAtLine(line, quote + 4);
    expect(hit).toEqual({
      specifier: './Component/content/selfDivision/selfDivision.vue',
      start: quote + 2,
      end: line.length,
    });
  });

  it('handles require and type imports, ignores plain strings', () => {
    const req = `const x = require('../utils/a')`;
    const hit = findImportSpecifierAtLine(req, req.indexOf('utils'));
    expect(hit?.specifier).toBe('../utils/a');
    const plain = `const s = "hello world"`;
    expect(findImportSpecifierAtLine(plain, plain.indexOf('world'))).toBeNull();
    expect(findImportSpecifierAtLine(`import Foo from 'vue'`, 0)).toBeNull();
  });

  it('distinguishes local and package specifiers', () => {
    expect(isLocalImportSpecifier('./a.vue')).toBe(true);
    expect(isLocalImportSpecifier('../a')).toBe(true);
    expect(isLocalImportSpecifier('@/components/a.vue')).toBe(true);
    expect(isLocalImportSpecifier('vue')).toBe(false);
    expect(isLocalImportSpecifier('element-plus')).toBe(false);
  });

  it('builds relative candidates with extension fallbacks', () => {
    const list = importResolutionCandidates(
      './Component/selfDivision.vue',
      'C:\\proj\\src\\views\\Home.vue',
      'C:\\proj',
    );
    expect(list[0]).toBe('C:\\proj\\src\\views\\Component\\selfDivision.vue');
  });

  it('tries src and root for alias paths with extensions and index files', () => {
    const list = importResolutionCandidates(
      '@/common/types',
      'C:\\proj\\src\\views\\Home.vue',
      'C:\\proj',
    );
    expect(list).toContain('C:\\proj\\src\\common\\types.ts');
    expect(list).toContain('C:\\proj\\common\\types.ts');
    expect(list).toContain('C:\\proj\\src\\common\\types\\index.ts');
    expect(
      importResolutionCandidates('antd', 'C:\\proj\\a.ts', 'C:\\proj'),
    ).toEqual([]);
  });
});
