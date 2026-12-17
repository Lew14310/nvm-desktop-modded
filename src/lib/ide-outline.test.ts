import { describe, expect, it } from 'vitest';

import { extractOutlineSymbols, symbolsAtLine } from './ide-outline';

describe('extractOutlineSymbols', () => {
  it('提取 TS 类 / 函数 / 箭头函数 / 方法', () => {
    const source = `
export class Foo {
  bar() {
    return 1;
  }
}
export interface Props { a: string }
export type Kind = 'a' | 'b';
const compute = (n: number) => n * 2;
export async function loadData() {
  const inner = 1;
  return inner;
}
`;
    const symbols = extractOutlineSymbols('typescript', source);
    const names = symbols.map((item) => `${item.kind}:${item.name}`);
    expect(names).toContain('class:Foo');
    expect(names).toContain('method:bar');
    expect(names).toContain('interface:Props');
    expect(names).toContain('type:Kind');
    expect(names).toContain('function:compute');
    expect(names).toContain('function:loadData');
    expect(symbols.every((item) => item.line >= 1)).toBe(true);
  });

  it('忽略 if / for 等方法误判', () => {
    const source = `function run() {\n  if (ok) {\n    return 1;\n  }\n}`;
    const symbols = extractOutlineSymbols('javascript', source);
    expect(symbols.map((item) => item.name)).toEqual(['run']);
  });

  it('Vue 提取区块、脚本符号与组件/样式', () => {
    const source = `<template>\n  <MyCard />\n  <div class="card">x</div>\n</template>\n<script setup lang="ts">\nfunction greet() {}\nconst count = ref(0)\n</script>\n<style scoped>\n.card { color: red; }\n</style>`;
    const symbols = extractOutlineSymbols('vue', source);
    const names = symbols.map((item) => item.name);
    expect(names).toContain('<template>');
    expect(names).toContain('<script>');
    expect(names).toContain('greet');
    expect(names).toContain('<MyCard>');
    expect(names).toContain('.card');
  });

  it('Markdown 标题按层级提取', () => {
    const symbols = extractOutlineSymbols(
      'markdown',
      '# Title\n\n## Section\n\n### Deep\n',
    );
    expect(symbols).toEqual([
      { name: 'Title', kind: 'heading', line: 1, depth: 0 },
      { name: 'Section', kind: 'heading', line: 3, depth: 1 },
      { name: 'Deep', kind: 'heading', line: 5, depth: 2 },
    ]);
  });

  it('JSON 提取键并逐层缩进', () => {
    const symbols = extractOutlineSymbols(
      'json',
      '{\n  "name": "demo",\n  "nested": {\n    "value": 1\n  }\n}',
    );
    expect(symbols.map((item) => `${item.name}:${item.depth}`)).toEqual([
      'name:0',
      'nested:0',
      'value:1',
    ]);
  });

  it('空文本返回空数组', () => {
    expect(extractOutlineSymbols('typescript', '')).toEqual([]);
  });
});

describe('symbolsAtLine', () => {
  it('返回包含光标行的符号链', () => {
    const symbols = extractOutlineSymbols(
      'typescript',
      `export class Foo {\n  bar() {\n    return 1;\n  }\n}\nfunction next() {}`,
    );
    const inside = symbolsAtLine(symbols, 3);
    expect(inside.map((item) => item.name)).toEqual(['Foo', 'bar']);
    expect(symbolsAtLine(symbols, 6).map((item) => item.name)).toEqual([
      'next',
    ]);
  });
});
