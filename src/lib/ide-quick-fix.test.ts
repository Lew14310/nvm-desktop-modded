import { describe, expect, it } from 'vitest';

import { computeQuickFixActions } from './ide-quick-fix';
import { indexWorkspaceSymbols } from './ide-symbols';

describe('ide-quick-fix', () => {
  it('整句删除未使用 import', () => {
    const source = "import { a } from './a';\nconst b = 1;\n";
    const actions = computeQuickFixActions({
      source,
      language: 'typescript',
      path: '/p/src/main.ts',
      diagnostics: [
        {
          message: 'All imports in import declaration are unused.',
          startLineNumber: 1,
          startColumn: 1,
          endLineNumber: 1,
          endColumn: 23,
        },
      ],
    });
    expect(actions).toHaveLength(1);
    expect(actions[0]?.title).toContain('./a');
    const edit = actions[0]!.edits[0]!;
    expect(edit.startLineNumber).toBe(1);
    expect(edit.endLineNumber).toBe(2);
    expect(edit.text).toBe('');
  });

  it('只删除未使用的单个 specifier 并保留其他导入', () => {
    const source = "import { a, b as c } from './x';\nuse(a);\n";
    const actions = computeQuickFixActions({
      source,
      language: 'typescript',
      path: '/p/src/main.ts',
      diagnostics: [
        {
          message: "'c' is declared but its value is never read.",
          startLineNumber: 1,
          startColumn: 1,
          endLineNumber: 1,
          endColumn: 32,
        },
      ],
    });
    expect(actions).toHaveLength(1);
    expect(actions[0]?.edits[0]?.text).toBe("import { a } from './x';");
  });

  it('缺失 import 时从项目导出符号补一行 import', () => {
    const symbols = indexWorkspaceSymbols([
      {
        path: '/p/src/utils/format.ts',
        content: 'export function formatDate() {}\n',
      },
    ]);
    const source = "import { x } from './x';\nconst t = formatDate();\n";
    const actions = computeQuickFixActions({
      source,
      language: 'typescript',
      path: '/p/src/main.ts',
      symbols,
      diagnostics: [
        {
          message: "Cannot find name 'formatDate'.",
          startLineNumber: 2,
          startColumn: 11,
          endLineNumber: 2,
          endColumn: 21,
        },
      ],
    });
    expect(actions).toHaveLength(1);
    expect(actions[0]?.edits[0]?.text).toBe(
      "import { formatDate } from './utils/format';\n",
    );
  });

  it('拼写建议直接替换标识符', () => {
    const source = 'const foo = 1;\nconsole.log(fooo);\n';
    const actions = computeQuickFixActions({
      source,
      language: 'javascript',
      path: '/p/src/main.js',
      diagnostics: [
        {
          message: "Did you mean 'foo'?",
          startLineNumber: 2,
          startColumn: 13,
          endLineNumber: 2,
          endColumn: 17,
        },
      ],
    });
    expect(actions).toHaveLength(1);
    expect(actions[0]?.edits[0]?.text).toBe('foo');
  });
});
