import { describe, expect, it } from 'vitest';

import {
  findModuleSpecifierContext,
  findNamedImportContext,
  parsePackageDependencies,
  parsePackageExports,
} from './ide-import-context';

describe('findNamedImportContext', () => {
  const text = "import { Button, | } from 'vant';\n";
  const offset = text.indexOf('|');

  it('识别大括号内的命名导入并给出当前词范围', () => {
    const ctx = findNamedImportContext(text, offset);
    expect(ctx?.packageName).toBe('vant');
    expect(text.slice(ctx?.wordStart, ctx?.wordEnd)).toBe('');
    expect([...(ctx?.existing ?? [])]).toEqual(['Button']);
  });

  it('正在输入成员名时排除当前词，保留其他已写成员', () => {
    const code = "import { Button, Toa } from 'vant'";
    const at = code.indexOf('Toa') + 3;
    const ctx = findNamedImportContext(code, at);
    expect(ctx?.packageName).toBe('vant');
    expect(code.slice(ctx?.wordStart, ctx?.wordEnd)).toBe('Toa');
    expect([...(ctx?.existing ?? [])]).toEqual(['Button']);
  });

  it('支持 as 别名、type 修饰、默认导入与跨行', () => {
    const code =
      "import type Vue, {\n  type Foo as Bar,\n  Button,\n  \n} from 'vant'";
    const at = code.lastIndexOf('\n  ') + 3;
    const ctx = findNamedImportContext(code, at);
    expect(ctx?.packageName).toBe('vant');
    expect([...(ctx?.existing ?? [])]).toEqual(['Bar', 'Button']);
  });

  it('大括号已闭合或不是命名导入时返回 null', () => {
    const closed = "import { Button } from 'vant'\nconst a = 1";
    expect(findNamedImportContext(closed, closed.length)).toBeNull();
    expect(findNamedImportContext('const a = { }', 12)).toBeNull();
    expect(
      findNamedImportContext("import { a, } from './local'", 10)?.packageName,
    ).toBe('./local');
  });

  it('之前闭合的 import 不会污染后面的普通代码', () => {
    const code =
      "import { Button } from 'vant';\nimport { Card, } from 'vant';\nconst x = { }";
    const at = code.indexOf('const x = { ') + 12;
    expect(findNamedImportContext(code, at)).toBeNull();
  });
});

describe('findModuleSpecifierContext', () => {
  it('识别 from / import / require 里的裸包名', () => {
    const from = "import { Button } from 'van'";
    expect(findModuleSpecifierContext(from, from.length - 1)).toEqual({
      typed: 'van',
      contentStart: from.indexOf("'") + 1,
    });
    const side = "import 'van";
    expect(findModuleSpecifierContext(side, side.length)?.typed).toBe('van');
    const req = 'const v = require("va';
    expect(findModuleSpecifierContext(req, req.length)?.typed).toBe('va');
    const scoped = "import x from '@vue/router";
    expect(findModuleSpecifierContext(scoped, scoped.length)?.typed).toBe(
      '@vue/router',
    );
  });

  it('相对路径、别名、子路径与注释交给别的补全处理', () => {
    for (const code of [
      "import x from './van",
      "import x from '../van",
      "import x from '@/van",
      "import x from '~/van",
      "import x from 'vant/es/but",
      "import x from '@scope/pkg/sub",
      "import x from '#internal",
      "// import x from 'van",
    ]) {
      expect(findModuleSpecifierContext(code, code.length)).toBeNull();
    }
  });
});

describe('parsePackageDependencies', () => {
  it('dependencies 优先，devDependencies 排后并去重', () => {
    const deps = parsePackageDependencies(
      JSON.stringify({
        devDependencies: { vant: '^4.0.0', vite: '^5.0.0' },
        dependencies: { vue: '^3.4.0', vant: '^4.10.2' },
        peerDependencies: { react: '^18' },
        optionalDependencies: { fsevents: '^2' },
      }),
    );
    expect(deps.map((item) => `${item.name}:${item.dev}`)).toEqual([
      'fsevents:false',
      'react:false',
      'vant:false',
      'vue:false',
      'vite:true',
    ]);
    expect(deps.find((item) => item.name === 'vant')?.version).toBe('^4.10.2');
  });

  it('坏 JSON 或无依赖时返回空数组', () => {
    expect(parsePackageDependencies('{oops')).toEqual([]);
    expect(parsePackageDependencies('{"name":"x"}')).toEqual([]);
  });
});

describe('parsePackageExports', () => {
  const files = [
    {
      path: 'index.d.ts',
      content: [
        '// comment export declare function fake()',
        "export * from './button';",
        "export * from './toast.js';",
        "export * as utils from './utils';",
        "export { Card, type CardProps as Props, default as CardPlugin } from './card';",
        'export declare function install(app: unknown): void;',
        'export declare const version: string;',
        'export interface ConfigProviderProps { a: string }',
        'export type Size = "small" | "large";',
        'export {',
        '  Popup,',
        '  type PopupProps,',
        "} from './popup';",
        'export {',
        '  /* inner helper */ helper,',
        '};',
        'function helper() {}',
        'interface NotExported {}',
      ].join('\n'),
    },
    {
      path: 'button.d.ts',
      content: [
        "export * from './button/Button';",
        'export declare const Button: unknown;',
      ].join('\n'),
    },
    {
      path: 'button/Button.d.ts',
      content:
        'export declare const ButtonGroup: unknown;\nexport default Button;',
    },
    {
      path: 'toast.d.ts',
      content: 'export declare function showToast(): void;',
    },
    { path: 'utils.d.ts', content: 'export declare const useRect: unknown;' },
    {
      path: 'card.d.ts',
      content:
        'export interface Card { step: number }\nexport interface CardProps {}',
    },
    { path: 'popup.d.ts', content: 'export interface Popup { a: number }' },
  ];

  it('沿 export * 收集导出，跳过 default 与非导出声明', () => {
    const exports = parsePackageExports(files, 'index.d.ts');
    const names = exports.map((item) => item.name);
    expect(names).toContain('Button');
    expect(names).toContain('ButtonGroup');
    expect(names).toContain('showToast');
    expect(names).toContain('utils');
    expect(names).toContain('Card');
    expect(names).toContain('Props');
    expect(names).toContain('CardPlugin');
    expect(names).toContain('install');
    expect(names).toContain('version');
    expect(names).toContain('ConfigProviderProps');
    expect(names).toContain('Size');
    expect(names).toContain('Popup');
    expect(names).toContain('PopupProps');
    expect(names).toContain('helper');
    expect(names).not.toContain('default');
    expect(names).not.toContain('NotExported');
    expect(names).not.toContain('fake');
    const kinds = Object.fromEntries(
      exports.map((item) => [item.name, item.kind]),
    );
    expect(kinds.showToast).toBe('function');
    expect(kinds.install).toBe('function');
    expect(kinds.Card).toBe('value');
    expect(kinds.Size).toBe('type');
    expect(kinds.ConfigProviderProps).toBe('type');
    // function 排在 type 之前
    expect(exports.findIndex((item) => item.name === 'showToast')).toBeLessThan(
      exports.findIndex((item) => item.name === 'Size'),
    );
  });

  it('入口带子目录（lib/index.d.ts）与缺失入口', () => {
    const nested = files.map((file) => ({
      path: file.path === 'index.d.ts' ? 'lib/index.d.ts' : `lib/${file.path}`,
      content: file.content,
    }));
    const exports = parsePackageExports(nested, 'lib/index.d.ts');
    expect(exports.some((item) => item.name === 'Button')).toBe(true);
    expect(parsePackageExports(nested, 'missing.d.ts')).toEqual([]);
    expect(parsePackageExports([], 'index.d.ts')).toEqual([]);
  });
});
