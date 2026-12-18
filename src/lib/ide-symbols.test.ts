import { describe, expect, it } from 'vitest';

import {
  extractWorkspaceSymbols,
  findExportSymbol,
  indexWorkspaceSymbols,
  relativeImportSpecifier,
  searchWorkspaceSymbols,
} from './ide-symbols';

describe('全局符号提取与搜索', () => {
  it('提取导出的函数 / 类 / 变量 / 类型 / 枚举，忽略缩进内部声明', () => {
    const source = [
      "import { foo } from './x';",
      'export async function loadData() {}',
      'export const API_URL = "/api";',
      'export class Repo {}',
      'export interface User { name: string }',
      'export type Id = string;',
      'export enum Status { On, Off }',
      'function localHelper() {}',
      '  export function nestedNotTop() {}',
      'export { a as b, c };',
    ].join('\n');
    const symbols = extractWorkspaceSymbols(source, '/p/src/a.ts');
    expect(
      symbols.map((s) => `${s.name}:${s.kind}:${s.exported}:${s.line}`),
    ).toEqual([
      'loadData:function:true:2',
      'API_URL:variable:true:3',
      'Repo:class:true:4',
      'User:interface:true:5',
      'Id:type:true:6',
      'Status:enum:true:7',
      'localHelper:function:false:8',
      'b:variable:true:10',
      'c:variable:true:10',
    ]);
  });

  it('按名称前缀 / 包含 / 导出状态排序', () => {
    const files = [
      {
        path: '/p/src/a.ts',
        content: 'export function fetchUser() {}\nfunction userHelper() {}',
      },
      {
        path: '/p/src/user.vue',
        content: 'export function UserCard() {}',
      },
    ];
    const symbols = indexWorkspaceSymbols(files);
    const hits = searchWorkspaceSymbols(symbols, 'user');
    expect(hits.map((s) => s.name)).toEqual([
      'UserCard',
      'userHelper',
      'fetchUser',
    ]);
    expect(searchWorkspaceSymbols(symbols, 'fetchUser')).toHaveLength(1);
  });

  it('生成相对 import 路径并去掉 index / 扩展名', () => {
    expect(
      relativeImportSpecifier('/p/src/views/Home.vue', '/p/src/utils/date.ts'),
    ).toBe('../utils/date');
    expect(
      relativeImportSpecifier('/p/src/views/Home.vue', '/p/src/views/Card.vue'),
    ).toBe('./Card.vue');
    expect(
      relativeImportSpecifier('/p/src/views/Home.vue', '/p/src/utils/index.ts'),
    ).toBe('../utils');
    expect(relativeImportSpecifier('/p/src/a.ts', '/p/src/b/c.tsx')).toBe(
      './b/c',
    );
  });

  it('缺失 import 时优先选同名同目录的导出符号', () => {
    const symbols = indexWorkspaceSymbols([
      { path: '/p/src/views/utils.ts', content: 'export function format() {}' },
      { path: '/p/src/utils.ts', content: 'export function format() {}' },
      { path: '/p/src/other.ts', content: 'function format() {}' },
    ]);
    const best = findExportSymbol(symbols, 'format', '/p/src/views/Home.vue');
    expect(best?.path).toBe('/p/src/views/utils.ts');
    expect(
      findExportSymbol(symbols, 'missing', '/p/src/views/Home.vue'),
    ).toBeNull();
  });
});
