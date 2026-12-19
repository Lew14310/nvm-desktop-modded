import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

type Suggestion = {
  label: string | { label: string };
  insertText: string;
  detail: string;
};

type CompletionProvider = {
  provideCompletionItems: (
    model: unknown,
    position: { lineNumber: number; column: number },
  ) => { suggestions: Suggestion[] };
};

const state = vi.hoisted(() => ({
  providers: new Map<string, CompletionProvider[]>(),
}));

vi.mock('monaco-editor', () => {
  class Range {
    constructor(
      public startLineNumber: number,
      public startColumn: number,
      public endLineNumber: number,
      public endColumn: number,
    ) {}
  }
  return {
    Range,
    languages: {
      CompletionItemKind: { Snippet: 1, Property: 2, Function: 3 },
      CompletionItemInsertTextRule: { InsertAsSnippet: 4 },
      registerCompletionItemProvider(
        language: string,
        provider: CompletionProvider,
      ) {
        const list = state.providers.get(language) ?? [];
        list.push(provider);
        state.providers.set(language, list);
        return {
          dispose() {
            const current = state.providers.get(language) ?? [];
            const index = current.indexOf(provider);
            if (index >= 0) current.splice(index, 1);
          },
        };
      },
    },
  };
});

import {
  installIdeAntDesignVue,
  uninstallIdeAntDesignVue,
} from './ide-ant-design-vue';
import {
  installIdeElementPlus,
  uninstallIdeElementPlus,
} from './ide-element-plus';
import { installIdeReact, uninstallIdeReact } from './ide-react';
import { installIdeVant, uninstallIdeVant } from './ide-vant';

function createModel(templateWithCursor: string, languageId: string) {
  const cursor = templateWithCursor.indexOf('|');
  const text =
    templateWithCursor.slice(0, cursor) + templateWithCursor.slice(cursor + 1);
  const lines = text.split('\n');
  const beforeLines = lines.slice(0, lines.length);
  const lineNumber = templateWithCursor.slice(0, cursor).split('\n').length;
  const column =
    (templateWithCursor.slice(0, cursor).split('\n').at(-1) ?? '').length + 1;
  return {
    model: {
      getValue: () => text,
      getLanguageId: () => languageId,
      getOffsetAt: (pos: { lineNumber: number; column: number }) =>
        lines
          .slice(0, pos.lineNumber - 1)
          .reduce((sum, line) => sum + line.length + 1, 0) +
        pos.column -
        1,
      getLineContent: (line: number) => lines[line - 1] ?? '',
      getWordUntilPosition: (pos: { lineNumber: number; column: number }) => {
        const prefix = (beforeLines[pos.lineNumber - 1] ?? '').slice(
          0,
          pos.column - 1,
        );
        const word = /[\w-]+$/.exec(prefix)?.[0] ?? '';
        return {
          word,
          startColumn: pos.column - word.length,
          endColumn: pos.column,
        };
      },
    },
    position: { lineNumber, column },
  };
}

function suggestionsFor(templateWithCursor: string, languageId: string) {
  const { model, position } = createModel(templateWithCursor, languageId);
  const out: Suggestion[] = [];
  for (const provider of state.providers.get(languageId) ?? []) {
    const result = provider.provideCompletionItems(model, position);
    out.push(...(result.suggestions ?? []));
  }
  return out;
}

function labels(items: Suggestion[]) {
  return items.map((item) =>
    typeof item.label === 'string' ? item.label : item.label.label,
  );
}

function byLabel(items: Suggestion[], label: string) {
  return items.find(
    (item) =>
      (typeof item.label === 'string' ? item.label : item.label.label) ===
      label,
  );
}

describe('UI 组件库与 React 补全', () => {
  beforeAll(() => {
    installIdeElementPlus();
    installIdeAntDesignVue();
    installIdeVant();
    installIdeReact();
  });

  afterAll(() => {
    uninstallIdeElementPlus();
    uninstallIdeAntDesignVue();
    uninstallIdeVant();
    uninstallIdeReact();
  });

  it('Element Plus：标签、属性与脚本 API', () => {
    const tags = suggestionsFor('<el-bu|', 'vue');
    expect(labels(tags)).toContain('el-button');
    expect(byLabel(tags, 'el-button')?.insertText).toBe(
      'el-button>${0}</el-button>',
    );

    const attrs = suggestionsFor('<el-button |', 'vue');
    expect(labels(attrs)).toEqual(
      expect.arrayContaining(['type', '@click', 'loading']),
    );
    expect(byLabel(attrs, 'type')?.insertText).toBe('type="${1:primary}"');

    const insideQuote = suggestionsFor('<el-button type="|', 'vue');
    expect(insideQuote).toEqual([]);

    // 已闭合的属性值后写下一个属性仍应给候选（不能把闭引号当开引号）
    const afterClosedAttr = suggestionsFor(
      '<el-button type="primary" @|',
      'vue',
    );
    expect(labels(afterClosedAttr)).toContain('@click');

    const script = suggestionsFor(
      '<script setup lang="ts">\nconst msg = ElMes|\n</script>',
      'vue',
    );
    expect(labels(script)).toContain('ElMessage');
  });

  it('Ant Design Vue：标签、属性与脚本 API', () => {
    const tags = suggestionsFor('<a-tab|', 'vue');
    expect(labels(tags)).toEqual(
      expect.arrayContaining(['a-table', 'a-tabs', 'a-tab-pane']),
    );
    const attrs = suggestionsFor('<a-table |', 'vue');
    expect(labels(attrs)).toEqual(
      expect.arrayContaining([':columns', ':data-source', 'row-key']),
    );
    const modalAttrs = suggestionsFor('<a-modal |', 'vue');
    expect(byLabel(modalAttrs, 'v-model:open')?.insertText).toBe(
      'v-model:open="${1:open}"',
    );
    const script = suggestionsFor(
      '<script setup lang="ts">\nmess|\n</script>',
      'vue',
    );
    expect(labels(script)).toContain('message');
  });

  it('Vant：标签、属性与脚本 API', () => {
    const tags = suggestionsFor('<van-fie|', 'vue');
    expect(labels(tags)).toContain('van-field');
    const attrs = suggestionsFor('<van-field |', 'vue');
    expect(labels(attrs)).toEqual(
      expect.arrayContaining(['v-model', 'label', 'placeholder']),
    );
    const script = suggestionsFor('<script setup>\nshowToa|\n</script>', 'vue');
    expect(labels(script)).toContain('showToast');
  });

  it('React：Hooks、JSX 标签与属性事件', () => {
    const hooks = suggestionsFor(
      'const [count, setCount] = useSt|',
      'typescriptreact',
    );
    expect(labels(hooks)).toContain('useState');
    expect(byLabel(hooks, 'useState')?.insertText).toContain('useState(');

    const tags = suggestionsFor('return <di|', 'typescriptreact');
    expect(labels(tags)).toContain('div');

    const attrs = suggestionsFor('return <div class|', 'typescriptreact');
    expect(labels(attrs)).toContain('className');

    const events = suggestionsFor('return <button onCl|', 'typescriptreact');
    expect(byLabel(events, 'onClick')?.insertText).toContain('onClick={() =>');

    const afterClosedProp = suggestionsFor(
      'return <div className="Manager" onCl|',
      'typescriptreact',
    );
    expect(labels(afterClosedProp)).toContain('onClick');
  });

  it('插件注销后不再提供候选', () => {
    uninstallIdeReact();
    const after = suggestionsFor(
      'const [count, setCount] = useSt|',
      'typescriptreact',
    );
    expect(labels(after)).not.toContain('useState');
    uninstallIdeElementPlus();
    const vueTags = suggestionsFor('<el-bu|', 'vue');
    expect(labels(vueTags)).not.toContain('el-button');
    // 恢复供其它用例释放资源
    installIdeReact();
    installIdeElementPlus();
  });
});
