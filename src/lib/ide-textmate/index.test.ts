import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as MonacoNs from 'monaco-editor';

const mocks = vi.hoisted(() => ({
  wireTmGrammars: vi.fn(async () => undefined),
  loadWASM: vi.fn(async () => undefined),
}));

vi.mock('monaco-editor-textmate', () => ({
  wireTmGrammars: mocks.wireTmGrammars,
}));

vi.mock('monaco-textmate', () => ({
  Registry: class Registry {
    constructor(_options: unknown) {}
  },
}));

vi.mock('./onig', () => ({
  loadWASM: mocks.loadWASM,
  onigWasmUrl: 'onig.wasm',
}));

type FakeModel = { getLanguageId: () => string };

function createFakeMonaco() {
  let onCreate: ((model: FakeModel) => void) | null = null;
  let onChangeLanguage: ((event: { model: FakeModel }) => void) | null = null;
  const monaco = {
    editor: {
      onDidCreateModel(listener: (model: FakeModel) => void) {
        onCreate = listener;
        return { dispose() {} };
      },
      onDidChangeModelLanguage(
        listener: (event: { model: FakeModel }) => void,
      ) {
        onChangeLanguage = listener;
        return { dispose() {} };
      },
      getModels: () => [] as FakeModel[],
    },
  };
  return {
    monaco: monaco as unknown as typeof MonacoNs,
    open(language: string) {
      onCreate?.({ getLanguageId: () => language });
    },
    changeLanguage(language: string) {
      onChangeLanguage?.({ model: { getLanguageId: () => language } });
    },
  };
}

describe('TextMate 按需加载', () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.wireTmGrammars.mockClear();
    mocks.loadWASM.mockClear();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        arrayBuffer: async () => new ArrayBuffer(8),
      })),
    );
  });

  it('安装时不加载 grammar，只为实际打开过的语言接入分词器', async () => {
    const { installIdeTextMate } = await import('./index');
    const fake = createFakeMonaco();

    installIdeTextMate(fake.monaco);
    expect(mocks.wireTmGrammars).not.toHaveBeenCalled();
    expect(globalThis.fetch).not.toHaveBeenCalled();

    fake.open('typescript');
    await vi.waitFor(() =>
      expect(mocks.wireTmGrammars).toHaveBeenCalledTimes(1),
    );
    expect(mocks.wireTmGrammars).toHaveBeenLastCalledWith(
      fake.monaco,
      expect.anything(),
      new Map([['typescript', 'source.tsx']]),
    );
    expect(mocks.loadWASM).toHaveBeenCalledTimes(1);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);

    // 再次打开同语言文件不重复加载
    fake.open('typescript');
    await Promise.resolve();
    expect(mocks.wireTmGrammars).toHaveBeenCalledTimes(1);

    // plaintext 不走 TextMate
    fake.open('plaintext');
    await Promise.resolve();
    expect(mocks.wireTmGrammars).toHaveBeenCalledTimes(1);

    // 打开新语言才加载对应 grammar
    fake.changeLanguage('markdown');
    await vi.waitFor(() =>
      expect(mocks.wireTmGrammars).toHaveBeenCalledTimes(2),
    );
    expect(mocks.wireTmGrammars).toHaveBeenLastCalledWith(
      fake.monaco,
      expect.anything(),
      new Map([['markdown', 'text.html.markdown']]),
    );
    // WASM 只加载一次
    expect(mocks.loadWASM).toHaveBeenCalledTimes(1);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('同语言并发打开只加载一次', async () => {
    const { installIdeTextMate } = await import('./index');
    const fake = createFakeMonaco();

    installIdeTextMate(fake.monaco);
    fake.open('css');
    fake.open('css');
    await vi.waitFor(() =>
      expect(mocks.wireTmGrammars).toHaveBeenCalledTimes(1),
    );
    expect(mocks.wireTmGrammars).toHaveBeenLastCalledWith(
      fake.monaco,
      expect.anything(),
      new Map([['css', 'source.css']]),
    );
  });
});
