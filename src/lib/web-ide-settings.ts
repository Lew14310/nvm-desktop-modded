/**
 * 网页版 IDE 的编辑器设置：默认值、范围校验、localStorage 读写，以及映射成 Monaco 选项。
 * 纯逻辑单独成模块，界面只负责渲染控件并调用 update。
 */
import type * as MonacoNs from 'monaco-editor';

export type EditorPrefs = {
  /** 字号（px） */
  fontSize: number;
  /** 行高（px） */
  lineHeight: number;
  /** 缩进宽度（空格数） */
  tabSize: number;
  /** 字体连字（Maple Mono） */
  ligatures: boolean;
  /** 自动换行 */
  wordWrap: boolean;
  /** 代码小地图 */
  minimap: boolean;
  /** 粘性滚动：当前作用域固定在顶部 */
  stickyScroll: boolean;
  /** 平滑滚动 / 光标缓动 */
  smoothScrolling: boolean;
  /** 括号对着色 */
  bracketColor: boolean;
  /** 高亮当前行 */
  lineHighlight: boolean;
  /** 自动补全（触发字符 / 回车 / Tab 接受） */
  autoSuggest: boolean;
  /** 自动保存（停止输入后写入磁盘） */
  autoSave: boolean;
  /** 保存时自动用 Prettier 格式化 */
  formatOnSave: boolean;
  /** 编辑器配色：跟随界面 / 始终深色 / 始终浅色 */
  themeMode: EditorThemeMode;
  /** 标签栏自动换行 */
  tabWrap: boolean;
  /** 面包屑导航（Monaco breadcrumbs） */
  breadcrumbs: boolean;
  /** 界面流光 / 扫光动画（默认关闭，关闭时只保留静态渐变） */
  flowAnimation: boolean;
};

export type EditorThemeMode = 'system' | 'dark' | 'light';
export const EDITOR_THEME_MODES: readonly EditorThemeMode[] = [
  'system',
  'dark',
  'light',
];

export const EDITOR_PREFS_KEY = 'nvmd.ide.editor-prefs.v2';

export const DEFAULT_EDITOR_PREFS: Readonly<EditorPrefs> = {
  fontSize: 13,
  lineHeight: 20,
  tabSize: 2,
  ligatures: true,
  wordWrap: false,
  minimap: true,
  stickyScroll: true,
  smoothScrolling: true,
  bracketColor: true,
  lineHighlight: true,
  autoSuggest: true,
  autoSave: false,
  formatOnSave: false,
  themeMode: 'system',
  tabWrap: false,
  breadcrumbs: true,
  flowAnimation: false,
};

export const EDITOR_FONT_SIZE_RANGE = { min: 11, max: 24 } as const;
export const EDITOR_LINE_HEIGHT_RANGE = { min: 16, max: 40 } as const;
export const EDITOR_TAB_SIZES = [2, 4, 8] as const;

function clampInt(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function boolOr(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/** 把任意来源（localStorage JSON / 旧版本数据）规整成合法的设置对象 */
export function normalizeEditorPrefs(raw: unknown): EditorPrefs {
  const source =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const tabSize = source.tabSize;
  return {
    fontSize: clampInt(
      source.fontSize,
      EDITOR_FONT_SIZE_RANGE.min,
      EDITOR_FONT_SIZE_RANGE.max,
      DEFAULT_EDITOR_PREFS.fontSize,
    ),
    lineHeight: clampInt(
      source.lineHeight,
      EDITOR_LINE_HEIGHT_RANGE.min,
      EDITOR_LINE_HEIGHT_RANGE.max,
      DEFAULT_EDITOR_PREFS.lineHeight,
    ),
    tabSize:
      typeof tabSize === 'number' && Number.isFinite(tabSize)
        ? (EDITOR_TAB_SIZES as readonly number[]).includes(Math.round(tabSize))
          ? Math.round(tabSize)
          : DEFAULT_EDITOR_PREFS.tabSize
        : DEFAULT_EDITOR_PREFS.tabSize,
    ligatures: boolOr(source.ligatures, DEFAULT_EDITOR_PREFS.ligatures),
    wordWrap: boolOr(source.wordWrap, DEFAULT_EDITOR_PREFS.wordWrap),
    minimap: boolOr(source.minimap, DEFAULT_EDITOR_PREFS.minimap),
    stickyScroll: boolOr(
      source.stickyScroll,
      DEFAULT_EDITOR_PREFS.stickyScroll,
    ),
    smoothScrolling: boolOr(
      source.smoothScrolling,
      DEFAULT_EDITOR_PREFS.smoothScrolling,
    ),
    bracketColor: boolOr(
      source.bracketColor,
      DEFAULT_EDITOR_PREFS.bracketColor,
    ),
    lineHighlight: boolOr(
      source.lineHighlight,
      DEFAULT_EDITOR_PREFS.lineHighlight,
    ),
    autoSuggest: boolOr(source.autoSuggest, DEFAULT_EDITOR_PREFS.autoSuggest),
    autoSave: boolOr(source.autoSave, DEFAULT_EDITOR_PREFS.autoSave),
    formatOnSave: boolOr(
      source.formatOnSave,
      DEFAULT_EDITOR_PREFS.formatOnSave,
    ),
    themeMode:
      typeof source.themeMode === 'string' &&
      (EDITOR_THEME_MODES as readonly string[]).includes(source.themeMode)
        ? (source.themeMode as EditorThemeMode)
        : DEFAULT_EDITOR_PREFS.themeMode,
    tabWrap: boolOr(source.tabWrap, DEFAULT_EDITOR_PREFS.tabWrap),
    breadcrumbs: boolOr(source.breadcrumbs, DEFAULT_EDITOR_PREFS.breadcrumbs),
    flowAnimation: boolOr(
      source.flowAnimation,
      DEFAULT_EDITOR_PREFS.flowAnimation,
    ),
  };
}

export function readEditorPrefs(): EditorPrefs {
  try {
    const raw = window.localStorage.getItem(EDITOR_PREFS_KEY);
    if (raw) return normalizeEditorPrefs(JSON.parse(raw) as unknown);
  } catch {
    // 隐私模式 / 坏数据时退回默认值
  }
  return { ...DEFAULT_EDITOR_PREFS };
}

export function writeEditorPrefs(prefs: EditorPrefs): void {
  try {
    window.localStorage.setItem(EDITOR_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // 隐私模式等场景写不进去，忽略
  }
}

export function isDefaultEditorPrefs(prefs: EditorPrefs): boolean {
  return (Object.keys(DEFAULT_EDITOR_PREFS) as (keyof EditorPrefs)[]).every(
    (key) => prefs[key] === DEFAULT_EDITOR_PREFS[key],
  );
}

/** 设置项 -> Monaco 编辑器选项（主编辑器与拆分编辑器共用） */
export function editorOptionsForPrefs(
  prefs: EditorPrefs,
): MonacoNs.editor.IEditorOptions & MonacoNs.editor.IGlobalEditorOptions {
  return {
    fontSize: prefs.fontSize,
    lineHeight: prefs.lineHeight,
    tabSize: prefs.tabSize,
    fontLigatures: prefs.ligatures,
    wordWrap: prefs.wordWrap ? 'on' : 'off',
    minimap: { enabled: prefs.minimap },
    stickyScroll: { enabled: prefs.stickyScroll },
    smoothScrolling: prefs.smoothScrolling,
    cursorSmoothCaretAnimation: prefs.smoothScrolling ? 'on' : 'off',
    bracketPairColorization: { enabled: prefs.bracketColor },
    renderLineHighlight: prefs.lineHighlight ? 'all' : 'none',
    quickSuggestions: prefs.autoSuggest
      ? { other: true, comments: false, strings: true }
      : false,
    suggestOnTriggerCharacters: prefs.autoSuggest,
    acceptSuggestionOnEnter: prefs.autoSuggest ? 'on' : 'off',
    tabCompletion: prefs.autoSuggest ? 'on' : 'off',
  };
}

/** 结合界面明暗得出实际编辑器深浅色（themeMode=system 时跟随界面） */
export function prefDark(prefs: EditorPrefs, appDark: boolean): boolean {
  if (prefs.themeMode === 'dark') return true;
  if (prefs.themeMode === 'light') return false;
  return appDark;
}
