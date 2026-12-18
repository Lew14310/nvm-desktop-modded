// @ts-expect-error 应用 tsconfig 未包含 Node 类型，单测在 Node 环境读取样式源码
import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  webIdeGitBlame: vi.fn(),
  markers: [] as {
    severity: number;
    message: string;
    startLineNumber: number;
  }[],
  t: (key: string) => (key === 'WebIde-Blame-Uncommitted' ? '未提交' : key),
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
    MarkerSeverity: { Error: 8, Warning: 4, Info: 2, Hint: 1 },
    editor: {
      InjectedTextCursorStops: { Both: 0, Right: 1, Left: 2, None: 3 },
      getModelMarkers: () => h.markers,
      onDidChangeMarkers: () => ({ dispose: () => {} }),
    },
  };
});
vi.mock('@/services/cmds', () => ({ webIdeGitBlame: h.webIdeGitBlame }));
vi.mock('@/services/i18n', () => ({ default: { t: h.t } }));
vi.mock('./ide-workspace-context', () => ({
  ideModelPath: () => '/demo/demo.js',
}));

import { errorLensFeature } from './ide-error-lens';
import { gitBlameFeature } from './ide-git-blame';

type DeltaDecoration = {
  range: unknown;
  options: {
    showIfCollapsed?: boolean;
    isWholeLine?: boolean;
    after?: {
      content: string;
      inlineClassName?: string;
      cursorStops?: number;
    };
  };
};

type AttachEditor = Parameters<typeof gitBlameFeature.attach>[0];

function createFakeEditor() {
  let current: DeltaDecoration[] = [];
  let position = { lineNumber: 1, column: 1 };
  const listeners: Record<string, () => void> = {};
  const collection = {
    set: vi.fn((list: DeltaDecoration[]) => {
      current = list;
    }),
    clear: vi.fn(() => {
      current = [];
    }),
    // 模拟 setValue / 模型清空后装饰被移除的情况由测试直接置空
    getRanges: vi.fn(() =>
      current.length ? current.map((item) => item.range) : [],
    ),
  };
  const model = {
    uri: { toString: () => 'file:///demo/demo.js' },
    getLineCount: () => 2,
    getLineMaxColumn: () => 12,
  };
  const editor = {
    createDecorationsCollection: vi.fn(() => collection),
    getModel: () => model,
    getPosition: () => position,
    onDidChangeCursorPosition: (fn: () => void) => {
      listeners.cursor = fn;
      return { dispose: vi.fn() };
    },
    onDidChangeModel: (fn: () => void) => {
      listeners.model = fn;
      return { dispose: vi.fn() };
    },
    onDidChangeModelContent: (fn: () => void) => {
      listeners.content = fn;
      return { dispose: vi.fn() };
    },
    onDidChangeConfiguration: (fn: () => void) => {
      listeners.config = fn;
      return { dispose: vi.fn() };
    },
  };
  return {
    editor: editor as unknown as AttachEditor,
    collection,
    listeners,
    current: () => current,
    setPosition: (lineNumber: number, column: number) => {
      position = { lineNumber, column };
    },
    dropDecorations: () => {
      current = [];
    },
  };
}

const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

// 注意：同步执行回调会让 schedule() 里的 raf 赋值覆盖成非零值，后续调度全被吞掉；
// 这里把回调排到微任务里，保持「回调执行前 requestAnimationFrame 已返回 id」的时序
function stubAnimationFrame() {
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    id += 1;
    queueMicrotask(() => cb(0));
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
}

const blameLine = {
  line: 1,
  hash: 'abcdef1234567890',
  shortHash: 'abcdef1',
  author: 'demo',
  authorTime: 1_700_000_000,
  summary: 'init demo',
  uncommitted: false,
};

describe('editor inline decorations', () => {
  it('blame 注入文本不允许光标停靠，且同一行光标移动不重建装饰', async () => {
    stubAnimationFrame();
    h.webIdeGitBlame.mockResolvedValue([blameLine]);
    const fake = createFakeEditor();
    const dispose = gitBlameFeature.attach(fake.editor, {
      getRoot: () => '/demo',
    });
    await flush();

    const list = fake.current();
    expect(list).toHaveLength(1);
    expect(list[0].options.showIfCollapsed).toBe(true);
    const after = list[0].options.after!;
    expect(after.inlineClassName).toBe('nvmd-git-blame-annotation');
    expect(after.cursorStops).toBe(3);
    expect(after.content).toContain('demo');
    expect(after.content).toContain('init demo');

    const setCalls = fake.collection.set.mock.calls.length;
    fake.setPosition(1, 4);
    fake.listeners.cursor();
    await flush();
    expect(fake.collection.set.mock.calls.length).toBe(setCalls);

    // 模型被 setValue 整体替换后装饰丢失，相同内容也要重建
    fake.dropDecorations();
    fake.listeners.cursor();
    await flush();
    expect(fake.current()).toHaveLength(1);

    // 移到无 blame 的行清空
    fake.setPosition(2, 1);
    fake.listeners.cursor();
    await flush();
    expect(fake.current()).toHaveLength(0);
    dispose();
    vi.unstubAllGlobals();
  });

  it('停止输入后静默刷新 blame：不先清空、内容没变不重建', async () => {
    vi.useFakeTimers();
    stubAnimationFrame();
    try {
      h.webIdeGitBlame.mockReset().mockResolvedValue([blameLine]);
      const fake = createFakeEditor();
      const dispose = gitBlameFeature.attach(fake.editor, {
        getRoot: () => '/demo',
      });
      await flush();
      expect(h.webIdeGitBlame).toHaveBeenCalledTimes(1);
      expect(fake.current()).toHaveLength(1);
      const setCalls = fake.collection.set.mock.calls.length;
      const clearCalls = fake.collection.set.mock.calls.filter(
        (call) => (call[0] as DeltaDecoration[]).length === 0,
      ).length;

      fake.listeners.content();
      vi.advanceTimersByTime(1200);
      await flush();
      expect(h.webIdeGitBlame).toHaveBeenCalledTimes(2);
      expect(fake.collection.set.mock.calls.length).toBe(setCalls);
      expect(
        fake.collection.set.mock.calls.filter(
          (call) => (call[0] as DeltaDecoration[]).length === 0,
        ).length,
      ).toBe(clearCalls);
      expect(fake.current()).toHaveLength(1);

      // 行归属变化后（如提交后刷新）才重建注入文本
      h.webIdeGitBlame.mockResolvedValue([
        { ...blameLine, shortHash: '9999999', summary: 'updated' },
      ]);
      fake.listeners.content();
      vi.advanceTimersByTime(1200);
      await flush();
      expect(fake.current()).toHaveLength(1);
      expect(fake.current()[0].options.after!.content).toContain('updated');
      dispose();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it('Error Lens 行尾诊断同样不允许光标停靠', () => {
    h.markers = [
      {
        severity: 4,
        message: 'Unexpected console statement.',
        startLineNumber: 1,
      },
    ];
    const fake = createFakeEditor();
    const dispose = errorLensFeature.attach(fake.editor, {
      getRoot: () => '/demo',
    });
    const list = fake.current();
    const message = list.find((item) => item.options.after);
    expect(message).toBeTruthy();
    expect(message!.options.after!.cursorStops).toBe(3);
    expect(message!.options.after!.content).toContain(
      'Unexpected console statement.',
    );
    expect(list.some((item) => item.options.isWholeLine)).toBe(true);
    dispose();
    h.markers = [];
  });

  it('行尾注入文本样式不得带内边距，避免光标被推离代码末尾', () => {
    const css = readFileSync(
      new URL('../styles/web-ide.css', import.meta.url),
      'utf8',
    );
    const blocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(
      ([, selector]) =>
        /\.nvmd-(?:git-blame-annotation|error-lens-msg)\b/.test(selector),
    );
    expect(blocks.length).toBeGreaterThanOrEqual(4);
    for (const [, selector, body] of blocks) {
      expect(body, selector).not.toMatch(/(?:^|[;\s])(padding|margin|border)/);
    }
  });
});
