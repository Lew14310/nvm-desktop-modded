import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  DEFAULT_EDITOR_PREFS,
  EDITOR_FONT_SIZE_RANGE,
  EDITOR_LINE_HEIGHT_RANGE,
  EDITOR_PREFS_KEY,
  prefDark,
  editorOptionsForPrefs,
  isDefaultEditorPrefs,
  normalizeEditorPrefs,
  readEditorPrefs,
  writeEditorPrefs,
} from './web-ide-settings';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('normalizeEditorPrefs', () => {
  it('非对象输入回退默认值', () => {
    expect(normalizeEditorPrefs(null)).toEqual(DEFAULT_EDITOR_PREFS);
    expect(normalizeEditorPrefs('broken')).toEqual(DEFAULT_EDITOR_PREFS);
    expect(normalizeEditorPrefs(42)).toEqual(DEFAULT_EDITOR_PREFS);
  });

  it('字号与行高按范围钳制并取整', () => {
    expect(normalizeEditorPrefs({ fontSize: 99 }).fontSize).toBe(
      EDITOR_FONT_SIZE_RANGE.max,
    );
    expect(normalizeEditorPrefs({ fontSize: 1 }).fontSize).toBe(
      EDITOR_FONT_SIZE_RANGE.min,
    );
    expect(normalizeEditorPrefs({ fontSize: 15.6 }).fontSize).toBe(16);
    expect(normalizeEditorPrefs({ fontSize: 'big' }).fontSize).toBe(
      DEFAULT_EDITOR_PREFS.fontSize,
    );
    expect(normalizeEditorPrefs({ lineHeight: 999 }).lineHeight).toBe(
      EDITOR_LINE_HEIGHT_RANGE.max,
    );
    expect(normalizeEditorPrefs({ lineHeight: -3 }).lineHeight).toBe(
      EDITOR_LINE_HEIGHT_RANGE.min,
    );
    expect(normalizeEditorPrefs({ lineHeight: Number.NaN }).lineHeight).toBe(
      DEFAULT_EDITOR_PREFS.lineHeight,
    );
  });

  it('缩进宽度只接受 2/4/8', () => {
    expect(normalizeEditorPrefs({ tabSize: 4 }).tabSize).toBe(4);
    expect(normalizeEditorPrefs({ tabSize: 8 }).tabSize).toBe(8);
    expect(normalizeEditorPrefs({ tabSize: 3 }).tabSize).toBe(
      DEFAULT_EDITOR_PREFS.tabSize,
    );
    expect(normalizeEditorPrefs({ tabSize: '4' }).tabSize).toBe(
      DEFAULT_EDITOR_PREFS.tabSize,
    );
  });

  it('布尔项只认布尔值，其余回退默认', () => {
    const parsed = normalizeEditorPrefs({
      ligatures: false,
      wordWrap: true,
      minimap: 'yes',
      stickyScroll: 0,
      smoothScrolling: null,
      bracketColor: true,
      lineHighlight: undefined,
      autoSuggest: false,
    });
    expect(parsed).toEqual({
      ...DEFAULT_EDITOR_PREFS,
      ligatures: false,
      wordWrap: true,
      autoSuggest: false,
    });
  });
});

describe('editorOptionsForPrefs', () => {
  it('默认设置映射成 Monaco 选项', () => {
    expect(editorOptionsForPrefs({ ...DEFAULT_EDITOR_PREFS })).toEqual({
      fontSize: 13,
      lineHeight: 20,
      tabSize: 2,
      fontLigatures: true,
      wordWrap: 'off',
      minimap: { enabled: true },
      stickyScroll: { enabled: true },
      smoothScrolling: true,
      cursorSmoothCaretAnimation: 'on',
      bracketPairColorization: { enabled: true },
      renderLineHighlight: 'all',
      quickSuggestions: { other: true, comments: false, strings: true },
      suggestOnTriggerCharacters: true,
      acceptSuggestionOnEnter: 'on',
      tabCompletion: 'on',
    });
  });

  it('关闭项映射成对应的关闭值', () => {
    const off = normalizeEditorPrefs({
      ligatures: false,
      wordWrap: true,
      minimap: false,
      stickyScroll: false,
      smoothScrolling: false,
      bracketColor: false,
      lineHighlight: false,
      autoSuggest: false,
    });
    const options = editorOptionsForPrefs(off);
    expect(options.wordWrap).toBe('on');
    expect(options.minimap).toEqual({ enabled: false });
    expect(options.stickyScroll).toEqual({ enabled: false });
    expect(options.fontLigatures).toBe(false);
    expect(options.smoothScrolling).toBe(false);
    expect(options.cursorSmoothCaretAnimation).toBe('off');
    expect(options.bracketPairColorization).toEqual({ enabled: false });
    expect(options.renderLineHighlight).toBe('none');
    expect(options.quickSuggestions).toBe(false);
    expect(options.suggestOnTriggerCharacters).toBe(false);
    expect(options.acceptSuggestionOnEnter).toBe('off');
    expect(options.tabCompletion).toBe('off');
  });
});

describe('新增偏好项', () => {
  it('主题模式只接受 system/dark/light', () => {
    expect(normalizeEditorPrefs({ themeMode: 'light' }).themeMode).toBe(
      'light',
    );
    expect(normalizeEditorPrefs({ themeMode: 'dark' }).themeMode).toBe('dark');
    expect(normalizeEditorPrefs({ themeMode: 'neon' }).themeMode).toBe(
      'system',
    );
    expect(normalizeEditorPrefs({ themeMode: 1 }).themeMode).toBe('system');
  });

  it('自动保存 / 保存时格式化 / 标签换行 / 面包屑默认值', () => {
    const prefs = normalizeEditorPrefs({});
    expect(prefs.autoSave).toBe(false);
    expect(prefs.formatOnSave).toBe(false);
    expect(prefs.tabWrap).toBe(false);
    expect(prefs.breadcrumbs).toBe(true);
    // 流光动画默认关闭，需在设置里手动开启
    expect(prefs.flowAnimation).toBe(false);
    expect(normalizeEditorPrefs({ flowAnimation: true }).flowAnimation).toBe(
      true,
    );
    const custom = normalizeEditorPrefs({
      autoSave: true,
      formatOnSave: true,
      tabWrap: true,
      breadcrumbs: false,
      flowAnimation: true,
    });
    expect(custom.autoSave).toBe(true);
    expect(custom.formatOnSave).toBe(true);
    expect(custom.tabWrap).toBe(true);
    expect(custom.breadcrumbs).toBe(false);
    expect(custom.flowAnimation).toBe(true);
  });

  it('prefDark 遵循主题模式并回落到界面明暗', () => {
    expect(prefDark({ ...DEFAULT_EDITOR_PREFS }, true)).toBe(true);
    expect(prefDark({ ...DEFAULT_EDITOR_PREFS }, false)).toBe(false);
    expect(
      prefDark({ ...DEFAULT_EDITOR_PREFS, themeMode: 'dark' }, false),
    ).toBe(true);
    expect(
      prefDark({ ...DEFAULT_EDITOR_PREFS, themeMode: 'light' }, true),
    ).toBe(false);
  });
});

describe('isDefaultEditorPrefs', () => {
  it('默认值相等时为 true，任一改动即 false', () => {
    expect(isDefaultEditorPrefs({ ...DEFAULT_EDITOR_PREFS })).toBe(true);
    expect(
      isDefaultEditorPrefs({ ...DEFAULT_EDITOR_PREFS, fontSize: 15 }),
    ).toBe(false);
    expect(
      isDefaultEditorPrefs({ ...DEFAULT_EDITOR_PREFS, minimap: false }),
    ).toBe(false);
  });
});

describe('readEditorPrefs / writeEditorPrefs', () => {
  function stubStorage(initial: Record<string, string> = {}) {
    const store = new Map(Object.entries(initial));
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };
    vi.stubGlobal('window', { localStorage: storage });
    return store;
  }

  it('读写往返并落在约定的 key 上', () => {
    const store = stubStorage();
    const prefs = { ...DEFAULT_EDITOR_PREFS, fontSize: 18, wordWrap: true };
    writeEditorPrefs(prefs);
    expect(JSON.parse(store.get(EDITOR_PREFS_KEY) ?? '')).toEqual(prefs);
    expect(readEditorPrefs()).toEqual(prefs);
  });

  it('缺失或损坏的数据回退默认值', () => {
    stubStorage();
    expect(readEditorPrefs()).toEqual(DEFAULT_EDITOR_PREFS);
    stubStorage({ [EDITOR_PREFS_KEY]: '{oops' });
    expect(readEditorPrefs()).toEqual(DEFAULT_EDITOR_PREFS);
  });

  it('localStorage 抛错时不崩', () => {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => {
          throw new Error('denied');
        },
        setItem: () => {
          throw new Error('denied');
        },
      },
    });
    expect(() => writeEditorPrefs({ ...DEFAULT_EDITOR_PREFS })).not.toThrow();
    expect(readEditorPrefs()).toEqual(DEFAULT_EDITOR_PREFS);
  });
});
