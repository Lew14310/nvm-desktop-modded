import { describe, expect, it } from 'vitest';

import {
  countTodoKinds,
  groupTodoItems,
  parseTodoItems,
  parseTodoLine,
  todoItemsFromHits,
} from './ide-todo';

describe('parseTodoLine', () => {
  it('识别各种关键词并取说明文本', () => {
    expect(parseTodoLine('// TODO: 补充错误处理')).toEqual({
      kind: 'TODO',
      column: 4,
      text: '补充错误处理',
    });
    expect(parseTodoLine('const x = 1; // FIXME 这里的判断反了')).toEqual({
      kind: 'FIXME',
      column: 17,
      text: '这里的判断反了',
    });
    expect(parseTodoLine('/* HACK - 临时绕过 */')?.kind).toBe('HACK');
    expect(parseTodoLine('# NOTE：先这样')?.text).toBe('先这样');
    expect(parseTodoLine('XXX 待确认')?.kind).toBe('XXX');
  });

  it('区分大小写不敏感，归一成大写关键词', () => {
    expect(parseTodoLine('// todo: later')).toEqual({
      kind: 'TODO',
      column: 4,
      text: 'later',
    });
  });

  it('不把词内片段或普通单词当关键词', () => {
    expect(parseTodoLine('const todolist = []')).toBeNull();
    expect(parseTodoLine('noted something')).toBeNull();
    expect(parseTodoLine('function todo() {}')).toBeNull();
    expect(parseTodoLine('// TODO(): 空括号不算')).toBeNull();
    expect(parseTodoLine('')).toBeNull();
  });

  it('支持关键词后跟 (负责人) / [标签]', () => {
    expect(parseTodoLine('// TODO(alice): 补单测')).toEqual({
      kind: 'TODO',
      column: 4,
      text: '补单测',
    });
    expect(parseTodoLine('// FIXME[team] 修边界')).toEqual({
      kind: 'FIXME',
      column: 4,
      text: '修边界',
    });
    expect(parseTodoLine('// HACK(bob) 临时绕过')?.text).toBe('临时绕过');
  });

  it('去掉常见注释收尾并限制说明长度', () => {
    expect(parseTodoLine('// TODO: 待办 */')?.text).toBe('待办');
    expect(parseTodoLine('/* FIXME: 修一下 */')?.text).toBe('修一下');
    expect(parseTodoLine('<!-- TODO: 前端改文案 -->')?.text).toBe('前端改文案');
    expect(parseTodoLine(`// TODO: ${'x'.repeat(300)}`)?.text.length).toBe(160);
    // 说明文本末尾的 } 是正文，不应被当成注释收尾删掉
    expect(parseTodoLine('// TODO: 补全 if 分支 }')?.text).toBe(
      '补全 if 分支 }',
    );
    expect(parseTodoLine('// TODO:')).toEqual({
      kind: 'TODO',
      column: 4,
      text: '',
    });
  });
});

describe('parseTodoItems / todoItemsFromHits', () => {
  it('扫描整段文本并记录行号与文件名', () => {
    const content = [
      'const a = 1;',
      '// TODO: 第一处',
      '// 没有关键词',
      '/* FIXME: 第二处 */',
    ].join('\n');
    const items = parseTodoItems('/repo/src/a.ts', content);
    expect(items.map((item) => [item.line, item.kind, item.text])).toEqual([
      [2, 'TODO', '第一处'],
      [4, 'FIXME', '第二处'],
    ]);
    expect(items[0]?.name).toBe('a.ts');
  });

  it('从后端命中还原条目，忽略纯文件名命中', () => {
    const items = todoItemsFromHits([
      {
        path: '/repo/a.ts',
        name: 'a.ts',
        line: 3,
        preview: '// TODO: from backend',
      },
      { path: '/repo/todo.md', name: 'todo.md', line: null, preview: null },
    ]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      path: '/repo/a.ts',
      line: 3,
      column: 1,
      kind: 'TODO',
      text: 'from backend',
    });
  });
});

describe('groupTodoItems / countTodoKinds', () => {
  it('按文件分组并汇总关键词数量', () => {
    const items = parseTodoItems(
      '/repo/a.ts',
      '// TODO: a\n// FIXME: b',
    ).concat(parseTodoItems('/repo/b.ts', '// TODO: c'));
    const groups = groupTodoItems(items);
    expect(groups.map((group) => [group.path, group.items.length])).toEqual([
      ['/repo/a.ts', 2],
      ['/repo/b.ts', 1],
    ]);
    expect(countTodoKinds(items)).toEqual({
      TODO: 2,
      FIXME: 1,
      HACK: 0,
      NOTE: 0,
      XXX: 0,
    });
  });
});
