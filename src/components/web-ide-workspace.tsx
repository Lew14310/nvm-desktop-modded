/**
 * 网页版 IDE 主界面：左侧按需展开的文件树 + 右侧 Monaco 多标签编辑器。
 * 只在第一次打开浮层时通过 React.lazy 加载（连带 Monaco 一起），不拖慢主包。
 */
import { open as openExternal } from '@tauri-apps/plugin-shell';
import {
  AlignLeft,
  ArrowDownToLine,
  ArrowUpFromLine,
  Atom,
  BookOpen,
  Bookmark,
  Braces,
  Boxes,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  CircleAlert,
  ClipboardPaste,
  CloudDownload,
  Code2,
  Columns2,
  Command,
  Copy,
  CopyMinus,
  CopyPlus,
  Component,
  Download,
  FileDiff,
  FilePlus,
  Files,
  FolderOpen,
  FolderPlus,
  FolderSearch,
  Eye,
  GitBranch,
  GitCommitHorizontal,
  Globe,
  History,
  Info,
  Keyboard,
  Layers,
  ListTodo,
  ListTree,
  LoaderCircle,
  LocateFixed,
  MessageSquareText,
  PackageSearch,
  Paintbrush,
  PanelBottom,
  PanelRight,
  Pencil,
  Play,
  Plus,
  Puzzle,
  Radio,
  RefreshCw,
  Replace,
  RotateCcw,
  Rows2,
  Scissors,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Square,
  SquareTerminal,
  Tags,
  Trash2,
  TriangleAlert,
  Undo2,
  Upload,
  WifiOff,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type DragEvent as ReactDragEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { useTranslation } from 'react-i18next';
import ReactMarkdown, { type Components } from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import remarkGfm from 'remark-gfm';
import { toast } from 'sonner';

import { IdeImageView } from '@/components/ide-image-view';
import { IdeManualDialog } from '@/components/ide-manual-dialog';
import { IdePluginExampleDialog } from '@/components/ide-plugin-example-dialog';
import { IdeMarkdownCodeBlock } from '@/components/ide-markdown-code-block';
import { IdeMarkdownImage } from '@/components/ide-markdown-image';
import { IdeUptime } from '@/components/ide-uptime';
import { useTerminalDockLayout } from '@/components/terminal-dock';
import { attachIdeEditorFeatures } from '@/lib/ide-editor-features';
import { fileIconUrl, folderIconUrl } from '@/lib/file-icons';
import { formatIdeSource } from '@/lib/ide-format';
import { attachIdeImportLinks } from '@/lib/ide-import-links';
import { setIdePluginEnabled } from '@/lib/ide-intellisense';
import { connectIdeLsp, disconnectIdeLsp } from '@/lib/ide-lsp';
import {
  buildHunkPatch,
  parseUnifiedDiff,
  type IdeParsedDiff,
} from '@/lib/ide-diff-hunks';
import { layoutIdeGitGraph, type IdeGitGraphLayout } from '@/lib/ide-git-graph';
import {
  activeHeadingIndex,
  extractMarkdownHeadings,
  scrollRatio,
  type IdeMarkdownHeading,
} from '@/lib/ide-markdown-toc';
import {
  parseConflictBlocks,
  resolveAllConflicts,
  resolveConflictBlock,
  type IdeConflictBlock,
  type IdeConflictChoice,
} from '@/lib/ide-merge-conflict';
import {
  findIdentifierOccurrences,
  isIdentifierName,
  renameIdentifierInSource,
} from '@/lib/ide-rename';
import {
  indexWorkspaceSymbols,
  isScriptLikePath,
  searchWorkspaceSymbols,
  type IdeWorkspaceSymbol,
} from '@/lib/ide-symbols';
import {
  loadIdeProjectCompilerOptions,
  scheduleIdeModulePrime,
} from '@/lib/ide-module-resolution';
import {
  registerIdeModelPath,
  setIdeFileOpener,
  setIdeSymbolsProvider,
  setIdeWorkspaceRoot,
} from '@/lib/ide-workspace-context';
import { isImagePath } from '@/lib/ide-media';
import {
  DROPPED_IMAGE_LIMIT,
  DROPPED_TEXT_LIMIT,
  MAX_DROPPED_FILES,
  buildDroppedTempPath,
  dataTransferHasFiles,
  detectDroppedLanguage,
  looksBinaryText,
} from '@/lib/ide-drop-file';
import { isTauriRuntime } from '@/services/pty';
import {
  clearSelectionTranslation,
  requestSelectionTranslation,
} from '@/lib/selection-translate';
import {
  clearIdeBookmarks,
  getIdeBookmarks,
  removeIdeBookmark,
  subscribeIdeBookmarks,
  toggleIdeBookmark,
  type IdeBookmark,
} from '@/lib/ide-bookmarks';
import { refreshIdeCustomSnippets } from '@/lib/ide-custom-snippets';
import {
  IDE_CUSTOM_PLUGIN_FILE_LIMIT,
  buildCustomPluginTemplate,
  findCustomPrefixConflicts,
  mergeCustomPlugins,
  parseCustomPluginsText,
  readCustomPlugins,
  serializeCustomPlugin,
  writeCustomPlugins,
  type IdeCustomPlugin,
  type IdeCustomPluginError,
} from '@/lib/ide-custom-plugins';
import {
  countTodoKinds,
  groupTodoItems,
  todoItemsFromHits,
  type IdeTodoItem,
  type IdeTodoKind,
} from '@/lib/ide-todo';
import { reviewSource } from '@/lib/ide-review';
import {
  groupIdeProblems,
  countIdeProblems,
  mergeIdeProblems,
  sortIdeProblems,
  type IdeProblem,
} from '@/lib/ide-problems';
import {
  extractOutlineSymbols,
  symbolsAtLine,
  type OutlineSymbol,
} from '@/lib/ide-outline';
import {
  getIdePreviewUrls,
  subscribeIdePreviewUrls,
} from '@/lib/ide-preview-urls';
import {
  DEFAULT_IDE_PLUGIN_PREFS,
  IDE_PLUGIN_IDS,
  isDefaultPluginPrefs,
  readPluginPrefs,
  writePluginPrefs,
  type IdePluginId,
  type IdePluginPrefs,
} from '@/lib/ide-plugins';
import { loadProjectTypes } from '@/lib/ide-project-types';
import { loadProjectAutoImports } from '@/lib/ide-auto-imports';
import { refreshIdeVueDiagnostics } from '@/lib/ide-vue-script';
import { getWebIdeAppWindow } from '@/services/web-ide-window';
import {
  applyIdeShadowTheme,
  ideThemeName,
  setupMonaco,
} from '@/lib/monaco-setup';
import { cn } from '@/lib/utils';
import {
  baseName,
  joinPath,
  languageForPath,
  languageLabel,
  relativeTo,
} from '@/lib/web-ide';
import {
  BLANK_FILE_TEMPLATE,
  NEW_ENTRY_TEMPLATES,
  ancestorsUnderRoot,
  canMoveEntryToDir,
  duplicateName,
  flattenVisibleEntries,
  formatFileSize,
  isSameOrInside,
  parentDir,
  remapPathAfterRename,
  remapTreeAfterRename,
  removeTreeUnder,
  sortIdeEntries,
  validateEntryName,
  type EntryNameError,
  type NewEntryTemplate,
  type SortMode,
} from '@/lib/web-ide-files';
import {
  DEFAULT_EDITOR_PREFS,
  EDITOR_FONT_SIZE_RANGE,
  EDITOR_LINE_HEIGHT_RANGE,
  EDITOR_TAB_SIZES,
  editorOptionsForPrefs,
  isDefaultEditorPrefs,
  normalizeEditorPrefs,
  readEditorPrefs,
  writeEditorPrefs,
  type EditorPrefs,
} from '@/lib/web-ide-settings';
import { classifyExternalChange } from '@/lib/ide-external-change';
import { replaceAllMatches, replaceFirstInLine } from '@/lib/web-ide-search';
import {
  pushRecentFile,
  readRecentFiles,
  readSession,
  writeSession,
  type IdeSession,
} from '@/lib/web-ide-session';
import {
  projectScripts,
  webIdeCopy,
  webIdeCreate,
  webIdeDelete,
  webIdeGitBranchCreate,
  webIdeGitBranches,
  webIdeGitCheckConflicts,
  webIdeGitCommitFile,
  webIdeGitCommitFiles,
  webIdeGitCheckout,
  webIdeGitCommit,
  webIdeGitDiff,
  webIdeGitDiscard,
  webIdeGitGraph,
  webIdeGitApplyPatch,
  webIdeGitLog,
  webIdeGitPull,
  webIdeGitPush,
  webIdeGitStatus,
  webIdeKillPort,
  webIdeList,
  webIdeMkdir,
  webIdeOpenTerminal,
  webIdeRead,
  webIdeRename,
  webIdeRestore,
  webIdeReveal,
  webIdeReviewFiles,
  webIdeSearch,
  webIdeStat,
  webIdeTodos,
  webIdeWrite,
  type WebIdeEntry,
  type WebIdeGitCommit,
  type WebIdeGitCommitFile,
  type WebIdeGitConflictCheck,
  type WebIdeGitEntry,
  type WebIdeGitGraphCommit,
  type WebIdeGitStatus,
  type WebIdeSearchHit,
  type WebIdeStat,
} from '@/services/cmds';

import type * as MonacoNs from 'monaco-editor';

type CodeEditor = MonacoNs.editor.IStandaloneCodeEditor;
type TextModel = MonacoNs.editor.ITextModel;
type ViewState = MonacoNs.editor.ICodeEditorViewState;

/** 主编辑器 / 拆分编辑器共用的固定 Monaco 选项；字号 / 行高等可调项来自设置面板 */
const IDE_EDITOR_OPTIONS: MonacoNs.editor.IStandaloneEditorConstructionOptions =
  {
    automaticLayout: true,
    // CSS / LESS / SCSS / JS / TS / Vue 等行内颜色块与取色器
    colorDecorators: true,
    colorDecoratorsActivatedOn: 'clickAndHover',
    colorDecoratorsLimit: 1000,
    defaultColorDecorators: 'auto',
    // 缩进宽度由设置面板统一控制，不按文件内容自动改写
    detectIndentation: false,
    // 行书签渲染在 glyph margin
    glyphMargin: true,
    // 随包内置 Maple Mono（连字字体），没命中时回落 JetBrains Mono
    fontFamily:
      "'Maple Mono', 'Maple Mono NF', 'JetBrains Mono Variable', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
    scrollBeyondLastLine: false,
    cursorBlinking: 'smooth',
    padding: { top: 12, bottom: 16 },
    fixedOverflowWidgets: true,
    guides: { bracketPairs: true, indentation: true },
    hideCursorInOverviewRuler: true,
    overviewRulerBorder: false,
    // VS Code 默认操作习惯：Alt 点选加光标
    multiCursorModifier: 'alt',
    wordBasedSuggestions: 'currentDocument',
    parameterHints: { enabled: true },
    formatOnPaste: true,
    formatOnType: true,
    autoClosingOvertype: 'auto',
    linkedEditing: true,
    // 内置右键菜单只有英文，改用工作区自己的中文操作面板
    contextmenu: false,
    scrollbar: {
      verticalScrollbarSize: 10,
      horizontalScrollbarSize: 10,
      useShadows: false,
      // 编辑器到边界时把滚轮交还外层，避免吞掉页面滚动
      alwaysConsumeMouseWheel: false,
    },
  };

type Tab = {
  path: string;
  name: string;
  language: string;
  dirty: boolean;
  /** 外部拖入的文件：不进入项目会话，桌面端直接读写源文件 */
  external?: boolean;
};

type Cursor = { line: number; column: number };

/** 菜单形态：新建列表（顶部 + 按钮）/ 根目录右键 / 条目右键 */
type MenuKind = 'new' | 'root' | 'entry';

type MenuTarget = {
  /** 新建 / 粘贴的落点目录（文件目标是它所在目录） */
  dir: string;
  entry: WebIdeEntry | null;
};

type MenuBounds = {
  minTop: number;
  maxBottom: number;
  minLeft: number;
  maxRight: number;
};

type MenuState = {
  x: number;
  y: number;
  kind: MenuKind;
  target: MenuTarget;
  /** 菜单可摆放的可见区域（网页 IDE 让位给终端停靠区后的范围） */
  bounds: MenuBounds;
};

/** 新建对话框（重命名改为文件树里原地行内输入） */
type PromptState = { dir: string; template: NewEntryTemplate };

/** 右键「复制」暂存在内存里的待粘贴条目 */
type FileClipboard = { path: string; name: string; isDir: boolean };

type InlineEditState = { path: string; isDir: boolean };

type PropsDialogState = {
  entry: WebIdeEntry;
  loading: boolean;
  stat: WebIdeStat | null;
  error: string | null;
};

/** Git 差异查看对话框：单个文件的未提交 diff（unified 文本） */
type DiffDialogState = {
  path: string;
  name: string;
  loading: boolean;
  diff: string;
  error: string | null;
};

/** 提交前远端冲突检查：检查结果 + 用户确认后要执行的动作 */
type CommitCheckState = {
  check: WebIdeGitConflictCheck;
  push: boolean;
};

/** 图标按钮悬停提示：文案 + 视口坐标（fixed 定位，贴在图标上方或下方） */
type IconTipState = {
  text: string;
  left: number;
  top: number;
  below: boolean;
};

/** Git 提交历史对话框：path 非空时只看该文件的历史 */
type HistoryDialogState = {
  path: string | null;
  name: string;
  loading: boolean;
  commits: WebIdeGitCommit[];
  error: string | null;
};

/** 某次提交的改动详情：文件清单 + 选中文件的改动前后内容（并排 diff） */
type CommitDialogState = {
  hash: string;
  subject: string;
  loading: boolean;
  files: WebIdeGitCommitFile[];
  error: string | null;
  activePath: string | null;
  diffLoading: boolean;
  diffError: string | null;
  diff: { old: string; new: string; language: string } | null;
};

/** 外部修改覆盖提示：磁盘新内容与当前编辑冲突时让用户选择覆盖还是按当前保存 */
type ExternalDialogState = {
  path: string;
  name: string;
  diskContent: string;
};

/** 命令面板：mode=files 快速打开文件，commands 执行命令，symbols 全局符号（Ctrl+T） */
type PaletteState = {
  mode: 'files' | 'commands' | 'symbols';
  query: string;
  index: number;
};

/** F2 重命名符号弹窗（跨文件） */
type RenameDialogState = {
  oldName: string;
  value: string;
  loading: boolean;
  error: string | null;
};

/** Shift+F12 查找引用结果 */
type ReferenceItem = {
  path: string;
  line: number;
  column: number;
  preview: string;
};

type ReferencesDialogState = {
  query: string;
  loading: boolean;
  error: string | null;
  items: ReferenceItem[];
};

/** Git 提交图谱弹窗 */
type GitGraphDialogState = {
  loading: boolean;
  error: string | null;
  commits: WebIdeGitGraphCommit[];
};

/** 合并冲突逐块解决面板 */
type ConflictDialogState = {
  path: string;
  name: string;
  blocks: IdeConflictBlock[];
};

/** 历史里按文件路径过滤的结果（整仓历史 + 文件范围时向后端查询） */
type HistoryFileResult = {
  commits: WebIdeGitCommit[];
  loading: boolean;
};

/** 分支下拉：点击分支按钮后弹出，列出本地分支 + 新建分支输入 */
type BranchMenuState = {
  x: number;
  y: number;
  loading: boolean;
  error: string | null;
  branches: string[];
};

/** 标签页右键菜单：固定在编辑器可见范围内的弹出位置 + 目标标签 */
type TabMenuState = {
  path: string;
  x: number;
  y: number;
  bounds: MenuBounds;
};

/** 编辑器右键菜单：中文操作面板，挂在当前编辑器实例上触发动作 */
type EditorMenuState = {
  editor: CodeEditor;
  x: number;
  y: number;
  bounds: MenuBounds;
};

/** 拆分出来的第二编辑器组：方向（右侧/下方）+ 当前显示的文件 */
type SplitPaneState = {
  direction: 'row' | 'column';
  path: string;
  name: string;
  language: string;
  dirty: boolean;
};

/** 头部标签拖动排序：正在拖的标签 + 当前悬停目标及插入位置 */
type TabDragState = {
  path: string;
  over: string | null;
  side: 'before' | 'after';
};

/** 左侧文件区默认宽度与最小宽度（拖分隔线时不能小于 50） */
const SIDE_DEFAULT_WIDTH = 236;
const SIDE_MIN_WIDTH = 50;
const SIDE_WIDTH_KEY = 'nvmd.ide.side-width';
/** 编辑器区至少给主编辑组留的宽度（拖动分隔线上限） */
const MAIN_MIN_WIDTH = 280;

function clampSideWidth(width: number, max: number): number {
  const upper = Math.max(SIDE_MIN_WIDTH, max);
  return Math.min(Math.max(SIDE_MIN_WIDTH, Math.round(width)), upper);
}

function readSideWidth(): number {
  try {
    const raw = window.localStorage.getItem(SIDE_WIDTH_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : Number.NaN;
    if (Number.isFinite(parsed) && parsed >= SIDE_MIN_WIDTH) return parsed;
  } catch {
    // 隐私模式 / 坏数据退回默认宽度
  }
  return SIDE_DEFAULT_WIDTH;
}

/** 差异渲染上限：超大文件整份新增时不把几万行 DOM 全塞进去 */
const MAX_DIFF_LINES = 2000;
const AUTO_SAVE_DELAY = 900;

/** 轮询已打开文件的磁盘变化间隔（回到窗口 / 标签页可见时另外立即检查） */
const EXTERNAL_CHANGE_POLL_MS = 3000;
const QUICK_OPEN_LIMIT = 6000;
const IGNORED_DIR_NAMES = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'out',
  'coverage',
  '.next',
  '.nuxt',
  '.output',
  'target',
  '.idea',
  '.vscode',
]);

const PLUGIN_LABEL_KEYS: Record<IdePluginId, string> = {
  snippets: 'WebIde-Plugin-Snippets-Label',
  emmet: 'WebIde-Plugin-Emmet-Label',
  tailwind: 'WebIde-Plugin-Tailwind-Label',
  vue: 'WebIde-Plugin-Vue-Label',
  'element-plus': 'WebIde-Plugin-ElementPlus-Label',
  'ant-design-vue': 'WebIde-Plugin-AntDesignVue-Label',
  vant: 'WebIde-Plugin-Vant-Label',
  react: 'WebIde-Plugin-React-Label',
  eslint: 'WebIde-Plugin-Eslint-Label',
  format: 'WebIde-Plugin-Format-Label',
  'error-lens': 'WebIde-Plugin-ErrorLens-Label',
  'better-comments': 'WebIde-Plugin-BetterComments-Label',
  'indent-rainbow': 'WebIde-Plugin-IndentRainbow-Label',
  'path-intellisense': 'WebIde-Plugin-PathIntellisense-Label',
  'auto-tag': 'WebIde-Plugin-AutoTag-Label',
  gitlens: 'WebIde-Plugin-GitLens-Label',
  'import-completion': 'WebIde-Plugin-ImportCompletion-Label',
  lsp: 'WebIde-Plugin-Lsp-Label',
};

const PLUGIN_HINT_KEYS: Record<IdePluginId, string> = {
  snippets: 'WebIde-Plugin-Snippets-Hint',
  emmet: 'WebIde-Plugin-Emmet-Hint',
  tailwind: 'WebIde-Plugin-Tailwind-Hint',
  vue: 'WebIde-Plugin-Vue-Hint',
  'element-plus': 'WebIde-Plugin-ElementPlus-Hint',
  'ant-design-vue': 'WebIde-Plugin-AntDesignVue-Hint',
  vant: 'WebIde-Plugin-Vant-Hint',
  react: 'WebIde-Plugin-React-Hint',
  eslint: 'WebIde-Plugin-Eslint-Hint',
  format: 'WebIde-Plugin-Format-Hint',
  'error-lens': 'WebIde-Plugin-ErrorLens-Hint',
  'better-comments': 'WebIde-Plugin-BetterComments-Hint',
  'indent-rainbow': 'WebIde-Plugin-IndentRainbow-Hint',
  'path-intellisense': 'WebIde-Plugin-PathIntellisense-Hint',
  'auto-tag': 'WebIde-Plugin-AutoTag-Hint',
  gitlens: 'WebIde-Plugin-GitLens-Hint',
  'import-completion': 'WebIde-Plugin-ImportCompletion-Hint',
  lsp: 'WebIde-Plugin-Lsp-Hint',
};

/** 插件面板：每个内置能力配一枚图标（与名称副标题组成商店式条目） */
const PLUGIN_ICONS: Record<IdePluginId, typeof Puzzle> = {
  snippets: Braces,
  emmet: Zap,
  tailwind: Wind,
  vue: Layers,
  'element-plus': Boxes,
  'ant-design-vue': Component,
  vant: Smartphone,
  react: Atom,
  eslint: ShieldCheck,
  format: AlignLeft,
  'error-lens': CircleAlert,
  'better-comments': MessageSquareText,
  'indent-rainbow': Paintbrush,
  'path-intellisense': FolderSearch,
  'auto-tag': Tags,
  gitlens: GitCommitHorizontal,
  'import-completion': PackageSearch,
  lsp: Radio,
};

function isPreviewableLanguage(language: string): boolean {
  return language === 'markdown' || language === 'html';
}

/** 快速打开的文件名匹配打分：命中越靠前、越短路径分越高；-1 表示不匹配 */
function quickOpenScore(path: string, root: string, query: string): number {
  const rel = relativeTo(root, path).toLowerCase();
  const q = query.toLowerCase();
  const name = baseName(rel);
  if (!q) return 0;
  const nameIndex = name.indexOf(q);
  const pathIndex = rel.indexOf(q);
  if (nameIndex < 0 && pathIndex < 0) return -1;
  if (nameIndex === 0) return 1000 + (100 - Math.min(rel.length, 100));
  if (nameIndex > 0) return 700 + (100 - Math.min(rel.length, 100)) - nameIndex;
  return 400 + (100 - Math.min(rel.length, 100)) - pathIndex;
}

/** unified diff 单行分类 -> 着色用的类名后缀 */
function diffLineKind(line: string): string {
  if (line.startsWith('+++') || line.startsWith('---')) return 'meta';
  if (line.startsWith('@@')) return 'hunk';
  if (line.startsWith('+')) return 'add';
  if (line.startsWith('-')) return 'del';
  if (
    line.startsWith('diff ') ||
    line.startsWith('index ') ||
    line.startsWith('new file') ||
    line.startsWith('deleted file') ||
    line.startsWith('old mode') ||
    line.startsWith('new mode') ||
    line.startsWith('similarity index') ||
    line.startsWith('rename ') ||
    line.startsWith('Binary file') ||
    line.startsWith('(new file')
  ) {
    return 'meta';
  }
  return 'ctx';
}

type RowAction = 'new-file' | 'rename' | 'delete';

type ActivityId =
  | 'explorer'
  | 'problems'
  | 'todos'
  | 'bookmarks'
  | 'source'
  | 'search'
  | 'plugins'
  | 'settings';

/** explorer 的排序方式与是否显示 node_modules 等忽略目录，落 localStorage */
const EXPLORER_PREFS_KEY = 'nvmd.ide.explorer-prefs';

function readExplorerPrefs(): { sortMode: SortMode; showIgnored: boolean } {
  try {
    const raw = window.localStorage.getItem(EXPLORER_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        sortMode?: unknown;
        showIgnored?: unknown;
      };
      return {
        sortMode: parsed.sortMode === 'time' ? 'time' : 'name',
        showIgnored: parsed.showIgnored === true,
      };
    }
  } catch {
    // 打不开 / 坏数据时退回默认值
  }
  return { sortMode: 'name', showIgnored: false };
}

function writeExplorerPrefs(prefs: {
  sortMode: SortMode;
  showIgnored: boolean;
}) {
  try {
    window.localStorage.setItem(EXPLORER_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // 隐私模式等场景写不进去，忽略
  }
}

/** Git 状态字母 -> 提示文案的 i18n key */
const CUSTOM_PLUGIN_ERROR_KEYS: Record<IdeCustomPluginError, string> = {
  json: 'WebIde-Plugins-Upload-Err-Json',
  shape: 'WebIde-Plugins-Upload-Err-Shape',
  name: 'WebIde-Plugins-Upload-Err-Name',
  snippets: 'WebIde-Plugins-Upload-Err-Snippets',
  snippet: 'WebIde-Plugins-Upload-Err-Snippet',
  languages: 'WebIde-Plugins-Upload-Err-Languages',
  limit: 'WebIde-Plugins-Upload-Err-Limit',
};

const GIT_STATUS_KEYS: Record<string, string> = {
  U: 'WebIde-Git-U',
  M: 'WebIde-Git-M',
  A: 'WebIde-Git-A',
  D: 'WebIde-Git-D',
  R: 'WebIde-Git-R',
  C: 'WebIde-Git-C',
};

/** 图标按钮 class：悬停时用自定义中文提示替代慢半拍的原生 title */
const ICON_TIP_SELECTOR =
  '.nvmd-ide-icon-btn, .nvmd-ide-row-action, .nvmd-ide-tab-close, .nvmd-ide-filter-clear, .nvmd-ide-git-badge, .nvmd-ide-source-branch, [data-tip]';

function gitStatusTitle(status: string): string {
  return GIT_STATUS_KEYS[status.toUpperCase()] ?? 'WebIde-Git-M';
}

/** 文件树行按绝对路径定位（行上的 title 固定为完整路径） */
function findTreeRowElement(path: string): HTMLElement | null {
  const rows = document.querySelectorAll<HTMLElement>('.nvmd-ide-tree-row');
  for (const row of rows) {
    if (row.title === path) return row;
  }
  return null;
}

function FileTypeIcon({ name }: { name: string }) {
  return (
    <img
      className='nvmd-ide-file-icon'
      src={fileIconUrl(name)}
      alt=''
      draggable={false}
    />
  );
}

/** 「新建…」子菜单的条目列表：与 JetBrains 新建菜单一致的文件类型 / 目录 */
function NewEntryMenuItems({
  onPick,
}: {
  onPick: (template: NewEntryTemplate) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      {NEW_ENTRY_TEMPLATES.map((item) => (
        <button
          key={item.key}
          type='button'
          role='menuitem'
          className='nvmd-ide-menu-item'
          onClick={() => onPick(item)}
        >
          <img
            className='nvmd-ide-menu-icon'
            src={
              item.kind === 'dir'
                ? folderIconUrl(item.defaultName, false)
                : fileIconUrl(item.defaultName)
            }
            alt=''
            draggable={false}
          />
          <span className='nvmd-ide-menu-label'>{t(item.labelKey)}</span>
        </button>
      ))}
    </>
  );
}

function MenuButton({
  label,
  icon,
  danger = false,
  disabled = false,
  checked = false,
  arrow = false,
  shortcut,
  onClick,
}: {
  label: string;
  icon: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  checked?: boolean;
  arrow?: boolean;
  shortcut?: string;
  onClick: () => void;
}) {
  return (
    <button
      type='button'
      role={checked ? 'menuitemcheckbox' : 'menuitem'}
      aria-checked={checked ? true : undefined}
      aria-disabled={disabled || undefined}
      aria-haspopup={arrow ? 'menu' : undefined}
      className={cn(
        'nvmd-ide-menu-item',
        danger && 'is-danger',
        disabled && 'is-disabled',
      )}
      onClick={() => {
        if (!disabled) onClick();
      }}
    >
      {icon}
      <span className='nvmd-ide-menu-label'>{label}</span>
      {shortcut && <span className='nvmd-ide-menu-shortcut'>{shortcut}</span>}
      {checked && <Check className='nvmd-ide-menu-arrow' aria-hidden='true' />}
      {arrow && (
        <ChevronRight className='nvmd-ide-menu-arrow' aria-hidden='true' />
      )}
    </button>
  );
}

/** 视图共享给递归树行的全部状态与回调 */
type TreeView = {
  tree: Record<string, WebIdeEntry[]>;
  expanded: Set<string>;
  loadingDirs: Set<string>;
  activePath: string | null;
  openPaths: Set<string>;
  selectedPaths: Set<string>;
  editingPath: string | null;
  editingValue: string;
  editInputRef: RefObject<HTMLInputElement | null>;
  dragPaths: string[];
  dropDir: string | null;
  gitByPath: Map<string, string>;
  gitDirs: Set<string>;
  onSelectEntry: (event: ReactMouseEvent, entry: WebIdeEntry) => void;
  onActivateEntry: (entry: WebIdeEntry) => void;
  onContextEntry: (event: ReactMouseEvent, entry: WebIdeEntry) => void;
  onRowAction: (action: RowAction, entry: WebIdeEntry) => void;
  onEditingChange: (value: string) => void;
  onEditingCommit: (entry: WebIdeEntry, value: string) => void;
  onEditingCancel: () => void;
  onDragStartRow: (event: ReactDragEvent, entry: WebIdeEntry) => void;
  onDragEndRow: () => void;
  onDragOverDir: (event: ReactDragEvent, entry: WebIdeEntry) => void;
  onDragLeaveDir: (event: ReactDragEvent, entry: WebIdeEntry) => void;
  onDropDir: (event: ReactDragEvent, entry: WebIdeEntry) => void;
};

function TreeRows({
  entries,
  depth,
  view,
}: {
  entries: WebIdeEntry[];
  depth: number;
  view: TreeView;
}) {
  const { t } = useTranslation();

  const renderRow = (entry: WebIdeEntry) => {
    const open = view.expanded.has(entry.path);
    const editing = view.editingPath === entry.path;
    const indent = { paddingLeft: `${8 + depth * 12}px` } as CSSProperties;
    const active = view.activePath === entry.path;
    const selected = view.selectedPaths.has(entry.path);
    const dragging = view.dragPaths.includes(entry.path);
    const dropTarget = entry.isDir && view.dropDir === entry.path;
    const gitStatus = view.gitByPath.get(entry.path);
    const gitDirtyDir = entry.isDir && view.gitDirs.has(entry.path);
    return (
      <div
        role='treeitem'
        tabIndex={0}
        draggable={!editing}
        aria-expanded={entry.isDir ? open : undefined}
        aria-selected={selected || active}
        className={cn(
          'nvmd-ide-tree-row',
          entry.isDir && open && 'is-open',
          active && 'is-active',
          selected && 'is-selected',
          dropTarget && 'is-drop-target',
          dragging && 'is-dragging',
        )}
        style={indent}
        title={entry.path}
        onClick={(event) => view.onSelectEntry(event, entry)}
        onContextMenu={(event) => view.onContextEntry(event, entry)}
        onKeyDown={(event) => {
          // 只响应行本身的回车（行内按钮 / 输入框的回车不能顺带触发激活）
          if (event.target !== event.currentTarget) return;
          if (event.key === 'Enter') {
            event.preventDefault();
            view.onActivateEntry(entry);
          }
        }}
        onDragStart={(event) => view.onDragStartRow(event, entry)}
        onDragEnd={() => view.onDragEndRow()}
        onDragOver={(event) => view.onDragOverDir(event, entry)}
        onDragLeave={(event) => view.onDragLeaveDir(event, entry)}
        onDrop={(event) => view.onDropDir(event, entry)}
      >
        {entry.isDir ? (
          <ChevronRight
            className={cn('nvmd-ide-caret', open && 'is-open')}
            aria-hidden='true'
          />
        ) : (
          <span className='nvmd-ide-caret-space' aria-hidden='true' />
        )}
        {entry.isDir ? (
          <img
            className='nvmd-ide-folder-icon'
            src={folderIconUrl(entry.name, open)}
            alt=''
            draggable={false}
          />
        ) : (
          <FileTypeIcon name={entry.name} />
        )}
        {editing ? (
          <input
            ref={view.editInputRef}
            className='nvmd-ide-tree-input'
            value={view.editingValue}
            spellCheck={false}
            autoComplete='off'
            autoCapitalize='off'
            aria-label={t('WebIde-Rename')}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => view.onEditingChange(event.target.value)}
            onBlur={(event) =>
              view.onEditingCommit(entry, event.currentTarget.value)
            }
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                view.onEditingCommit(entry, event.currentTarget.value);
              } else if (event.key === 'Escape') {
                event.preventDefault();
                view.onEditingCancel();
              }
            }}
          />
        ) : (
          <span className='nvmd-ide-tree-name'>{entry.name}</span>
        )}
        {!editing && gitStatus && (
          <span
            className={cn(
              'nvmd-ide-git-badge',
              `is-${gitStatus.toLowerCase()}`,
            )}
            title={t(gitStatusTitle(gitStatus))}
          >
            {gitStatus}
          </span>
        )}
        {!editing && !gitStatus && gitDirtyDir && (
          <span className='nvmd-ide-git-dot' aria-hidden='true' />
        )}
        {!editing && entry.isDir && view.loadingDirs.has(entry.path) && (
          <LoaderCircle className='nvmd-ide-tree-spin' aria-hidden='true' />
        )}
        {!editing && !entry.isDir && view.openPaths.has(entry.path) && (
          <span className='nvmd-ide-open-dot' aria-hidden='true' />
        )}
        {!editing && (
          <span className='nvmd-ide-row-actions'>
            {entry.isDir && (
              <button
                type='button'
                className='nvmd-ide-row-action'
                title={t('WebIde-New-File')}
                aria-label={t('WebIde-New-File')}
                onClick={(event) => {
                  event.stopPropagation();
                  view.onRowAction('new-file', entry);
                }}
              >
                <FilePlus aria-hidden='true' />
              </button>
            )}
            <button
              type='button'
              className='nvmd-ide-row-action'
              title={t('WebIde-Rename')}
              aria-label={t('WebIde-Rename')}
              onClick={(event) => {
                event.stopPropagation();
                view.onRowAction('rename', entry);
              }}
            >
              <Pencil aria-hidden='true' />
            </button>
            <button
              type='button'
              className='nvmd-ide-row-action is-danger'
              title={t('WebIde-Delete')}
              aria-label={t('WebIde-Delete')}
              onClick={(event) => {
                event.stopPropagation();
                view.onRowAction('delete', entry);
              }}
            >
              <Trash2 aria-hidden='true' />
            </button>
          </span>
        )}
      </div>
    );
  };

  return (
    <ul className='nvmd-ide-tree-list' role={depth === 0 ? 'tree' : 'group'}>
      {entries.map((entry) => {
        const open = view.expanded.has(entry.path);
        const children = view.tree[entry.path];
        return (
          <li key={entry.path}>
            {renderRow(entry)}
            {entry.isDir &&
              open &&
              children &&
              (children.length ? (
                <TreeRows entries={children} depth={depth + 1} view={view} />
              ) : (
                <div
                  className='nvmd-ide-tree-empty'
                  style={
                    {
                      paddingLeft: `${22 + (depth + 1) * 12}px`,
                    } as CSSProperties
                  }
                >
                  {t('WebIde-Empty-Dir')}
                </div>
              ))}
          </li>
        );
      })}
    </ul>
  );
}

/** 过滤 / 全局搜索结果列表 */
function HitList({
  hits,
  root,
  onPick,
  onReplace,
  replaceDisabled = false,
}: {
  hits: WebIdeSearchHit[];
  root: string;
  onPick: (hit: WebIdeSearchHit) => void;
  /** 传入后，内容命中行右侧出现「替换这一处」按钮 */
  onReplace?: (hit: WebIdeSearchHit) => void;
  replaceDisabled?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <ul className='nvmd-ide-hits'>
      {hits.map((hit, index) => {
        const sub = hit.preview ?? relativeTo(root, hit.path);
        const canReplace = !!onReplace && !hit.isDir && hit.line !== null;
        return (
          <li
            key={`${hit.path}:${hit.line ?? 0}:${index}`}
            className={cn('nvmd-ide-hit-row', canReplace && 'has-replace')}
          >
            <button
              type='button'
              className='nvmd-ide-hit'
              title={hit.path}
              onClick={() => onPick(hit)}
            >
              {hit.isDir ? (
                <img
                  className='nvmd-ide-hit-icon'
                  src={folderIconUrl(hit.name, false)}
                  alt=''
                  draggable={false}
                />
              ) : (
                <img
                  className='nvmd-ide-hit-icon'
                  src={fileIconUrl(hit.name)}
                  alt=''
                  draggable={false}
                />
              )}
              <span className='nvmd-ide-hit-body'>
                <span className='nvmd-ide-hit-name'>
                  {hit.line !== null ? `${hit.name}:${hit.line}` : hit.name}
                </span>
                {sub && <span className='nvmd-ide-hit-sub'>{sub}</span>}
              </span>
            </button>
            {canReplace && (
              <button
                type='button'
                className='nvmd-ide-hit-replace'
                title={t('WebIde-Replace-This')}
                aria-label={t('WebIde-Replace-This')}
                disabled={replaceDisabled}
                onClick={() => onReplace?.(hit)}
              >
                <Replace aria-hidden='true' />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** 左侧竖排功能条：项目（文件树）/ 代码提交 / 搜索 / 插件 */
const ACTIVITIES: {
  id: ActivityId;
  icon: typeof Files;
  labelKey: string;
  /** 固定在竖条底部（设置入口） */
  bottom?: boolean;
}[] = [
  { id: 'explorer', icon: Files, labelKey: 'WebIde-Activity-Explorer' },
  { id: 'problems', icon: CircleAlert, labelKey: 'WebIde-Activity-Problems' },
  { id: 'todos', icon: ListTodo, labelKey: 'WebIde-Activity-Todos' },
  { id: 'bookmarks', icon: Bookmark, labelKey: 'WebIde-Activity-Bookmarks' },
  { id: 'source', icon: GitCommitHorizontal, labelKey: 'WebIde-Activity-Git' },
  { id: 'search', icon: Search, labelKey: 'WebIde-Activity-Search' },
  { id: 'plugins', icon: Puzzle, labelKey: 'WebIde-Activity-Plugins' },
  {
    id: 'settings',
    icon: Settings,
    labelKey: 'WebIde-Activity-Settings',
    bottom: true,
  },
];

const FOLDER_TEMPLATE =
  NEW_ENTRY_TEMPLATES.find((item) => item.key === 'folder') ??
  NEW_ENTRY_TEMPLATES[0]!;

const MENU_WIDTH = 196;
const MENU_ROW_HEIGHT = 30;
const EDITOR_MENU_WIDTH = 224;
const EDITOR_MENU_HEIGHT = MENU_ROW_HEIGHT * 8 + 44;

/** 把弹出菜单夹到 IDE 可见范围内（不被终端停靠区或视口边缘裁掉） */
function clampIdeMenuPosition(
  x: number,
  y: number,
  width: number,
  height: number,
): { x: number; y: number; bounds: MenuBounds } {
  const rootEl = document.querySelector('.nvmd-ide-root');
  let minTop = 8;
  let maxBottom = window.innerHeight - 8;
  let minLeft = 8;
  let maxRight = window.innerWidth - 8;
  if (rootEl) {
    const rect = rootEl.getBoundingClientRect();
    const padBottom =
      Number.parseFloat(getComputedStyle(rootEl).paddingBottom) || 0;
    minTop = Math.max(8, rect.top + 8);
    maxBottom = Math.min(window.innerHeight - 8, rect.bottom - padBottom - 8);
    minLeft = Math.max(8, rect.left + 8);
    maxRight = Math.min(window.innerWidth - 8, rect.right - 8);
  }
  return {
    x: Math.max(minLeft, Math.min(x, maxRight - width)),
    y: Math.max(minTop, Math.min(y, maxBottom - height)),
    bounds: { minTop, maxBottom, minLeft, maxRight },
  };
}
const SUBMENU_WIDTH = 228;

const menuGlyph = (Icon: typeof FilePlus) => (
  <Icon className='nvmd-ide-menu-glyph' aria-hidden='true' />
);
const glyphSpacer = (
  <span className='nvmd-ide-menu-glyph-space' aria-hidden='true' />
);

/** 设置面板：开关行 */
function SettingToggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className='nvmd-ide-setting' title={hint}>
      <span className='nvmd-ide-setting-label'>{label}</span>
      <button
        type='button'
        role='switch'
        aria-checked={checked}
        aria-label={label}
        className={cn('nvmd-ide-switch', checked && 'is-on')}
        onClick={() => onChange(!checked)}
      >
        <span className='nvmd-ide-switch-thumb' aria-hidden='true' />
      </button>
    </div>
  );
}

/** 设置面板：滑杆行（数值 + 范围滑杆） */
function SettingRange({
  label,
  hint,
  value,
  min,
  max,
  unit,
  onChange,
}: {
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  onChange: (next: number) => void;
}) {
  const percent = ((value - min) / Math.max(1, max - min)) * 100;
  return (
    <label className='nvmd-ide-setting nvmd-ide-setting--range' title={hint}>
      <span className='nvmd-ide-setting-row'>
        <span className='nvmd-ide-setting-label'>{label}</span>
        <span className='nvmd-ide-setting-value'>
          {value}
          {unit}
        </span>
      </span>
      <input
        type='range'
        className='nvmd-ide-range'
        min={min}
        max={max}
        step={1}
        value={value}
        aria-label={label}
        style={{ '--fill': `${percent}%` } as CSSProperties}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

const IDE_RUN_SCRIPT_KEY = 'nvmd.ide.runScript';

function readRunScript(root: string): string {
  try {
    const raw = window.localStorage.getItem(IDE_RUN_SCRIPT_KEY);
    if (!raw) return '';
    const map: unknown = JSON.parse(raw);
    if (map && typeof map === 'object') {
      const value = (map as Record<string, unknown>)[root];
      if (typeof value === 'string') return value;
    }
  } catch {
    /* 隐私模式 / 坏数据按未选择处理 */
  }
  return '';
}

function writeRunScript(root: string, name: string) {
  try {
    const raw = window.localStorage.getItem(IDE_RUN_SCRIPT_KEY);
    let map: Record<string, string> = {};
    if (raw) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          map = parsed as Record<string, string>;
        }
      } catch {
        map = {};
      }
    }
    map[root] = name;
    window.localStorage.setItem(IDE_RUN_SCRIPT_KEY, JSON.stringify(map));
  } catch {
    /* 忽略持久化失败 */
  }
}

/** npm 品牌图标（红底方块 + 白色 “n”），与 WebStorm npm 运行配置一致 */
function NpmBrandGlyph() {
  return (
    <svg viewBox='0 0 24 24' aria-hidden='true' focusable='false'>
      <rect x='0' y='0' width='24' height='24' rx='2.4' fill='#cb3837' />
      <path
        d='M5.13 5.323l13.837.019-.009 13.836h-3.464l.01-10.382h-3.456L12.04 19.17H5.113z'
        fill='#fff'
      />
    </svg>
  );
}

/**
 * 右上角运行控件（仿 WebStorm）：列出 package.json 的 scripts，
 * 空闲时显示绿色启动按钮，运行中切换为重启 + 停止；命令统一在项目终端里执行。
 */
function IdeRunControl({ root }: { root: string }) {
  const { t } = useTranslation();
  const { runProjectScript, stopProjectScript, runningProjectPaths } =
    useTerminalDockLayout();
  const [scriptData, setScriptData] = useState<{
    root: string;
    items: Nvmd.ProjectScript[];
  } | null>(null);
  const [pickedState, setPickedState] = useState(() => ({
    root,
    name: readRunScript(root),
  }));
  const [menuOpen, setMenuOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const running = runningProjectPaths.has(root);
  // root 变化时不必同步 setState：读当前 root 对应的缓存，未命中再读 localStorage
  const scripts = scriptData?.root === root ? scriptData.items : [];
  const picked =
    pickedState.root === root ? pickedState.name : readRunScript(root);

  useEffect(() => {
    let alive = true;
    void projectScripts(root)
      .then((items) => {
        if (alive) {
          setScriptData({
            root,
            items: Array.isArray(items) ? items : [],
          });
        }
      })
      .catch(() => {
        if (alive) setScriptData({ root, items: [] });
      });
    return () => {
      alive = false;
    };
  }, [root]);

  // 记住的选择失效（脚本被删）时回退到第一条
  const active =
    scripts.find((item) => item.name === picked) ?? scripts[0] ?? null;

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const launch = () => {
    if (!active || !runProjectScript) return;
    runProjectScript(root, baseName(root), active.name);
  };

  const stop = () => {
    stopProjectScript?.(root);
  };

  return (
    <div className='nvmd-ide-run' ref={wrapRef}>
      <div className='nvmd-ide-run-pick-wrap'>
        <button
          type='button'
          className={cn('nvmd-ide-run-pick', menuOpen && 'is-open')}
          title={
            active
              ? `${active.name} · ${active.script}`
              : t('WebIde-Run-NoScripts')
          }
          aria-label={t('WebIde-Run-Configs')}
          aria-haspopup='listbox'
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((value) => !value)}
        >
          <span
            className={cn('nvmd-ide-run-glyph', running && 'is-running')}
            aria-hidden='true'
          >
            <NpmBrandGlyph />
          </span>
          <span className='nvmd-ide-run-name'>
            {active?.name ?? t('WebIde-Run-NoScripts')}
          </span>
          <ChevronDown aria-hidden='true' />
        </button>
        {menuOpen && (
          <div
            className='nvmd-ide-run-menu'
            role='listbox'
            aria-label={t('WebIde-Run-Configs')}
          >
            {scripts.length ? (
              scripts.map((item) => {
                const selected = item.name === active?.name;
                return (
                  <button
                    key={item.name}
                    type='button'
                    role='option'
                    aria-selected={selected}
                    className={cn(
                      'nvmd-ide-run-item',
                      selected && 'is-selected',
                    )}
                    title={item.script}
                    onClick={() => {
                      setPickedState({ root, name: item.name });
                      writeRunScript(root, item.name);
                      setMenuOpen(false);
                    }}
                  >
                    <span className='nvmd-ide-run-item-head'>
                      <Play aria-hidden='true' />
                      <span className='nvmd-ide-run-item-name'>
                        {item.name}
                      </span>
                    </span>
                    <span className='nvmd-ide-run-item-cmd'>{item.script}</span>
                  </button>
                );
              })
            ) : (
              <p className='nvmd-ide-run-empty'>{t('WebIde-Run-NoScripts')}</p>
            )}
          </div>
        )}
      </div>
      {running ? (
        <>
          <button
            type='button'
            className='nvmd-ide-run-btn is-restart'
            title={t('WebIde-Run-Restart')}
            aria-label={t('WebIde-Run-Restart')}
            disabled={!active}
            onClick={launch}
          >
            <RefreshCw aria-hidden='true' />
          </button>
          <button
            type='button'
            className='nvmd-ide-run-btn is-stop'
            title={t('WebIde-Run-Stop')}
            aria-label={t('WebIde-Run-Stop')}
            onClick={stop}
          >
            <Square aria-hidden='true' />
          </button>
        </>
      ) : (
        <button
          type='button'
          className='nvmd-ide-run-btn is-start'
          title={t('WebIde-Run-Start')}
          aria-label={t('WebIde-Run-Start')}
          disabled={!active}
          onClick={launch}
        >
          <Play aria-hidden='true' />
        </button>
      )}
    </div>
  );
}

export function WebIdeWorkspace({ root }: { root: string }) {
  const { t } = useTranslation();
  const { collapsed, setCollapsed, openProjectTerminal } =
    useTerminalDockLayout();

  // 桌面端无边框独立窗口：右上角自绘最小化/最大化/关闭
  const appWindow = useMemo(() => getWebIdeAppWindow(), []);
  const [windowMaximized, setWindowMaximized] = useState(false);
  useEffect(() => {
    if (!appWindow) return;
    let active = true;
    const sync = () => {
      void appWindow
        .isMaximized()
        .then((value) => {
          if (active) setWindowMaximized(value);
        })
        .catch(() => {});
    };
    sync();
    const unlisten = appWindow.onResized(sync);
    return () => {
      active = false;
      void unlisten.then((off) => off()).catch(() => {});
    };
  }, [appWindow]);

  const [initialPrefs] = useState(readExplorerPrefs);
  const [sortMode, setSortMode] = useState<SortMode>(initialPrefs.sortMode);
  const [showIgnored, setShowIgnored] = useState(initialPrefs.showIgnored);

  const [tree, setTree] = useState<Record<string, WebIdeEntry[]>>({});
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [loadingDirs, setLoadingDirs] = useState<Set<string>>(new Set());
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const [cursor, setCursor] = useState<Cursor>({ line: 1, column: 1 });
  const [activity, setActivity] = useState<ActivityId>('explorer');
  const [editorPrefs, setEditorPrefs] = useState<EditorPrefs>(readEditorPrefs);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [submenuOpen, setSubmenuOpen] = useState(false);
  const [prompt, setPrompt] = useState<PromptState | null>(null);
  const [promptValue, setPromptValue] = useState('');
  const [promptError, setPromptError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [inlineEdit, setInlineEdit] = useState<InlineEditState | null>(null);
  const [inlineValue, setInlineValue] = useState('');
  const [fileClipboard, setFileClipboard] = useState<FileClipboard | null>(
    null,
  );
  const [dragPaths, setDragPaths] = useState<string[]>([]);
  const [dragOverDir, setDragOverDir] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [filterHits, setFilterHits] = useState<WebIdeSearchHit[]>([]);
  const [filterLoading, setFilterLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHits, setSearchHits] = useState<WebIdeSearchHit[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchMatchCase, setSearchMatchCase] = useState(false);
  const [searchWholeWord, setSearchWholeWord] = useState(false);
  const [replaceValue, setReplaceValue] = useState('');
  const [replaceBusy, setReplaceBusy] = useState(false);
  // 替换后 +1 触发重新搜索
  const [searchTick, setSearchTick] = useState(0);
  // TODO / FIXME 待办面板
  const [todos, setTodos] = useState<IdeTodoItem[]>([]);
  const [todosLoading, setTodosLoading] = useState(false);
  const [todosError, setTodosError] = useState<string | null>(null);
  const [todoTick, setTodoTick] = useState(0);
  // 项目代码自动审查（问题面板）：扫描未打开文件；已打开文件用 Monaco markers 实时结果
  const [reviewProblems, setReviewProblems] = useState<IdeProblem[]>([]);
  const reviewProblemsRef = useRef<IdeProblem[]>([]);
  reviewProblemsRef.current = reviewProblems;
  const reviewRootRef = useRef<string | null>(null);
  const reviewDirtyRef = useRef(false);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewTick, setReviewTick] = useState(0);
  const [git, setGit] = useState<WebIdeGitStatus>({
    available: false,
    branch: '',
    entries: [],
  });
  const [propsDialog, setPropsDialog] = useState<PropsDialogState | null>(null);
  // 代码提交面板：勾选要提交的文件、提交消息、Amend；差异 / 历史 / 分支弹层
  const [gitSelected, setGitSelected] = useState<Set<string>>(new Set());
  const [commitMessage, setCommitMessage] = useState('');
  const [amend, setAmend] = useState(false);
  const [gitBusy, setGitBusy] = useState(false);
  const [diffDialog, setDiffDialog] = useState<DiffDialogState | null>(null);
  const [hunkBusy, setHunkBusy] = useState(false);
  const [commitCheck, setCommitCheck] = useState<CommitCheckState | null>(null);
  // 图标按钮悬停提示（pointerover 委托，不逐个改按钮）
  const [iconTip, setIconTip] = useState<IconTipState | null>(null);
  const [historyDialog, setHistoryDialog] = useState<HistoryDialogState | null>(
    null,
  );
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyScope, setHistoryScope] = useState<'message' | 'file'>(
    'message',
  );
  const [historyFileResult, setHistoryFileResult] =
    useState<HistoryFileResult | null>(null);
  const [branchMenu, setBranchMenu] = useState<BranchMenuState | null>(null);
  const [newBranchName, setNewBranchName] = useState('');
  const [tabMenu, setTabMenu] = useState<TabMenuState | null>(null);
  const [editorMenu, setEditorMenu] = useState<EditorMenuState | null>(null);
  // 头部标签拖动排序：拖起哪一个、当前悬在哪个标签的左边/右边
  const [tabDrag, setTabDrag] = useState<TabDragState | null>(null);
  // 编辑器拆分（向右 / 向下）：第二编辑器组只展示一个文件，可关闭
  const [splitPane, setSplitPane] = useState<SplitPaneState | null>(null);
  // 左侧文件区宽度：可拖分隔线调整，最小 50，落 localStorage
  const [sideWidth, setSideWidth] = useState(readSideWidth);
  const [resizingSide, setResizingSide] = useState(false);
  // 侧栏切换方向：决定进入动画从上方还是下方滑入
  const [activityDir, setActivityDir] = useState<'up' | 'down'>('down');
  // 命令面板 / 快速打开、快捷键说明、预览、大纲、插件开关、提交详情
  const [palette, setPalette] = useState<PaletteState | null>(null);
  const [quickFiles, setQuickFiles] = useState<string[] | null>(null);
  const [quickLoading, setQuickLoading] = useState(false);
  const [shortcutHelp, setShortcutHelp] = useState(false);
  // 右上角功能手册弹窗
  const [manualOpen, setManualOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  // 当前激活文件的文本（防抖后更新），供 Markdown / HTML 预览、大纲、面包屑使用
  const [activeText, setActiveText] = useState('');
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [pluginPrefs, setPluginPrefs] =
    useState<IdePluginPrefs>(readPluginPrefs);
  const [pluginFilter, setPluginFilter] = useState('');
  const [commitDialog, setCommitDialog] = useState<CommitDialogState | null>(
    null,
  );
  const [externalDialog, setExternalDialog] =
    useState<ExternalDialogState | null>(null);
  // 二/三期增强：重命名、引用、提交图谱、合并冲突、脚本任务面板
  const [renameDialog, setRenameDialog] = useState<RenameDialogState | null>(
    null,
  );
  const [referencesDialog, setReferencesDialog] =
    useState<ReferencesDialogState | null>(null);
  const [gitGraphDialog, setGitGraphDialog] =
    useState<GitGraphDialogState | null>(null);
  const [conflictDialog, setConflictDialog] =
    useState<ConflictDialogState | null>(null);
  // Markdown 预览目录高亮 / 代码块复制反馈
  const [activeTocIndex, setActiveTocIndex] = useState(0);
  const previewScrollRef = useRef<HTMLDivElement>(null);
  const scrollSyncGuardRef = useRef(false);
  const [portMenuOpen, setPortMenuOpen] = useState(false);
  const [portBusy, setPortBusy] = useState<string | null>(null);
  // 全局符号索引缓存（Ctrl+T 与 Quick Fix 补全缺失 import 共用）
  const symbolIndexRef = useRef<IdeWorkspaceSymbol[] | null>(null);
  const symbolPromiseRef = useRef<{
    version: number;
    promise: Promise<IdeWorkspaceSymbol[]>;
  } | null>(null);
  const symbolIndexVersionRef = useRef(0);
  const activityRef = useRef(activity);
  activityRef.current = activity;
  // 任何落盘 / 改名 / 删除 / 外部同步后让全局符号缓存失效
  const invalidateWorkspaceSymbols = useCallback(() => {
    symbolIndexVersionRef.current += 1;
    symbolIndexRef.current = null;
    symbolPromiseRef.current = null;
    setTodoTick((value) => value + 1);
    reviewDirtyRef.current = true;
    if (activityRef.current === 'problems') {
      setReviewTick((value) => value + 1);
    }
  }, []);
  // 重命名 / 查找引用过程中的并发保护
  const renameBusyRef = useRef(false);
  const [sessionTick, setSessionTick] = useState(0);
  const [problems, setProblems] = useState<IdeProblem[]>([]);
  // 问题面板按文件分组默认折叠，记录已展开的文件路径
  const [expandedProblemGroups, setExpandedProblemGroups] = useState<
    Set<string>
  >(new Set());
  const previewUrls = useSyncExternalStore(subscribeIdePreviewUrls, () =>
    getIdePreviewUrls(root),
  );
  const bookmarks = useSyncExternalStore(
    subscribeIdeBookmarks,
    getIdeBookmarks,
  );
  const [bootSession] = useState<IdeSession | null>(() => readSession(root));
  const gitKnownRef = useRef<Set<string>>(new Set());
  const rootRef = useRef(root);

  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<CodeEditor | null>(null);
  // 空状态用的占位 model：Monaco 的 setModel(null) 会把视图 DOM 摘掉导致编辑器再也不渲染，
  // 所以「没有激活文件」时始终挂一个空的占位 model，而不是 null
  const placeholderRef = useRef<TextModel | null>(null);
  const modelsRef = useRef(new Map<string, TextModel>());
  const savedRef = useRef(new Map<string, string>());
  // 外部拖入的文件：路径集合（不进入会话 / 最近文件）、浏览器虚拟路径（无法写回磁盘）、临时图片 data URL
  const externalPathsRef = useRef(new Set<string>());
  const virtualPathsRef = useRef(new Set<string>());
  const externalImageSrcRef = useRef(new Map<string, string>());
  const dropSeqRef = useRef(0);
  const dropDepthRef = useRef(0);
  const viewStatesRef = useRef(new Map<string, ViewState | null>());
  const tabsRef = useRef<Tab[]>([]);
  const activeRef = useRef<string | null>(null);
  const previousActiveRef = useRef<string | null>(null);
  const promptInputRef = useRef<HTMLInputElement>(null);
  const editInputRef = useRef<HTMLInputElement>(null);
  const inlineEditRef = useRef<InlineEditState | null>(null);
  const inlineBusyRef = useRef(false);
  const dragPathsRef = useRef<string[]>([]);
  const lastSelectedRef = useRef<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  // 拆分出来的第二编辑器（与主编辑器各自保留视图状态，共用同一份 Monaco model）
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const splitEditorRef = useRef<CodeEditor | null>(null);
  const splitViewStatesRef = useRef(new Map<string, ViewState | null>());
  const splitRef = useRef<SplitPaneState | null>(null);
  const bookmarkCollectionRef =
    useRef<MonacoNs.editor.IEditorDecorationsCollection | null>(null);
  const splitBookmarkCollectionRef =
    useRef<MonacoNs.editor.IEditorDecorationsCollection | null>(null);
  // 头部标签拖动排序的实时状态（drop 事件没触发时，dragend 靠它兜底落位）
  const tabDragRef = useRef<TabDragState | null>(null);
  // 悬停提示临时从元素上摘下的原生 title（离开时还原，避免两套提示叠在一起）
  const tipStashRef = useRef<{ el: HTMLElement; title: string } | null>(null);
  const splitPreviousPathRef = useRef<string | null>(null);
  // 关闭拆分窗格后待释放的 model 路径（等第二编辑器先卸载再销毁 model）
  const pendingSplitDisposeRef = useRef<string | null>(null);
  const sideWidthRef = useRef(sideWidth);
  const editorPrefsRef = useRef(editorPrefs);
  editorPrefsRef.current = editorPrefs;
  const paletteInputRef = useRef<HTMLInputElement>(null);
  const quickFilesRef = useRef<string[] | null>(null);
  const autoSaveTimersRef = useRef(
    new Map<string, ReturnType<typeof setTimeout>>(),
  );
  const savePathRef = useRef<(path: string, silent?: boolean) => void>(
    () => {},
  );
  const sessionRestoredRef = useRef(false);
  const commitDiffRef = useRef<HTMLDivElement>(null);
  // 用户手动关掉实时预览的 Markdown 路径：再次聚焦该文件时不再自动弹出
  const previewDismissedRef = useRef<Set<string>>(new Set());
  // 自定义插件上传入口与解析状态
  const pluginUploadRef = useRef<HTMLInputElement>(null);
  const [customPlugins, setCustomPlugins] =
    useState<IdeCustomPlugin[]>(readCustomPlugins);
  const [pluginExampleOpen, setPluginExampleOpen] = useState(false);
  const closePluginExample = useCallback(() => setPluginExampleOpen(false), []);
  const customPluginConflicts = useMemo(
    () => findCustomPrefixConflicts(customPlugins),
    [customPlugins],
  );
  // 外部修改检测：上次读到的磁盘 stat 签名（mtime:size）、当前覆盖提示、是否正在检查
  const diskStatRef = useRef(new Map<string, string>());
  const externalDialogRef = useRef<ExternalDialogState | null>(null);
  const externalCheckingRef = useRef(false);
  // 分隔线上次按下的时间：pointerdown 里 preventDefault 会让浏览器不再派发 dblclick，
  // 所以「双击还原默认宽度」自己按两次按下的间隔判断
  const sideDownAtRef = useRef(0);

  const activeTab = useMemo(
    () => tabs.find((tab) => tab.path === activePath) ?? null,
    [tabs, activePath],
  );
  // 打开 Markdown 文件时自动展开右侧实时预览；用户手动关掉后同一文件不再打扰
  const previewPath = activeTab?.path ?? null;
  const previewLanguage = activeTab?.language ?? '';
  useEffect(() => {
    if (!previewPath || previewLanguage !== 'markdown') return;
    if (previewDismissedRef.current.has(previewPath)) return;
    setPreviewOpen(true);
  }, [previewPath, previewLanguage]);
  const openPaths = useMemo(() => new Set(tabs.map((tab) => tab.path)), [tabs]);
  const entryByPath = useMemo(() => {
    const map = new Map<string, WebIdeEntry>();
    for (const entries of Object.values(tree)) {
      for (const entry of entries) map.set(entry.path, entry);
    }
    return map;
  }, [tree]);
  const multiTargets = useMemo(() => {
    const list: WebIdeEntry[] = [];
    for (const path of selectedPaths) {
      const entry = entryByPath.get(path);
      if (entry) list.push(entry);
    }
    return list;
  }, [entryByPath, selectedPaths]);
  const multiSelected = selectedPaths.size > 1;

  // Git 变更路径 -> 状态字母；以及有变更的祖先目录（折叠时给目录贴小圆点）
  const gitByPath = useMemo(() => {
    const map = new Map<string, string>();
    if (git.available) {
      for (const item of git.entries) map.set(item.path, item.status);
    }
    return map;
  }, [git]);
  const gitDirs = useMemo(() => {
    const dirs = new Set<string>();
    if (!git.available) return dirs;
    for (const item of git.entries) {
      let cursor = parentDir(item.path);
      for (let guard = 0; guard < 512; guard += 1) {
        if (!cursor) break;
        dirs.add(cursor);
        if (cursor === root || !isSameOrInside(cursor, root)) break;
        const parent = parentDir(cursor);
        if (!parent || parent === cursor) break;
        cursor = parent;
      }
    }
    return dirs;
  }, [git, root]);

  // 勾选的变更文件（按变更列表顺序）：提交与回滚都只作用于这些文件
  const gitSelectedPaths = useMemo(() => {
    if (!git.available) return [] as string[];
    return git.entries
      .filter((item) => gitSelected.has(item.path))
      .map((item) => item.path);
  }, [git, gitSelected]);
  const allGitSelected =
    git.entries.length > 0 && gitSelectedPaths.length === git.entries.length;
  const someGitSelected =
    gitSelectedPaths.length > 0 && gitSelectedPaths.length < git.entries.length;

  // 用户改完文件后编译器自动刷新对应 tab 的脏标记
  const attachDirtyTracking = useCallback((path: string, model: TextModel) => {
    const onChange = () => {
      const dirty = model.getValue() !== (savedRef.current.get(path) ?? '');
      setTabs((previous) => {
        const index = previous.findIndex((tab) => tab.path === path);
        if (index < 0 || previous[index]?.dirty === dirty) return previous;
        const next = previous.slice();
        next[index] = { ...previous[index]!, dirty };
        return next;
      });
      // 拆分窗格里单独打开（已从主标签移出）的文件也要跟着刷新脏标记
      setSplitPane((previous) =>
        previous && previous.path === path && previous.dirty !== dirty
          ? { ...previous, dirty }
          : previous,
      );
      // 自动保存：停止输入一小段时间后写入磁盘（仅在有改动时；浏览器虚拟拖入无磁盘路径）
      if (
        dirty &&
        editorPrefsRef.current.autoSave &&
        !virtualPathsRef.current.has(path)
      ) {
        const pending = autoSaveTimersRef.current.get(path);
        if (pending) clearTimeout(pending);
        autoSaveTimersRef.current.set(
          path,
          setTimeout(() => {
            autoSaveTimersRef.current.delete(path);
            savePathRef.current(path, true);
          }, AUTO_SAVE_DELAY),
        );
      }
      // 新加的 import 也要补进 TS worker，否则会误报 Cannot find module
      scheduleIdeModulePrime(model);
    };
    model.onDidChangeContent(onChange);
    scheduleIdeModulePrime(model);
  }, []);

  const loadDir = useCallback(
    async (dir: string, showIgnoredOverride?: boolean, silent = false) => {
      const includeIgnored = showIgnoredOverride ?? showIgnored;
      setLoadingDirs((previous) => {
        const next = new Set(previous);
        next.add(dir);
        return next;
      });
      try {
        const entries = await webIdeList(dir, includeIgnored);
        setTree((previous) => ({
          ...previous,
          [dir]: sortIdeEntries(
            Array.isArray(entries) ? entries : [],
            sortMode,
          ),
        }));
      } catch (error) {
        if (!silent) {
          toast.error(`${t('WebIde-List-Failed')}: ${String(error)}`);
        }
      } finally {
        setLoadingDirs((previous) => {
          if (!previous.has(dir)) return previous;
          const next = new Set(previous);
          next.delete(dir);
          return next;
        });
      }
    },
    [showIgnored, sortMode, t],
  );

  const refreshGit = useCallback(async () => {
    try {
      const status = await webIdeGitStatus(root);
      setGit(
        status && Array.isArray(status.entries)
          ? status
          : { available: false, branch: '', entries: [] },
      );
    } catch {
      setGit({ available: false, branch: '', entries: [] });
    }
  }, [root]);

  // ---------- 二/三期增强：全局符号、重命名、引用、合并冲突、提交图谱、脚本任务 ----------

  /** 递归收集项目内可索引的脚本/组件文件（上限 300，避免大仓库卡顿） */
  const collectScriptPaths = useCallback(async () => {
    const paths: string[] = [];
    const walk = async (dir: string, depth: number) => {
      if (paths.length >= 300 || depth > 8) return;
      let entries: WebIdeEntry[];
      try {
        const listed = await webIdeList(dir, false);
        entries = Array.isArray(listed) ? listed : [];
      } catch {
        return;
      }
      for (const entry of entries) {
        if (paths.length >= 300) break;
        if (entry.isDir) {
          if (IGNORED_DIR_NAMES.has(entry.name)) continue;
          await walk(entry.path, depth + 1);
        } else if (isScriptLikePath(entry.path)) {
          paths.push(entry.path);
        }
      }
    };
    await walk(rootRef.current, 0);
    return paths;
  }, []);

  /** 构建 / 取缓存的全局符号索引（Quick Fix 与 Ctrl+T 共用） */
  const ensureWorkspaceSymbols = useCallback(
    async (force = false): Promise<IdeWorkspaceSymbol[]> => {
      if (!force && symbolIndexRef.current) return symbolIndexRef.current;
      const pending = symbolPromiseRef.current;
      if (pending && pending.version === symbolIndexVersionRef.current) {
        return pending.promise;
      }
      const version = symbolIndexVersionRef.current;
      const promise: Promise<IdeWorkspaceSymbol[]> = (async () => {
        const paths = await collectScriptPaths();
        const files: { path: string; content: string }[] = [];
        const chunkSize = 8;
        for (let index = 0; index < paths.length; index += chunkSize) {
          const chunk = paths.slice(index, index + chunkSize);
          const results = await Promise.all(
            chunk.map(async (path) => {
              try {
                const content = await webIdeRead(path);
                return typeof content === 'string' ? { path, content } : null;
              } catch {
                return null;
              }
            }),
          );
          for (const item of results) if (item) files.push(item);
        }
        const symbols = indexWorkspaceSymbols(files);
        if (symbolIndexVersionRef.current === version) {
          symbolIndexRef.current = symbols;
        }
        return symbols;
      })()
        .then((symbols) => symbols)
        .finally(() => {
          if (symbolPromiseRef.current?.promise === promise) {
            symbolPromiseRef.current = null;
          }
        });
      symbolPromiseRef.current = { version, promise };
      return promise;
    },
    [collectScriptPaths],
  );

  // Quick Fix 需要通过上下文拿到全局符号索引（缺失 import 修复用）
  useEffect(() => {
    setIdeSymbolsProvider(() => ensureWorkspaceSymbols());
    return () => setIdeSymbolsProvider(null);
  }, [ensureWorkspaceSymbols]);

  /** 收集引用/重命名扫描的目标文件内容：优先内存里未保存的 model，其次磁盘 */
  const collectSymbolSources = useCallback(async (name: string) => {
    const map = new Map<string, string>();
    for (const [path, model] of modelsRef.current) {
      if (!isScriptLikePath(path)) continue;
      const value = model.getValue();
      if (value.includes(name)) map.set(path, value);
    }
    try {
      const hits = await webIdeSearch(rootRef.current, name, true);
      const paths = Array.from(
        new Set((Array.isArray(hits) ? hits : []).map((hit) => hit.path)),
      )
        .filter((path) => isScriptLikePath(path) && !map.has(path))
        .slice(0, 120);
      await Promise.all(
        paths.map(async (path) => {
          try {
            const content = await webIdeRead(path);
            if (typeof content === 'string' && content.includes(name)) {
              map.set(path, content);
            }
          } catch {
            // 读取失败 / 二进制文件跳过
          }
        }),
      );
    } catch {
      // 搜索失败时至少保留已打开文件
    }
    return map;
  }, []);

  const startRenameSymbol = useCallback(
    (editor: CodeEditor) => {
      const model = editor.getModel();
      const position = editor.getPosition();
      const word = model && position ? model.getWordAtPosition(position) : null;
      if (!word || !isIdentifierName(word.word)) {
        toast(t('WebIde-Rename-None'), { duration: 1600 });
        return;
      }
      setRenameDialog({
        oldName: word.word,
        value: word.word,
        loading: false,
        error: null,
      });
    },
    [t],
  );

  const submitRenameSymbol = useCallback(
    async (oldName: string, rawNext: string) => {
      const nextName = rawNext.trim();
      if (!isIdentifierName(nextName)) {
        setRenameDialog((previous) =>
          previous
            ? { ...previous, error: t('WebIde-Rename-Invalid') }
            : previous,
        );
        return;
      }
      if (nextName === oldName) {
        setRenameDialog(null);
        return;
      }
      if (renameBusyRef.current) return;
      renameBusyRef.current = true;
      setRenameDialog((previous) =>
        previous ? { ...previous, loading: true, error: null } : previous,
      );
      try {
        const sources = await collectSymbolSources(oldName);
        let changedFiles = 0;
        let total = 0;
        for (const [path, source] of sources) {
          const result = renameIdentifierInSource(source, oldName, nextName);
          if (!result.count) continue;
          const model = modelsRef.current.get(path);
          if (model) {
            if (model.getValue() !== result.text) {
              model.pushEditOperations(
                [],
                [{ range: model.getFullModelRange(), text: result.text }],
                () => null,
              );
            }
          } else {
            await webIdeWrite(path, result.text);
          }
          changedFiles += 1;
          total += result.count;
        }
        invalidateWorkspaceSymbols();
        setRenameDialog(null);
        if (total > 0) {
          toast.success(
            t('WebIde-Rename-Done', {
              name: nextName,
              files: changedFiles,
              count: total,
            }),
            { duration: 2200 },
          );
          void refreshGit();
        } else {
          toast(t('WebIde-Rename-None'), { duration: 1800 });
        }
      } catch (error) {
        setRenameDialog((previous) =>
          previous
            ? { ...previous, loading: false, error: String(error) }
            : previous,
        );
      } finally {
        renameBusyRef.current = false;
      }
    },
    [collectSymbolSources, invalidateWorkspaceSymbols, refreshGit, t],
  );

  const findSymbolReferences = useCallback(
    async (rawName: string) => {
      const name = rawName.trim();
      if (!isIdentifierName(name)) return;
      setReferencesDialog({
        query: name,
        loading: true,
        error: null,
        items: [],
      });
      try {
        const sources = await collectSymbolSources(name);
        const items: ReferenceItem[] = [];
        for (const [path, source] of sources) {
          const lines = source.split(/\r?\n/);
          for (const occ of findIdentifierOccurrences(source, name)) {
            items.push({
              path,
              line: occ.line,
              column: occ.column,
              preview: (lines[occ.line - 1] ?? '').trim().slice(0, 140) || name,
            });
          }
        }
        items.sort(
          (a, b) =>
            a.path.localeCompare(b.path) ||
            a.line - b.line ||
            a.column - b.column,
        );
        setReferencesDialog({
          query: name,
          loading: false,
          error: null,
          items: items.slice(0, 300),
        });
      } catch (error) {
        setReferencesDialog({
          query: name,
          loading: false,
          error: String(error),
          items: [],
        });
      }
    },
    [collectSymbolSources],
  );

  const startFindReferencesAtCursor = useCallback(
    (editor: CodeEditor) => {
      const model = editor.getModel();
      const position = editor.getPosition();
      const word = model && position ? model.getWordAtPosition(position) : null;
      if (!word || !isIdentifierName(word.word)) {
        toast(t('WebIde-Rename-None'), { duration: 1600 });
        return;
      }
      void findSymbolReferences(word.word);
    },
    [findSymbolReferences, t],
  );

  const openSymbolPalette = useCallback(() => {
    setShortcutHelp(false);
    setManualOpen(false);
    setPalette({ mode: 'symbols', query: '', index: 0 });
    void ensureWorkspaceSymbols().then(() => {
      setPalette((previous) =>
        previous && previous.mode === 'symbols' ? { ...previous } : previous,
      );
    });
  }, [ensureWorkspaceSymbols]);

  const openConflictDialog = useCallback(() => {
    const path = activeRef.current;
    const model = path ? modelsRef.current.get(path) : null;
    if (!path || !model) {
      toast(t('WebIde-Conflict-None'), { duration: 1600 });
      return;
    }
    const blocks = parseConflictBlocks(model.getValue());
    if (!blocks.length) {
      toast(t('WebIde-Conflict-None'), { duration: 1600 });
      return;
    }
    setConflictDialog({ path, name: baseName(path), blocks });
  }, [t]);

  const applyConflictChoice = useCallback(
    (index: number, choice: IdeConflictChoice) => {
      const previous = conflictDialog;
      if (!previous) return;
      const model = modelsRef.current.get(previous.path);
      const block = previous.blocks[index];
      if (!model || !block) return;
      const result = resolveConflictBlock(model.getValue(), block, choice);
      model.pushEditOperations(
        [],
        [{ range: model.getFullModelRange(), text: result.text }],
        () => null,
      );
      const boxes = parseConflictBlocks(model.getValue());
      invalidateWorkspaceSymbols();
      setConflictDialog(boxes.length ? { ...previous, blocks: boxes } : null);
    },
    [conflictDialog, invalidateWorkspaceSymbols],
  );

  const resolveAllConflictBlocks = useCallback(
    (choice: IdeConflictChoice) => {
      const previous = conflictDialog;
      if (!previous) return;
      const model = modelsRef.current.get(previous.path);
      if (!model) return;
      const result = resolveAllConflicts(model.getValue(), choice);
      if (!result.count) return;
      model.pushEditOperations(
        [],
        [{ range: model.getFullModelRange(), text: result.text }],
        () => null,
      );
      invalidateWorkspaceSymbols();
      setConflictDialog(null);
      toast.success(t('WebIde-Conflict-Resolved', { count: result.count }), {
        duration: 1800,
      });
    },
    [conflictDialog, invalidateWorkspaceSymbols, t],
  );

  const openGitGraphDialog = useCallback(async () => {
    setGitGraphDialog({ loading: true, error: null, commits: [] });
    try {
      const commits = await webIdeGitGraph(rootRef.current, 120);
      setGitGraphDialog({
        loading: false,
        error: null,
        commits: Array.isArray(commits) ? commits : [],
      });
    } catch (error) {
      setGitGraphDialog({
        loading: false,
        error: String(error),
        commits: [],
      });
    }
  }, []);

  // 接入 LSP（typescript-language-server）：编辑器挂载完成后立即启动，不再人为延迟
  useEffect(() => {
    if (!pluginPrefs.lsp) {
      void disconnectIdeLsp();
      return;
    }
    const monaco = setupMonaco();
    let cancelled = false;
    let raf = 0;
    const start = () => {
      if (cancelled) return;
      // 编辑器实例可能在下一个渲染帧才挂到 ref 上
      if (!editorRef.current) {
        raf = window.requestAnimationFrame(start);
        return;
      }
      void connectIdeLsp(monaco, root);
    };
    raf = window.requestAnimationFrame(start);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf);
      void disconnectIdeLsp();
    };
  }, [root, pluginPrefs.lsp]);

  // 其余内置能力切换：注销 / 重新注册对应的 Monaco 提供器
  useEffect(() => {
    writePluginPrefs(pluginPrefs);
    for (const id of IDE_PLUGIN_IDS) {
      if (id === 'lsp') continue;
      setIdePluginEnabled(id, pluginPrefs[id]);
    }
  }, [pluginPrefs]);

  // Git 变更列表刷新后同步勾选集合：保留用户已勾选且仍存在的，新出现的默认勾选
  useEffect(() => {
    const paths = git.available ? git.entries.map((item) => item.path) : [];
    const known = gitKnownRef.current;
    gitKnownRef.current = new Set(paths);
    setGitSelected((previous) => {
      const next = new Set<string>();
      for (const path of paths) {
        if (!known.has(path) || previous.has(path)) next.add(path);
      }
      if (
        next.size === previous.size &&
        Array.from(next).every((path) => previous.has(path))
      ) {
        return previous;
      }
      return next;
    });
  }, [git]);

  const savePath = useCallback(
    async (path: string, silent = false) => {
      if (virtualPathsRef.current.has(path)) {
        if (!silent) {
          toast(t('WebIde-Temp-Save-Skip'), { duration: 1800 });
        }
        return;
      }
      const model = modelsRef.current.get(path);
      if (!model) return;
      let value = model.getValue();
      try {
        if (editorPrefsRef.current.formatOnSave) {
          const formatted = await formatIdeSource(
            model.getLanguageId(),
            value,
            path,
            editorPrefsRef.current.tabSize,
          );
          if (formatted !== null && formatted !== value) {
            value = formatted;
            model.pushEditOperations(
              [],
              [{ range: model.getFullModelRange(), text: formatted }],
              () => null,
            );
          }
        }
        await webIdeWrite(path, value);
        invalidateWorkspaceSymbols();
        savedRef.current.set(path, value);
        setTabs((previous) =>
          previous.map((tab) =>
            tab.path === path && tab.dirty ? { ...tab, dirty: false } : tab,
          ),
        );
        setSplitPane((previous) =>
          previous && previous.path === path && previous.dirty
            ? { ...previous, dirty: false }
            : previous,
        );
        if (!silent) {
          toast.success(t('WebIde-Saved'), { duration: 1400 });
        }
        void refreshGit();
      } catch (error) {
        toast.error(`${t('WebIde-Save-Failed')}: ${String(error)}`);
      }
    },
    [invalidateWorkspaceSymbols, refreshGit, t],
  );

  savePathRef.current = (path: string, silent?: boolean) => {
    void savePath(path, silent);
  };

  const clearAutoSaveTimer = useCallback((path: string) => {
    const pending = autoSaveTimersRef.current.get(path);
    if (pending) {
      clearTimeout(pending);
      autoSaveTimersRef.current.delete(path);
    }
  }, []);

  const markPathClean = useCallback((path: string) => {
    setTabs((previous) =>
      previous.map((tab) =>
        tab.path === path && tab.dirty ? { ...tab, dirty: false } : tab,
      ),
    );
    setSplitPane((previous) =>
      previous && previous.path === path && previous.dirty
        ? { ...previous, dirty: false }
        : previous,
    );
  }, []);

  /** 用磁盘内容更新编辑器（保留撤销栈），同时把基线视为磁盘内容并清掉脏标记 */
  const applyDiskContent = useCallback(
    (path: string, content: string) => {
      const model = modelsRef.current.get(path);
      if (!model || model.isDisposed()) return;
      invalidateWorkspaceSymbols();
      clearAutoSaveTimer(path);
      savedRef.current.set(path, content);
      if (model.getValue() !== content) {
        model.pushEditOperations(
          [],
          [{ range: model.getFullModelRange(), text: content }],
          () => null,
        );
      }
      markPathClean(path);
    },
    [clearAutoSaveTimer, invalidateWorkspaceSymbols, markPathClean],
  );

  // 外部工具 / 终端 / git 改了已打开文件：没有本地改动就静默覆盖更新，
  // 有未保存改动则弹窗让用户选择「确认覆盖」或「按当前保存」
  const checkExternalChanges = useCallback(async () => {
    if (externalCheckingRef.current || externalDialogRef.current) return;
    if (document.visibilityState === 'hidden') return;
    const paths = Array.from(modelsRef.current.keys());
    if (!paths.length) return;
    externalCheckingRef.current = true;
    try {
      for (const path of paths) {
        if (externalDialogRef.current) break;
        // 浏览器虚拟路径没有磁盘文件；真实外部文件仍参与外部修改检测
        if (virtualPathsRef.current.has(path)) continue;
        const model = modelsRef.current.get(path);
        if (!model || model.isDisposed()) continue;
        let stat: WebIdeStat;
        try {
          stat = await webIdeStat(path);
        } catch {
          continue;
        }
        const signature = `${stat.mtime}:${stat.size}`;
        if (diskStatRef.current.get(path) === signature) continue;
        let diskContent: string;
        try {
          diskContent = await webIdeRead(path);
        } catch {
          continue;
        }
        // 等待读取期间标签可能已被关闭 / 重命名
        if (modelsRef.current.get(path) !== model || model.isDisposed()) {
          continue;
        }
        diskStatRef.current.set(path, signature);
        const savedContent = savedRef.current.get(path) ?? '';
        const action = classifyExternalChange({
          diskContent,
          savedContent,
          modelContent: model.getValue(),
        });
        if (action === 'unchanged') continue;
        if (action === 'synced') {
          savedRef.current.set(path, diskContent);
          markPathClean(path);
          continue;
        }
        if (action === 'apply') {
          applyDiskContent(path, diskContent);
          toast(t('WebIde-External-Updated', { name: baseName(path) }), {
            duration: 1600,
          });
          continue;
        }
        clearAutoSaveTimer(path);
        const pending: ExternalDialogState = {
          path,
          name: baseName(path),
          diskContent,
        };
        externalDialogRef.current = pending;
        setExternalDialog(pending);
        break;
      }
    } finally {
      externalCheckingRef.current = false;
    }
  }, [applyDiskContent, clearAutoSaveTimer, markPathClean, t]);

  const overwriteFromDisk = useCallback(async () => {
    const pending = externalDialogRef.current;
    if (!pending) return;
    externalDialogRef.current = null;
    setExternalDialog(null);
    let content = pending.diskContent;
    try {
      content = await webIdeRead(pending.path);
    } catch {
      // 读取失败（文件被删等）时退回弹窗时的快照
    }
    if (!modelsRef.current.has(pending.path)) return;
    applyDiskContent(pending.path, content);
    toast(t('WebIde-External-Overwritten', { name: pending.name }), {
      duration: 1600,
    });
  }, [applyDiskContent, t]);

  const keepCurrentContent = useCallback(async () => {
    const pending = externalDialogRef.current;
    if (!pending) return;
    externalDialogRef.current = null;
    setExternalDialog(null);
    clearAutoSaveTimer(pending.path);
    await savePath(pending.path);
  }, [clearAutoSaveTimer, savePath]);

  useEffect(() => {
    const runCheck = () => {
      void checkExternalChanges();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') runCheck();
    };
    window.addEventListener('focus', runCheck);
    document.addEventListener('visibilitychange', onVisibility);
    const timer = window.setInterval(() => {
      // 只有当前聚焦且可见的窗口才轮询；切回窗口时 focus 事件会立即补一次检查
      if (document.visibilityState !== 'hidden' && document.hasFocus())
        runCheck();
    }, EXTERNAL_CHANGE_POLL_MS);
    return () => {
      window.removeEventListener('focus', runCheck);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(timer);
    };
  }, [checkExternalChanges]);

  const saveActive = useCallback(() => {
    const path = activeRef.current;
    if (!path) return;
    void savePath(path);
  }, [savePath]);

  const saveAll = useCallback(() => {
    const dirty = tabsRef.current.filter(
      (tab) => tab.dirty && !virtualPathsRef.current.has(tab.path),
    );
    if (!dirty.length) return;
    void Promise.all(dirty.map((tab) => savePath(tab.path, true))).then(() => {
      toast.success(t('WebIde-Saved'), { duration: 1400 });
    });
  }, [savePath, t]);

  const closeTab = useCallback(
    (path: string) => {
      const list = tabsRef.current;
      const index = list.findIndex((tab) => tab.path === path);
      if (index < 0) return;
      const tab = list[index]!;
      if (tab.dirty && !window.confirm(t('WebIde-Discard-Confirm'))) return;
      const model = modelsRef.current.get(path);
      // 拆分窗格里还显示着这个文件时，只关主标签，model 留给拆分窗格继续用
      const keptBySplit = splitRef.current?.path === path;
      if (!keptBySplit) {
        modelsRef.current.delete(path);
        savedRef.current.delete(path);
        diskStatRef.current.delete(path);
        externalPathsRef.current.delete(path);
        virtualPathsRef.current.delete(path);
        externalImageSrcRef.current.delete(path);
      }
      viewStatesRef.current.delete(path);
      const nextTabs = list.filter((item) => item.path !== path);
      tabsRef.current = nextTabs;
      setTabs(nextTabs);
      if (activeRef.current === path) {
        const nextActive = nextTabs.length
          ? (nextTabs[Math.min(index, nextTabs.length - 1)]?.path ?? null)
          : null;
        // 先把编辑器切到下一个文件（或占位 model）再释放旧 model：
        // 直接 setModel(null) 或让 Monaco 在 model 销毁时自行 setModel(null) 都会把视图 DOM 摘掉
        const editor = editorRef.current;
        const nextModel =
          (nextActive ? modelsRef.current.get(nextActive) : null) ??
          placeholderRef.current;
        if (editor && model && editor.getModel() === model && nextModel) {
          editor.setModel(nextModel);
        }
        activeRef.current = nextActive;
        previousActiveRef.current = null;
        setActivePath(nextActive);
      }
      if (!keptBySplit) model?.dispose();
    },
    [t],
  );

  // 删除目录 / 文件时批量关闭受影响标签：先切走模型再销毁，避免 Monaco 视图被摘掉
  const closePaths = useCallback((match: (path: string) => boolean) => {
    const list = tabsRef.current;
    const removed = list.filter((tab) => match(tab.path));
    if (!removed.length) return;
    const removedPaths = new Set(removed.map((tab) => tab.path));
    const remaining = list.filter((tab) => !removedPaths.has(tab.path));
    const currentActive = activeRef.current;
    const activeRemoved =
      currentActive !== null && removedPaths.has(currentActive);
    let nextActive = currentActive;
    if (activeRemoved) {
      const index = list.findIndex((tab) => tab.path === currentActive);
      nextActive = remaining.length
        ? (remaining[Math.min(index, remaining.length - 1)]?.path ?? null)
        : null;
      const editor = editorRef.current;
      const nextModel =
        (nextActive ? modelsRef.current.get(nextActive) : null) ??
        placeholderRef.current;
      const currentModel = editor?.getModel();
      const removingCurrent = removed.some(
        (tab) => modelsRef.current.get(tab.path) === currentModel,
      );
      if (editor && removingCurrent && nextModel) editor.setModel(nextModel);
    }
    for (const tab of removed) {
      if (splitRef.current?.path === tab.path) {
        // 拆分窗格还在显示这个文件：保留 model，只关掉主标签
        viewStatesRef.current.delete(tab.path);
        continue;
      }
      const model = modelsRef.current.get(tab.path);
      modelsRef.current.delete(tab.path);
      savedRef.current.delete(tab.path);
      diskStatRef.current.delete(tab.path);
      externalPathsRef.current.delete(tab.path);
      virtualPathsRef.current.delete(tab.path);
      externalImageSrcRef.current.delete(tab.path);
      viewStatesRef.current.delete(tab.path);
      model?.dispose();
    }
    tabsRef.current = remaining;
    setTabs(remaining);
    if (activeRemoved) {
      activeRef.current = nextActive;
      previousActiveRef.current = null;
      setActivePath(nextActive);
    }
  }, []);

  // 重命名 / 移动后：把打开中的标签、模型、树与展开状态里的旧路径全部换成新路径
  const applyRename = useCallback(
    (from: string, to: string) => {
      const list = tabsRef.current;
      const monaco = setupMonaco();
      const editor = editorRef.current;
      const models = modelsRef.current;
      const saved = savedRef.current;
      const viewStates = viewStatesRef.current;
      const currentActive = activeRef.current;
      let nextActive = currentActive;
      let renamed = false;

      for (const tab of list) {
        const newPath = remapPathAfterRename(tab.path, from, to);
        if (newPath === tab.path) continue;
        renamed = true;
        const oldModel = models.get(tab.path);
        if (oldModel) {
          if (editor && editor.getModel() === oldModel) {
            viewStates.set(tab.path, editor.saveViewState());
          }
          const value = oldModel.getValue();
          const savedValue = saved.get(tab.path) ?? '';
          const previousView = viewStates.get(tab.path) ?? null;
          const uri = monaco.Uri.file(newPath);
          const stale = monaco.editor.getModel(uri);
          if (stale && stale !== oldModel) stale.dispose();
          const newModel = monaco.editor.createModel(value, tab.language, uri);
          registerIdeModelPath(newModel, newPath);
          models.delete(tab.path);
          models.set(newPath, newModel);
          saved.delete(tab.path);
          saved.set(newPath, savedValue);
          diskStatRef.current.delete(tab.path);
          diskStatRef.current.delete(newPath);
          viewStates.delete(tab.path);
          viewStates.set(newPath, previousView);
          attachDirtyTracking(newPath, newModel);
          if (editor && editor.getModel() === oldModel)
            editor.setModel(newModel);
          // 拆分窗格如果正显示这个文件：先存它自己的视图状态，再换到新 model
          const splitEditor = splitEditorRef.current;
          if (splitEditor && splitEditor.getModel() === oldModel) {
            splitViewStatesRef.current.set(
              newPath,
              splitEditor.saveViewState(),
            );
            splitEditor.setModel(newModel);
          }
          oldModel.dispose();
        } else {
          saved.delete(tab.path);
          viewStates.delete(tab.path);
        }
        if (nextActive === tab.path) nextActive = newPath;
      }

      if (renamed) {
        const nextTabs = list.map((tab) => {
          const newPath = remapPathAfterRename(tab.path, from, to);
          return newPath === tab.path
            ? tab
            : { ...tab, path: newPath, name: baseName(newPath) };
        });
        tabsRef.current = nextTabs;
        setTabs(nextTabs);
      }
      if (splitRef.current) {
        const splitMapped = remapPathAfterRename(
          splitRef.current.path,
          from,
          to,
        );
        if (splitMapped !== splitRef.current.path) {
          setSplitPane({
            ...splitRef.current,
            path: splitMapped,
            name: baseName(splitMapped),
          });
        }
      }
      if (nextActive !== currentActive) {
        activeRef.current = nextActive;
        setActivePath(nextActive);
      }

      setTree((previous) => remapTreeAfterRename(previous, from, to, sortMode));
      setExpanded((previous) => {
        const next = new Set<string>();
        for (const dir of previous) {
          next.add(remapPathAfterRename(dir, from, to));
        }
        return next;
      });
      setSelectedPaths((previous) => {
        if (!previous.size) return previous;
        const next = new Set<string>();
        for (const path of previous) {
          next.add(remapPathAfterRename(path, from, to));
        }
        return next;
      });
      if (lastSelectedRef.current) {
        lastSelectedRef.current = remapPathAfterRename(
          lastSelectedRef.current,
          from,
          to,
        );
      }
      setFileClipboard((previous) => {
        if (!previous) return previous;
        const mapped = remapPathAfterRename(previous.path, from, to);
        return mapped === previous.path
          ? previous
          : { ...previous, path: mapped, name: baseName(mapped) };
      });
      setDragPaths((previous) => (previous.length ? [] : previous));
      setDragOverDir((previous) => (previous ? null : previous));

      // 跨目录移动时两边父目录的列表都要重新拉取（同目录改名已就地重映射）
      const fromParent = parentDir(from);
      const toParent = parentDir(to);
      if (fromParent !== toParent) {
        if (fromParent) void loadDir(fromParent);
        if (toParent) void loadDir(toParent);
      }
    },
    [attachDirtyTracking, loadDir, sortMode],
  );

  // 让初始加载只在 root 变化时跑一次，不受 loadDir 随排序 / 忽略开关变化的影响
  const loadDirRef = useRef(loadDir);
  useEffect(() => {
    loadDirRef.current = loadDir;
  }, [loadDir]);

  useEffect(() => {
    tabsRef.current = tabs;
  }, [tabs]);
  useEffect(() => {
    activeRef.current = activePath;
  }, [activePath]);
  useEffect(() => {
    splitRef.current = splitPane;
  }, [splitPane]);
  useEffect(() => {
    externalDialogRef.current = externalDialog;
  }, [externalDialog]);
  useEffect(() => {
    sideWidthRef.current = sideWidth;
    try {
      window.localStorage.setItem(SIDE_WIDTH_KEY, String(sideWidth));
    } catch {
      // 写不进去也不影响使用
    }
  }, [sideWidth]);
  useEffect(() => {
    inlineEditRef.current = inlineEdit;
  }, [inlineEdit]);

  const openEditorContextMenu = (editor: CodeEditor, native: MouseEvent) => {
    native.preventDefault();
    native.stopPropagation();
    setMenu(null);
    setTabMenu(null);
    const placed = clampIdeMenuPosition(
      native.clientX,
      native.clientY,
      EDITOR_MENU_WIDTH,
      EDITOR_MENU_HEIGHT,
    );
    setEditorMenu({ editor, ...placed });
  };

  const runEditorContextAction = (actionId: string) => {
    const editor = editorMenu?.editor;
    setEditorMenu(null);
    if (!editor) return;
    editor.focus();
    editor.trigger('ide-context-menu', actionId, null);
  };

  const bindEditorContextMenu = (editor: CodeEditor) =>
    editor.onContextMenu((event) => {
      openEditorContextMenu(editor, event.event.browserEvent);
    });

  /** 编辑器里选中词后，把选区和在视口中的位置交给全局选中翻译弹窗 */
  const reportEditorSelection = (editor: CodeEditor) => {
    const selection = editor.getSelection();
    const model = editor.getModel();
    if (!selection || !model || selection.isEmpty()) {
      clearSelectionTranslation();
      return;
    }
    const text = model.getValueInRange(selection).trim();
    if (!text || text.length > 48) {
      clearSelectionTranslation();
      return;
    }
    const dom = editor.getDomNode();
    if (!dom) return;
    const rect = dom.getBoundingClientRect();
    const start = editor.getScrolledVisiblePosition(
      selection.getStartPosition(),
    );
    if (!start) return;
    const height = start.height || 18;
    requestSelectionTranslation({
      text,
      anchor: {
        x: rect.left + start.left + 20,
        top: rect.top + start.top,
        bottom: rect.top + start.top + height,
      },
    });
  };

  const bindEditorSelectionTranslate = (editor: CodeEditor) => {
    let timer: number | null = null;
    const schedule = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        reportEditorSelection(editor);
      }, 0);
    };
    const mouseUpSub = editor.onMouseUp(schedule);
    const keyUpSub = editor.onKeyUp(schedule);
    return {
      dispose: () => {
        if (timer !== null) window.clearTimeout(timer);
        mouseUpSub.dispose();
        keyUpSub.dispose();
      },
    };
  };

  /** 通过编辑器当前挂载的 model 反查它对应的文件路径（主编辑器 / 拆分编辑器都适用） */
  const pathForEditorModel = useCallback((model: TextModel): string | null => {
    for (const [path, candidate] of modelsRef.current) {
      if (candidate === model) return path;
    }
    return null;
  }, []);

  const toggleBookmarkAtLine = useCallback(
    (editor: CodeEditor, lineNumber: number) => {
      const model = editor.getModel();
      if (!model || model === placeholderRef.current) return;
      const path = pathForEditorModel(model);
      if (!path) return;
      const line = Math.min(Math.max(1, lineNumber), model.getLineCount());
      toggleIdeBookmark(path, line, model.getLineContent(line));
    },
    [pathForEditorModel],
  );

  const toggleBookmarkAtCursor = useCallback(
    (editor: CodeEditor) => {
      const position = editor.getPosition();
      toggleBookmarkAtLine(editor, position?.lineNumber ?? 1);
    },
    [toggleBookmarkAtLine],
  );

  const jumpBookmark = useCallback(
    (direction: 1 | -1) => {
      const editor = editorRef.current;
      const model = editor?.getModel();
      if (!editor || !model || model === placeholderRef.current) return;
      const path = pathForEditorModel(model);
      if (!path) return;
      const list = getIdeBookmarks()
        .filter(
          (item) => item.path === path && item.line <= model.getLineCount(),
        )
        .sort((a, b) => a.line - b.line);
      if (!list.length) return;
      const current = editor.getPosition()?.lineNumber ?? 1;
      let target: IdeBookmark;
      if (direction > 0) {
        target = list.find((item) => item.line > current) ?? list[0]!;
      } else {
        const before = list.filter((item) => item.line < current);
        target = before.length
          ? before[before.length - 1]!
          : list[list.length - 1]!;
      }
      const position = { lineNumber: target.line, column: 1 };
      editor.setPosition(position);
      editor.revealPositionInCenterIfOutsideViewport(position);
      editor.focus();
    },
    [pathForEditorModel],
  );

  // 创建一次编辑器实例（容器始终挂着，空状态提示叠在它上面）
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const monaco = setupMonaco();
    const placeholder = monaco.editor.createModel('', 'plaintext');
    placeholderRef.current = placeholder;
    const editor = monaco.editor.create(container, {
      ...IDE_EDITOR_OPTIONS,
      ...editorOptionsForPrefs(editorPrefsRef.current),
      model: placeholder,
      theme: ideThemeName(true),
    });
    editorRef.current = editor;
    // Error Lens / Better Comments / Indent Rainbow / Git Blame / Auto Close Tag
    attachIdeEditorFeatures(editor, { getRoot: () => rootRef.current });
    const importLinksSub = attachIdeImportLinks(editor);
    const contextMenuSub = bindEditorContextMenu(editor);
    const selectionTranslateSub = bindEditorSelectionTranslate(editor);
    bookmarkCollectionRef.current = editor.createDecorationsCollection([]);
    const bookmarkClickSub = editor.onMouseDown((event) => {
      const { type, position } = event.target;
      if (
        type !== monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN &&
        type !== monaco.editor.MouseTargetType.GUTTER_LINE_NUMBERS
      ) {
        return;
      }
      if (!position) return;
      event.event.preventDefault();
      toggleBookmarkAtLine(editor, position.lineNumber);
    });
    const bookmarkActionSub = editor.addAction({
      id: 'nvmd.toggleBookmark',
      label: 'Toggle Line Bookmark',
      keybindings: [monaco.KeyMod.Alt | monaco.KeyCode.KeyB],
      run: (target) => toggleBookmarkAtCursor(target as CodeEditor),
    });
    const renameActionSub = editor.addAction({
      id: 'nvmd.ide.renameSymbol',
      label: 'Rename Symbol',
      keybindings: [monaco.KeyCode.F2],
      run: (target) => startRenameSymbol(target as CodeEditor),
    });
    const referencesActionSub = editor.addAction({
      id: 'nvmd.ide.findReferences',
      label: 'Find All References',
      keybindings: [monaco.KeyMod.Shift | monaco.KeyCode.F12],
      run: (target) => startFindReferencesAtCursor(target as CodeEditor),
    });
    // 清理阶段不能再读 ref.current（拿到的可能是已被替换的新值），先把当前这几张表抓住
    const models = modelsRef.current;
    const savedFiles = savedRef.current;
    const viewStates = viewStatesRef.current;
    const externalPaths = externalPathsRef.current;
    const virtualPaths = virtualPathsRef.current;
    const externalImageSrc = externalImageSrcRef.current;
    const cursorSub = editor.onDidChangeCursorPosition((event) => {
      setCursor({
        line: event.position.lineNumber,
        column: event.position.column,
      });
    });
    return () => {
      bookmarkClickSub.dispose();
      bookmarkActionSub.dispose();
      renameActionSub.dispose();
      referencesActionSub.dispose();
      bookmarkCollectionRef.current?.clear();
      bookmarkCollectionRef.current = null;
      cursorSub.dispose();
      contextMenuSub.dispose();
      selectionTranslateSub.dispose();
      importLinksSub.dispose();
      editor.dispose();
      editorRef.current = null;
      for (const model of models.values()) model.dispose();
      models.clear();
      placeholderRef.current?.dispose();
      placeholderRef.current = null;
      savedFiles.clear();
      viewStates.clear();
      externalPaths.clear();
      virtualPaths.clear();
      externalImageSrc.clear();
      previousActiveRef.current = null;
      // StrictMode 会模拟一次卸载重挂：把标签也清掉，重挂后是干净状态
      tabsRef.current = [];
      activeRef.current = null;
      setTabs([]);
      setActivePath(null);
    };
  }, [
    toggleBookmarkAtCursor,
    toggleBookmarkAtLine,
    startRenameSymbol,
    startFindReferencesAtCursor,
  ]);

  // 编辑器全局主题：开发模式固定暗色，不跟随界面 / 系统主题切换
  useEffect(() => {
    const monaco = setupMonaco();
    monaco.editor.setTheme(ideThemeName(true));
    // 右键菜单等浮层在 Shadow DOM 里，需要把 --vscode-* 变量补进它的 shadowRoot
    applyIdeShadowTheme(true);
    // 浮层宿主可能晚于主题挂载：新出现时再补一次变量
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (
            node instanceof Element &&
            (node.matches('.shadow-root-host') ||
              Boolean(node.querySelector('.shadow-root-host')))
          ) {
            applyIdeShadowTheme(true);
            return;
          }
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  // 编辑器设置变化：同步到主编辑器 / 拆分编辑器 / 已打开的 model（缩进宽度属于 model 选项），并落 localStorage
  useEffect(() => {
    const options = editorOptionsForPrefs(editorPrefs);
    editorRef.current?.updateOptions(options);
    splitEditorRef.current?.updateOptions(options);
    for (const model of modelsRef.current.values()) {
      model.updateOptions({
        tabSize: editorPrefs.tabSize,
        insertSpaces: true,
      });
    }
    writeEditorPrefs(editorPrefs);
  }, [editorPrefs]);

  // 工作区根目录同步给非 React 的 Monaco 能力模块（路径补全 / Git Blame）
  useEffect(() => {
    rootRef.current = root;
    setIdeWorkspaceRoot(root);
  }, [root]);

  // 切换激活文件：记住旧文件的滚动 / 光标，挂上新模型并恢复它自己的
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const previous = previousActiveRef.current;
    if (previous && previous !== activePath) {
      const previousModel = modelsRef.current.get(previous);
      if (previousModel && editor.getModel() === previousModel) {
        viewStatesRef.current.set(previous, editor.saveViewState());
      }
    }
    previousActiveRef.current = activePath;
    // 没有激活文件时挂空占位 model，而不是 setModel(null)
    const nextModel = activePath
      ? (modelsRef.current.get(activePath) ?? placeholderRef.current)
      : placeholderRef.current;
    if (!nextModel) return;
    if (editor.getModel() !== nextModel) editor.setModel(nextModel);
    if (activePath && nextModel !== placeholderRef.current) {
      const savedView = viewStatesRef.current.get(activePath);
      if (savedView) editor.restoreViewState(savedView);
      editor.focus();
    }
  }, [activePath]);

  // 拆分窗格：第二个 Monaco 编辑器。与主编辑器共用 modelsRef 里的 model（Monaco 支持
  // 同一个 model 被多个编辑器实例挂载），视图状态单独存在 splitViewStatesRef
  useEffect(() => {
    const container = splitContainerRef.current;
    if (!splitPane || !container) {
      // 拆分关闭（或还没挂载容器）：释放第二编辑器，再按需释放被移出主标签的 model
      splitEditorRef.current?.dispose();
      splitEditorRef.current = null;
      if (splitPreviousPathRef.current) {
        splitViewStatesRef.current.delete(splitPreviousPathRef.current);
        splitPreviousPathRef.current = null;
      }
      const pending = pendingSplitDisposeRef.current;
      if (pending) {
        pendingSplitDisposeRef.current = null;
        if (!tabsRef.current.some((tab) => tab.path === pending)) {
          const model = modelsRef.current.get(pending);
          modelsRef.current.delete(pending);
          savedRef.current.delete(pending);
          viewStatesRef.current.delete(pending);
          externalPathsRef.current.delete(pending);
          virtualPathsRef.current.delete(pending);
          externalImageSrcRef.current.delete(pending);
          model?.dispose();
        }
      }
      return;
    }
    const monaco = setupMonaco();
    let editor = splitEditorRef.current;
    if (!editor) {
      editor = monaco.editor.create(container, {
        ...IDE_EDITOR_OPTIONS,
        ...editorOptionsForPrefs(editorPrefsRef.current),
        model: placeholderRef.current,
        theme: ideThemeName(true),
      });
      splitEditorRef.current = editor;
      attachIdeEditorFeatures(editor, { getRoot: () => rootRef.current });
      const importLinksSub = attachIdeImportLinks(editor);
      const contextMenuSub = bindEditorContextMenu(editor);
      const selectionTranslateSub = bindEditorSelectionTranslate(editor);
      splitBookmarkCollectionRef.current = editor.createDecorationsCollection(
        [],
      );
      const bookmarkClickSub = editor.onMouseDown((event) => {
        const { type, position } = event.target;
        if (
          type !== monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN &&
          type !== monaco.editor.MouseTargetType.GUTTER_LINE_NUMBERS
        ) {
          return;
        }
        if (!position) return;
        event.event.preventDefault();
        toggleBookmarkAtLine(editor!, position.lineNumber);
      });
      const splitRenameAction = editor.addAction({
        id: 'nvmd.ide.renameSymbol.split',
        label: 'Rename Symbol',
        keybindings: [monaco.KeyCode.F2],
        run: (target) => startRenameSymbol(target as CodeEditor),
      });
      const splitRefsAction = editor.addAction({
        id: 'nvmd.ide.findReferences.split',
        label: 'Find All References',
        keybindings: [monaco.KeyMod.Shift | monaco.KeyCode.F12],
        run: (target) => startFindReferencesAtCursor(target as CodeEditor),
      });
      editor.onDidDispose(() => {
        bookmarkClickSub.dispose();
        splitRenameAction.dispose();
        splitRefsAction.dispose();
        splitBookmarkCollectionRef.current?.clear();
        splitBookmarkCollectionRef.current = null;
        contextMenuSub.dispose();
        selectionTranslateSub.dispose();
        importLinksSub.dispose();
      });
    }
    if (!editor) return;
    const previous = splitPreviousPathRef.current;
    if (previous && previous !== splitPane.path) {
      const previousModel = modelsRef.current.get(previous);
      if (previousModel && editor.getModel() === previousModel) {
        splitViewStatesRef.current.set(previous, editor.saveViewState());
      }
    }
    splitPreviousPathRef.current = splitPane.path;
    const nextModel =
      modelsRef.current.get(splitPane.path) ?? placeholderRef.current;
    if (!nextModel) return;
    if (editor.getModel() !== nextModel) editor.setModel(nextModel);
    if (nextModel !== placeholderRef.current) {
      const view = splitViewStatesRef.current.get(splitPane.path);
      if (view) editor.restoreViewState(view);
    }
  }, [
    splitPane,
    toggleBookmarkAtLine,
    startRenameSymbol,
    startFindReferencesAtCursor,
  ]);

  // 行书签装饰：按当前挂载的 model 高亮 glyph margin 与滚动条
  useEffect(() => {
    const monaco = setupMonaco();
    const apply = (
      editor: CodeEditor | null,
      collection: MonacoNs.editor.IEditorDecorationsCollection | null,
      path: string | null,
    ) => {
      if (!editor || !collection) return;
      const model = editor.getModel();
      if (!model || model === placeholderRef.current || !path) {
        collection.clear();
        return;
      }
      const lineCount = model.getLineCount();
      const decorations: MonacoNs.editor.IModelDeltaDecoration[] = bookmarks
        .filter((item) => item.path === path && item.line <= lineCount)
        .map((item) => ({
          range: new monaco.Range(item.line, 1, item.line, 1),
          options: {
            isWholeLine: true,
            glyphMarginClassName: 'nvmd-ide-bookmark',
            glyphMarginHoverMessage: {
              value: item.label
                ? `${t('WebIde-Bookmark')} · ${item.label}`
                : t('WebIde-Bookmark'),
            },
            overviewRuler: {
              color: '#f59e0b',
              position: monaco.editor.OverviewRulerLane.Left,
            },
          },
        }));
      collection.set(decorations);
    };
    apply(editorRef.current, bookmarkCollectionRef.current, activePath);
    apply(
      splitEditorRef.current,
      splitBookmarkCollectionRef.current,
      splitPane?.path ?? null,
    );
  }, [bookmarks, activePath, splitPane, sessionTick, t]);

  // 标签页右键菜单打开时：点空白处、按 Esc、窗口失焦或缩放都关闭
  useEffect(() => {
    if (!tabMenu) return;
    const close = () => setTabMenu(null);
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('.nvmd-ide-menu--tab')) {
        return;
      }
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close();
    };
    const onResize = () => close();
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onResize);
    window.addEventListener('blur', onResize);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('blur', onResize);
    };
  }, [tabMenu]);

  // 编辑器右键菜单：点空白处、按 Esc、窗口失焦或缩放都关闭
  useEffect(() => {
    if (!editorMenu) return;
    const close = () => setEditorMenu(null);
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest('.nvmd-ide-menu--editor')
      ) {
        return;
      }
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
    };
  }, [editorMenu]);

  // 右键 / 新建菜单打开时：点空白处、按 Esc、窗口失焦或缩放都关闭
  useEffect(() => {
    if (!menu) return;
    const close = () => {
      setMenu(null);
      setSubmenuOpen(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('.nvmd-ide-menu')) return;
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close();
    };
    const onResize = () => close();
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onResize);
    window.addEventListener('blur', onResize);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('blur', onResize);
    };
  }, [menu]);

  // 新建对话框打开时聚焦输入框并全选默认名
  useEffect(() => {
    if (!prompt) return;
    const input = promptInputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, [prompt]);

  // 行内重命名：聚焦并把选区落在文件名主干上（不含扩展名）
  useEffect(() => {
    if (!inlineEdit) return;
    const input = editInputRef.current;
    if (!input) return;
    input.focus();
    const value = input.value;
    const dot = inlineEdit.isDir ? -1 : value.lastIndexOf('.');
    input.setSelectionRange(0, dot > 0 ? dot : value.length);
  }, [inlineEdit]);

  // 属性对话框按 Esc 关闭
  useEffect(() => {
    if (!propsDialog) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setPropsDialog(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [propsDialog]);

  // 差异 / 历史对话框按 Esc 关闭（冒泡阶段：输入框自己的 Esc 先处理）
  useEffect(() => {
    if (!diffDialog) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setDiffDialog(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [diffDialog]);

  useEffect(() => {
    if (!historyDialog) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setHistoryDialog(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [historyDialog]);

  // 分支下拉：点空白处 / Esc / 窗口失焦或缩放都关闭
  useEffect(() => {
    if (!branchMenu) return;
    const close = () => setBranchMenu(null);
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest('.nvmd-ide-branch-menu')
      ) {
        return;
      }
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
    };
  }, [branchMenu]);

  // 历史对话框「按文件」范围：把输入当项目内相对路径，交给后端 git log -- <path> 过滤
  const historyDialogOpen = historyDialog !== null;
  const historyDialogPath = historyDialog?.path ?? null;
  useEffect(() => {
    if (!historyDialogOpen || historyDialogPath !== null) return;
    if (historyScope !== 'file') return;
    const raw = historyQuery.trim().replace(/\\/g, '/').replace(/^\.\//, '');
    if (!raw) {
      setHistoryFileResult(null);
      return;
    }
    let alive = true;
    setHistoryFileResult({ commits: [], loading: true });
    const timer = window.setTimeout(() => {
      void webIdeGitLog(root, 50, joinPath(root, raw))
        .then((commits) => {
          if (alive) {
            setHistoryFileResult({
              commits: Array.isArray(commits) ? commits : [],
              loading: false,
            });
          }
        })
        .catch(() => {
          if (alive) setHistoryFileResult({ commits: [], loading: false });
        });
    }, 220);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [historyDialogOpen, historyDialogPath, historyScope, historyQuery, root]);

  // 切换搜索面板时自动聚焦输入框，点开 rail 的「搜索」就能直接打字
  useEffect(() => {
    if (activity === 'search') searchInputRef.current?.focus();
  }, [activity]);

  useEffect(() => {
    // 打开项目时把它的 node_modules 里 vue 系列类型声明注入 TS worker（没有就静默跳过）
    void loadProjectTypes(root);
    // 读取 unplugin-auto-import 生成的声明（或按 vite 配置注入 Vue 全局 API 兜底），避免 ref 等误报未定义
    void loadProjectAutoImports(root, refreshIdeVueDiagnostics);
    // 应用项目 tsconfig / jsconfig 的路径别名（@/ 等）
    void loadIdeProjectCompilerOptions(root);
    void refreshGit();
    // 放到下一个微任务再开始：避免在 effect 里同步 setState（顺带让空态先画出来）
    let alive = true;
    void Promise.resolve().then(() => {
      if (alive) void loadDirRef.current(root);
    });
    return () => {
      alive = false;
      setTree({});
      setExpanded(new Set());
      setLoadingDirs(new Set());
    };
  }, [root, refreshGit]);

  // 窗口重新获得焦点时刷新 Git 状态（用户在外部提交 / 改了文件）
  useEffect(() => {
    const onFocus = () => {
      void refreshGit();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshGit]);

  // 文件树按名称过滤（160ms 防抖，只搜文件名）
  useEffect(() => {
    if (activity !== 'explorer') return;
    const query = filter.trim();
    if (!query) {
      setFilterHits([]);
      setFilterLoading(false);
      return;
    }
    setFilterLoading(true);
    let alive = true;
    const timer = window.setTimeout(() => {
      void webIdeSearch(root, query, false)
        .then((hits) => {
          if (alive) setFilterHits(Array.isArray(hits) ? hits : []);
        })
        .catch(() => {
          if (alive) setFilterHits([]);
        })
        .finally(() => {
          if (alive) setFilterLoading(false);
        });
    }, 160);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [activity, filter, root]);

  // 搜索面板：只搜文件内容（文件名搜索在左侧「项目」的过滤框里；替换后靠 searchTick 重跑）
  useEffect(() => {
    if (activity !== 'search') return;
    const query = searchQuery.trim();
    if (!query) {
      setSearchHits([]);
      setSearchLoading(false);
      return;
    }
    setSearchLoading(true);
    let alive = true;
    const timer = window.setTimeout(() => {
      void webIdeSearch(root, query, true, {
        matchCase: searchMatchCase,
        wholeWord: searchWholeWord,
      })
        .then((hits) => {
          if (!alive) return;
          const list = Array.isArray(hits) ? hits : [];
          // 只保留内容命中行，纯文件名命中不属于内容搜索
          setSearchHits(list.filter((hit) => hit.line !== null));
        })
        .catch(() => {
          if (alive) setSearchHits([]);
        })
        .finally(() => {
          if (alive) setSearchLoading(false);
        });
    }, 220);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [
    activity,
    root,
    searchQuery,
    searchMatchCase,
    searchWholeWord,
    searchTick,
  ]);

  // TODO / FIXME 面板：切到该面板（或文件变动 / 手动刷新）时扫描工作区
  useEffect(() => {
    if (activity !== 'todos') return;
    setTodosLoading(true);
    setTodosError(null);
    let alive = true;
    const timer = window.setTimeout(() => {
      void webIdeTodos(root)
        .then((hits) => {
          if (!alive) return;
          setTodos(todoItemsFromHits(Array.isArray(hits) ? hits : []));
        })
        .catch((error: unknown) => {
          if (!alive) return;
          setTodos([]);
          setTodosError(String(error));
        })
        .finally(() => {
          if (alive) setTodosLoading(false);
        });
    }, 120);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [activity, root, todoTick]);

  // Ctrl/Cmd + S：捕获阶段拦下，避免 Monaco 自己的按键绑定重复触发
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        event.key.toLowerCase() === 's'
      ) {
        event.preventDefault();
        event.stopPropagation();
        saveActive();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [saveActive]);

  // Ctrl/Cmd + W：关闭当前标签（与标签右键菜单里标的快捷键一致）
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'w'
      ) {
        const path = activeRef.current;
        if (!path) return;
        event.preventDefault();
        event.stopPropagation();
        closeTab(path);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [closeTab]);

  // 文件树快捷键：F2 行内重命名 / Delete 删除选中 / Esc 清空多选
  // 只在焦点位于侧栏且不是输入框时生效，避免抢走编辑器的按键
  useEffect(() => {
    if (activity !== 'explorer') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (inlineEditRef.current) return;
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      const tag = target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable)
        return;
      if (!target.closest('.nvmd-ide-side')) return;

      if (event.key === 'F2') {
        if (selectedPaths.size !== 1) return;
        const path = Array.from(selectedPaths)[0]!;
        const entry = entryByPath.get(path);
        if (!entry) return;
        event.preventDefault();
        startInlineRename(entry);
      } else if (event.key === 'Delete') {
        if (!selectedPaths.size) return;
        event.preventDefault();
        const targets = multiTargets.length
          ? multiTargets
          : Array.from(selectedPaths)
              .map((path) => entryByPath.get(path))
              .filter((entry): entry is WebIdeEntry => Boolean(entry));
        if (targets.length) void deleteEntries(targets);
      } else if (event.key === 'Escape') {
        if (!selectedPaths.size) return;
        setSelectedPaths(new Set());
        lastSelectedRef.current = null;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const closeMenu = () => {
    setMenu(null);
    setSubmenuOpen(false);
  };

  const openMenuAt = (
    x: number,
    y: number,
    kind: MenuKind,
    target: MenuTarget,
  ) => {
    const multiple =
      kind === 'entry' &&
      target.entry !== null &&
      selectedPaths.size > 1 &&
      selectedPaths.has(target.entry.path);
    const width = kind === 'new' ? 200 : MENU_WIDTH;
    const height =
      kind === 'new'
        ? NEW_ENTRY_TEMPLATES.length * MENU_ROW_HEIGHT + 12
        : kind === 'root'
          ? MENU_ROW_HEIGHT * 13 + 40
          : multiple
            ? MENU_ROW_HEIGHT * 3 + 20
            : MENU_ROW_HEIGHT * 15 + 52;
    // 菜单挂在本组件内、处在 IDE 的层叠上下文里（低于终端停靠区），所以只能摆在
    // IDE 让出终端后自己的可见范围内，否则会被终端面板盖住
    const rootEl = document.querySelector('.nvmd-ide-root');
    let minTop = 8;
    let maxBottom = window.innerHeight - 8;
    let minLeft = 8;
    let maxRight = window.innerWidth - 8;
    if (rootEl) {
      const rect = rootEl.getBoundingClientRect();
      const padBottom =
        Number.parseFloat(getComputedStyle(rootEl).paddingBottom) || 0;
      minTop = Math.max(8, rect.top + 8);
      maxBottom = Math.min(window.innerHeight - 8, rect.bottom - padBottom - 8);
      minLeft = Math.max(8, rect.left + 8);
      maxRight = Math.min(window.innerWidth - 8, rect.right - 8);
    }
    const left = Math.max(minLeft, Math.min(x, maxRight - width));
    const top = Math.max(minTop, Math.min(y, maxBottom - height));
    setMenu({
      x: left,
      y: top,
      kind,
      target,
      bounds: { minTop, maxBottom, minLeft, maxRight },
    });
    setSubmenuOpen(false);
  };

  /** 标签页右键菜单：位置夹在 IDE 可见范围里（菜单挂在 IDE 层叠上下文内） */
  const openTabMenu = (event: ReactMouseEvent, path: string) => {
    event.preventDefault();
    event.stopPropagation();
    closeMenu();
    const width = 236;
    // 5 项关闭 + 复制路径 + 4 项拆分；两处分隔线各占 9px，上下内边距 16px
    const height = MENU_ROW_HEIGHT * 10 + 18 + 16;
    const rootEl = document.querySelector('.nvmd-ide-root');
    let minTop = 8;
    let maxBottom = window.innerHeight - 8;
    let minLeft = 8;
    let maxRight = window.innerWidth - 8;
    if (rootEl) {
      const rect = rootEl.getBoundingClientRect();
      const padBottom =
        Number.parseFloat(getComputedStyle(rootEl).paddingBottom) || 0;
      minTop = Math.max(8, rect.top + 8);
      maxBottom = Math.min(window.innerHeight - 8, rect.bottom - padBottom - 8);
      minLeft = Math.max(8, rect.left + 8);
      maxRight = Math.min(window.innerWidth - 8, rect.right - 8);
    }
    const left = Math.max(minLeft, Math.min(event.clientX, maxRight - width));
    const top = Math.max(minTop, Math.min(event.clientY, maxBottom - height));
    setTabMenu({
      path,
      x: left,
      y: top,
      bounds: { minTop, maxBottom, minLeft, maxRight },
    });
  };

  /** 批量关闭一组标签前确认：其中有未保存的就问一次 */
  const confirmCloseTabs = (paths: string[]) => {
    const list = tabsRef.current;
    const hasDirty = paths.some(
      (path) => list.find((tab) => tab.path === path)?.dirty,
    );
    if (!hasDirty) return true;
    return window.confirm(t('WebIde-Discard-Many-Confirm'));
  };

  const closeTabGroup = (paths: string[]) => {
    if (!paths.length) return;
    if (!confirmCloseTabs(paths)) return;
    const targets = new Set(paths);
    closePaths((path) => targets.has(path));
  };

  const copyTabPath = async (path: string) => {
    try {
      await navigator.clipboard.writeText(path);
      toast.success(t('WebIde-Copied-Path'), { duration: 1400 });
    } catch (error) {
      toast.error(`${t('WebIde-Copy-Path-Failed')}: ${String(error)}`);
    }
  };

  /** 拆分编辑器：向右/向下开第二编辑器组；move=true 时把当前标签移过去 */
  const splitActiveTab = (
    direction: 'row' | 'column',
    move: boolean,
    targetPath?: string,
  ) => {
    const path = targetPath ?? activeRef.current;
    if (!path) return;
    const tab = tabsRef.current.find((item) => item.path === path);
    if (!tab) return;
    // 图片预览标签只有预览视图，不参与编辑器拆分
    if (tab.language === 'image') return;
    const existing = splitRef.current;
    if (
      existing &&
      existing.path !== path &&
      !tabsRef.current.some((item) => item.path === existing.path)
    ) {
      // 之前被移进拆分窗格的文件先放回主标签，避免被新拆分顶掉
      const restored: Tab = {
        path: existing.path,
        name: existing.name,
        language: existing.language,
        dirty: existing.dirty,
        external: existing.external,
      };
      const nextTabs = [...tabsRef.current, restored];
      tabsRef.current = nextTabs;
      setTabs(nextTabs);
    }
    setSplitPane({
      direction,
      path,
      name: tab.name,
      language: tab.language,
      dirty: tab.dirty,
    });
    if (!move) return;
    const list = tabsRef.current;
    const index = list.findIndex((item) => item.path === path);
    if (index < 0) return;
    const nextTabs = list.filter((item) => item.path !== path);
    tabsRef.current = nextTabs;
    setTabs(nextTabs);
    if (activeRef.current !== path) return;
    const nextActive = nextTabs.length
      ? (nextTabs[Math.min(index, nextTabs.length - 1)]?.path ?? null)
      : null;
    const editor = editorRef.current;
    const model = modelsRef.current.get(path);
    const nextModel =
      (nextActive ? modelsRef.current.get(nextActive) : null) ??
      placeholderRef.current;
    if (editor && model && editor.getModel() === model && nextModel) {
      editor.setModel(nextModel);
    }
    activeRef.current = nextActive;
    previousActiveRef.current = null;
    setActivePath(nextActive);
  };

  const closeSplitPane = () => {
    const pane = splitRef.current;
    if (!pane) return;
    pendingSplitDisposeRef.current = pane.path;
    setSplitPane(null);
  };

  /** 拆分窗格独立切换文件：从已打开标签里选，原独占文件放回主标签避免丢失 */
  const switchSplitFile = (path: string) => {
    const pane = splitRef.current;
    if (!pane || pane.path === path) return;
    const tab = tabsRef.current.find((item) => item.path === path);
    if (!tab || tab.language === 'image') return;
    if (!tabsRef.current.some((item) => item.path === pane.path)) {
      const oldModel = modelsRef.current.get(pane.path);
      const restored: Tab = {
        path: pane.path,
        name: pane.name,
        language: pane.language,
        dirty: oldModel
          ? oldModel.getValue() !== (savedRef.current.get(pane.path) ?? '')
          : pane.dirty,
        external: externalPathsRef.current.has(pane.path),
      };
      const nextTabs = [...tabsRef.current, restored];
      tabsRef.current = nextTabs;
      setTabs(nextTabs);
    }
    setSplitPane({
      direction: pane.direction,
      path: tab.path,
      name: tab.name,
      language: tab.language,
      dirty: tab.dirty,
    });
  };

  /** 头部标签拖动排序：把 fromPath 插到 toPath 的前 / 后 */
  const reorderTabs = (
    fromPath: string,
    toPath: string,
    side: 'before' | 'after',
  ) => {
    if (fromPath === toPath) return;
    const list = tabsRef.current;
    const fromIndex = list.findIndex((item) => item.path === fromPath);
    if (fromIndex < 0 || !list.some((item) => item.path === toPath)) return;
    const next = [...list];
    const [moved] = next.splice(fromIndex, 1);
    if (!moved) return;
    let insertAt = next.findIndex((item) => item.path === toPath);
    if (side === 'after') insertAt += 1;
    next.splice(insertAt, 0, moved);
    tabsRef.current = next;
    setTabs(next);
  };

  const startTabDrag = (
    event: ReactDragEvent<HTMLDivElement>,
    path: string,
  ) => {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', path);
    setTabMenu(null);
    const drag: TabDragState = { path, over: null, side: 'before' };
    tabDragRef.current = drag;
    setTabDrag(drag);
  };

  const dragTabOver = (event: ReactDragEvent<HTMLDivElement>, path: string) => {
    const drag = tabDragRef.current;
    if (!drag) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (drag.path === path) {
      if (drag.over !== null) {
        const cleared: TabDragState = { ...drag, over: null };
        tabDragRef.current = cleared;
        setTabDrag(cleared);
      }
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const side: 'before' | 'after' =
      event.clientX < rect.left + rect.width / 2 ? 'before' : 'after';
    if (drag.over === path && drag.side === side) return;
    const next: TabDragState = { ...drag, over: path, side };
    tabDragRef.current = next;
    setTabDrag(next);
  };

  /** 结束拖动：有落点就落位（drop / dragend 都走这里，drop 未触发时由 dragend 兜底）；
      以松手时的指针横坐标相对目标标签中线定前/后，避免最后一刻没触发 dragover 导致落点偏一侧 */
  const finishTabDrag = (
    fromPath: string,
    toPath: string | null,
    clientX?: number,
  ) => {
    const drag = tabDragRef.current;
    let side: 'before' | 'after' = drag?.side ?? 'before';
    tabDragRef.current = null;
    setTabDrag(null);
    if (!toPath || toPath === fromPath) return;
    if (typeof clientX === 'number') {
      const target = Array.from(
        document.querySelectorAll<HTMLElement>('.nvmd-ide-group .nvmd-ide-tab'),
      ).find((el) => el.dataset.path === toPath);
      if (target) {
        const rect = target.getBoundingClientRect();
        side = clientX < rect.left + rect.width / 2 ? 'before' : 'after';
      }
    }
    reorderTabs(fromPath, toPath, side);
  };

  /** 侧栏切换：按功能条上的上下顺序决定内容滑入方向 */
  const switchActivity = (next: ActivityId) => {
    if (next === activity) return;
    const from = ACTIVITIES.findIndex((item) => item.id === activity);
    const to = ACTIVITIES.findIndex((item) => item.id === next);
    setActivityDir(to >= from ? 'down' : 'up');
    setActivity(next);
  };

  /** 拖分隔线调整左侧文件区宽度（最小 50，最大给编辑器留够空间） */
  const startSideResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const now = Date.now();
    if (event.detail >= 2 || now - sideDownAtRef.current < 320) {
      sideDownAtRef.current = 0;
      resetSideWidth();
      return;
    }
    sideDownAtRef.current = now;
    const startX = event.clientX;
    const startWidth = sideWidthRef.current;
    const body = event.currentTarget.parentElement;
    const maxWidth = () =>
      Math.max(
        SIDE_MIN_WIDTH,
        (body?.clientWidth ?? window.innerWidth) - 40 - MAIN_MIN_WIDTH,
      );
    setResizingSide(true);
    const previousSelect = document.body.style.userSelect;
    const previousCursor = document.body.style.cursor;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    const onMove = (move: PointerEvent) => {
      const next = clampSideWidth(
        startWidth + move.clientX - startX,
        maxWidth(),
      );
      sideWidthRef.current = next;
      setSideWidth(next);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      document.body.style.userSelect = previousSelect;
      document.body.style.cursor = previousCursor;
      setResizingSide(false);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const resetSideWidth = () => {
    const body = document.querySelector('.nvmd-ide-body');
    const maxWidth = Math.max(
      SIDE_MIN_WIDTH,
      (body?.clientWidth ?? window.innerWidth) - 40 - MAIN_MIN_WIDTH,
    );
    const next = clampSideWidth(SIDE_DEFAULT_WIDTH, maxWidth);
    sideWidthRef.current = next;
    setSideWidth(next);
  };

  const toggleDir = (entry: WebIdeEntry) => {
    const willExpand = !expanded.has(entry.path);
    setExpanded((previous) => {
      const next = new Set(previous);
      if (willExpand) next.add(entry.path);
      else next.delete(entry.path);
      return next;
    });
    if (willExpand) void loadDir(entry.path);
  };

  const scrollToRow = (path: string) => {
    findTreeRowElement(path)?.scrollIntoView({ block: 'nearest' });
  };

  const refreshTree = () => {
    closeMenu();
    setTree({});
    setExpanded(new Set());
    quickFilesRef.current = null;
    setQuickFiles(null);
    void loadDir(root);
    void refreshGit();
  };

  const collapseAll = () => {
    closeMenu();
    setExpanded(new Set());
  };

  const openFile = async (entry: WebIdeEntry) => {
    setSelectedPaths(new Set([entry.path]));
    lastSelectedRef.current = entry.path;
    const alreadyOpen =
      modelsRef.current.has(entry.path) ||
      tabsRef.current.some((tab) => tab.path === entry.path);
    if (alreadyOpen) {
      setActivePath(entry.path);
      if (sessionRestoredRef.current) pushRecentFile(root, entry.path);
      return;
    }
    // 图片 / SVG：不走文本读取，标签页里直接渲染预览
    if (isImagePath(entry.path)) {
      const language = 'image';
      setTabs((previous) => [
        ...previous,
        { path: entry.path, name: entry.name, language, dirty: false },
      ]);
      setActivePath(entry.path);
      setCursor({ line: 1, column: 1 });
      if (sessionRestoredRef.current) pushRecentFile(root, entry.path);
      return;
    }
    try {
      const content = await webIdeRead(entry.path);
      // 等待期间可能已经被另一个入口打开了
      if (
        modelsRef.current.has(entry.path) ||
        tabsRef.current.some((tab) => tab.path === entry.path)
      ) {
        setActivePath(entry.path);
        return;
      }
      const monaco = setupMonaco();
      const language = languageForPath(entry.path);
      const uri = monaco.Uri.file(entry.path);
      const stale = monaco.editor.getModel(uri);
      if (stale) stale.dispose();
      const model = monaco.editor.createModel(content, language, uri);
      registerIdeModelPath(model, entry.path);
      model.updateOptions({
        tabSize: editorPrefsRef.current.tabSize,
        insertSpaces: true,
      });
      modelsRef.current.set(entry.path, model);
      savedRef.current.set(entry.path, content);
      diskStatRef.current.delete(entry.path);
      attachDirtyTracking(entry.path, model);
      setTabs((previous) => [
        ...previous,
        { path: entry.path, name: entry.name, language, dirty: false },
      ]);
      setActivePath(entry.path);
      setCursor({ line: 1, column: 1 });
      if (sessionRestoredRef.current) pushRecentFile(root, entry.path);
    } catch (error) {
      toast.error(`${t('WebIde-Open-Failed')}: ${String(error)}`);
    }
  };

  /** 激活已有标签（不重复创建）；不存在则返回 false */
  const focusExistingTab = (path: string): boolean => {
    if (!tabsRef.current.some((tab) => tab.path === path)) return false;
    activeRef.current = path;
    setActivePath(path);
    return true;
  };

  /**
   * 把外部拖入的文本文件打开为标签：
   * 桌面端直接绑定真实源路径（保存即写回源文件）；浏览器拖入的 File 没有磁盘路径，
   * virtual=true 仅内存编辑、不落盘。
   */
  const openDroppedTextTab = (
    path: string,
    name: string,
    content: string,
    mime?: string,
    virtual = false,
  ) => {
    if (focusExistingTab(path)) return;
    const monaco = setupMonaco();
    const language = detectDroppedLanguage(name, content, mime);
    const uri = monaco.Uri.file(path);
    const stale = monaco.editor.getModel(uri);
    if (stale) stale.dispose();
    const model = monaco.editor.createModel(content, language, uri);
    registerIdeModelPath(model, path);
    model.updateOptions({
      tabSize: editorPrefsRef.current.tabSize,
      insertSpaces: true,
    });
    modelsRef.current.set(path, model);
    savedRef.current.set(path, content);
    diskStatRef.current.delete(path);
    externalPathsRef.current.add(path);
    if (virtual) virtualPathsRef.current.add(path);
    attachDirtyTracking(path, model);
    const nextTabs: Tab[] = [
      ...tabsRef.current,
      { path, name, language, dirty: false, external: true },
    ];
    tabsRef.current = nextTabs;
    setTabs(nextTabs);
    activeRef.current = path;
    setActivePath(path);
    setCursor({ line: 1, column: 1 });
  };

  /** 把外部拖入的图片打开为标签（src 仅浏览器拖入时提供 data URL） */
  const openDroppedImageTab = (path: string, name: string, src?: string) => {
    if (focusExistingTab(path)) return;
    if (src) externalImageSrcRef.current.set(path, src);
    externalPathsRef.current.add(path);
    if (src) virtualPathsRef.current.add(path);
    const nextTabs: Tab[] = [
      ...tabsRef.current,
      { path, name, language: 'image', dirty: false, external: true },
    ];
    tabsRef.current = nextTabs;
    setTabs(nextTabs);
    activeRef.current = path;
    setActivePath(path);
    setCursor({ line: 1, column: 1 });
  };

  const readFileAsDataUrl = (file: File) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(reader.error ?? new Error('read failed'));
      reader.readAsDataURL(file);
    });

  /** 桌面端原生拖入：项目内文件按普通方式打开，项目外文件直接读写源文件 */
  const openDroppedNativePaths = async (paths: string[]) => {
    const list = paths.filter(Boolean).slice(0, MAX_DROPPED_FILES);
    for (const path of list) {
      try {
        const stat = await webIdeStat(path);
        if (stat.isDir) {
          toast.error(t('WebIde-Temp-Dir-Unsupported'));
          continue;
        }
        if (isSameOrInside(path, root)) {
          await openFile({
            name: baseName(path),
            path,
            isDir: false,
            mtime: stat.mtime,
          });
          continue;
        }
        if (isImagePath(path)) {
          openDroppedImageTab(path, baseName(path));
          continue;
        }
        const content = await webIdeRead(path);
        openDroppedTextTab(path, baseName(path), content);
      } catch (error) {
        toast.error(`${t('WebIde-Temp-Read-Failed')}: ${String(error)}`);
      }
    }
  };

  /** 浏览器预览拖入：File 对象没有磁盘路径，只能内存编辑（virtual，不写盘） */
  const openDroppedBrowserFiles = async (files: File[]) => {
    for (const file of files.slice(0, MAX_DROPPED_FILES)) {
      try {
        const name = file.name || 'dropped.txt';
        const token = `${Date.now().toString(36)}-${(dropSeqRef.current += 1).toString(36)}`;
        const path = buildDroppedTempPath(name, token);
        const imageLike =
          isImagePath(name) || (file.type || '').startsWith('image/');
        if (imageLike) {
          if (file.size > DROPPED_IMAGE_LIMIT) {
            toast.error(t('WebIde-Temp-Too-Large'));
            continue;
          }
          const dataUrl = await readFileAsDataUrl(file);
          openDroppedImageTab(path, name, dataUrl);
          continue;
        }
        if (file.size > DROPPED_TEXT_LIMIT) {
          toast.error(t('WebIde-Temp-Too-Large'));
          continue;
        }
        const content = await file.text();
        if (looksBinaryText(content)) {
          toast.error(t('WebIde-Temp-Binary'));
          continue;
        }
        openDroppedTextTab(path, name, content, file.type, true);
      } catch (error) {
        toast.error(`${t('WebIde-Temp-Read-Failed')}: ${String(error)}`);
      }
    }
  };

  // 原生拖放事件监听（Tauri）：通过 ref 调最新一版打开逻辑
  const openDroppedPathsRef = useRef(openDroppedNativePaths);
  openDroppedPathsRef.current = openDroppedNativePaths;
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let alive = true;
    let unlisten: (() => void) | undefined;
    void (async () => {
      try {
        const { getCurrentWebview } = await import('@tauri-apps/api/webview');
        const off = await getCurrentWebview().onDragDropEvent((event) => {
          if (!alive) return;
          const payload = event.payload;
          if (payload.type === 'enter') {
            setDropActive(true);
          } else if (payload.type === 'over') {
            setDropActive((previous) => (previous ? previous : true));
          } else if (payload.type === 'leave') {
            setDropActive(false);
          } else if (payload.type === 'drop') {
            setDropActive(false);
            if (payload.paths.length) {
              void openDroppedPathsRef.current(payload.paths);
            }
          }
        });
        if (alive) unlisten = off;
        else off();
      } catch {
        // 原生拖放不可用时不影响编辑器其余功能
      }
    })();
    return () => {
      alive = false;
      unlisten?.();
    };
  }, []);

  // 浏览器预览的 HTML5 拖放兜底：只认外部文件，不干扰 IDE 内部标签 / 文件树拖动
  const handleExternalDragEnter = (event: ReactDragEvent<HTMLDivElement>) => {
    if (isTauriRuntime() || !dataTransferHasFiles(event.dataTransfer)) return;
    event.preventDefault();
    dropDepthRef.current += 1;
    setDropActive(true);
  };

  const handleExternalDragOver = (event: ReactDragEvent<HTMLDivElement>) => {
    if (isTauriRuntime() || !dataTransferHasFiles(event.dataTransfer)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };

  const handleExternalDragLeave = (event: ReactDragEvent<HTMLDivElement>) => {
    if (isTauriRuntime() || !dataTransferHasFiles(event.dataTransfer)) return;
    dropDepthRef.current = Math.max(0, dropDepthRef.current - 1);
    if (dropDepthRef.current === 0) setDropActive(false);
  };

  const handleExternalDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    if (isTauriRuntime() || !dataTransferHasFiles(event.dataTransfer)) return;
    event.preventDefault();
    event.stopPropagation();
    dropDepthRef.current = 0;
    setDropActive(false);
    const files = Array.from(event.dataTransfer.files ?? []);
    if (files.length) void openDroppedBrowserFiles(files);
  };

  // 当前激活文件的文本：防抖同步，供预览 / 大纲 / 面包屑使用
  useEffect(() => {
    const model = activePath ? modelsRef.current.get(activePath) : null;
    if (!model) {
      setActiveText('');
      return;
    }
    let timer = 0;
    setActiveText(model.getValue());
    const sub = model.onDidChangeContent(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!model.isDisposed()) setActiveText(model.getValue());
      }, 180);
    });
    return () => {
      window.clearTimeout(timer);
      sub.dispose();
    };
  }, [activePath, activeTab?.path, sessionTick]);

  // 问题面板：已打开 model 的 markers（TS / Vue / 审查）+ 项目扫描的未打开文件
  const refreshProblems = useCallback(() => {
    const monaco = setupMonaco();
    const fromMarkers: IdeProblem[] = [];
    const openPaths = new Set<string>();
    for (const [path, model] of modelsRef.current) {
      if (model.isDisposed()) continue;
      openPaths.add(path);
      const markers = monaco.editor.getModelMarkers({ resource: model.uri });
      for (const marker of markers) {
        let severity: IdeProblem['severity'] | null = null;
        if (marker.severity === monaco.MarkerSeverity.Error) {
          severity = 'error';
        } else if (marker.severity === monaco.MarkerSeverity.Warning) {
          severity = 'warning';
        }
        if (!severity) continue;
        const message = marker.message.trim();
        if (!message) continue;
        fromMarkers.push({
          path,
          line: marker.startLineNumber,
          column: marker.startColumn,
          severity,
          message,
          source: marker.source ?? '',
        });
      }
    }
    const next = mergeIdeProblems(
      fromMarkers,
      reviewProblemsRef.current,
      openPaths,
    );
    setProblems((previous) => {
      if (
        previous.length === next.length &&
        previous.every((item, index) => {
          const other = next[index];
          return (
            other !== undefined &&
            item.path === other.path &&
            item.line === other.line &&
            item.column === other.column &&
            item.severity === other.severity &&
            item.message === other.message &&
            item.source === other.source
          );
        })
      ) {
        return previous;
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const monaco = setupMonaco();
    let timer = 0;
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(refreshProblems, 180);
    };
    const sub = monaco.editor.onDidChangeMarkers(schedule);
    schedule();
    return () => {
      sub.dispose();
      window.clearTimeout(timer);
    };
  }, [refreshProblems]);

  // 标签页打开 / 关闭后模型集合变化，补一次汇总
  useEffect(() => {
    const timer = window.setTimeout(refreshProblems, 60);
    return () => window.clearTimeout(timer);
  }, [tabs, sessionTick, refreshProblems]);

  // 项目代码自动审查：扫描工作区前端文件，结果补充问题面板里的未打开文件
  useEffect(() => {
    if (!pluginPrefs.eslint) {
      reviewRootRef.current = root;
      reviewDirtyRef.current = false;
      reviewProblemsRef.current = [];
      setReviewProblems([]);
      setReviewLoading(false);
      setReviewError(null);
      refreshProblems();
      return;
    }
    if (reviewRootRef.current !== root) {
      reviewRootRef.current = root;
      reviewProblemsRef.current = [];
      setReviewProblems([]);
      refreshProblems();
    }
    reviewDirtyRef.current = false;
    setReviewLoading(true);
    setReviewError(null);
    let alive = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const files = await webIdeReviewFiles(root);
          if (!alive) return;
          const list = Array.isArray(files) ? files : [];
          const next: IdeProblem[] = [];
          let index = 0;
          const worker = async () => {
            while (alive) {
              const current = index;
              index += 1;
              if (current >= list.length) return;
              const file = list[current]!;
              let content: string;
              try {
                content = await webIdeRead(file.path);
              } catch {
                continue;
              }
              if (!alive) return;
              for (const diagnostic of reviewSource(file.path, content)) {
                next.push({
                  path: file.path,
                  line: diagnostic.line,
                  column: diagnostic.column,
                  severity: diagnostic.severity,
                  message: diagnostic.message,
                  source: diagnostic.ruleId
                    ? `review:${diagnostic.ruleId}`
                    : 'review',
                });
              }
            }
          };
          const workerCount = Math.min(4, Math.max(1, list.length));
          await Promise.all(
            Array.from({ length: workerCount }, () => worker()),
          );
          if (!alive) return;
          const sorted = sortIdeProblems(next);
          reviewProblemsRef.current = sorted;
          setReviewProblems(sorted);
          refreshProblems();
        } catch (error) {
          if (alive) setReviewError(String(error));
        } finally {
          if (alive) setReviewLoading(false);
        }
      })();
    }, 350);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [root, pluginPrefs.eslint, reviewTick, refreshProblems]);

  // 文件操作标脏后，进入问题面板时重新扫描（已在面板时 invalidate 会直接触发）
  useEffect(() => {
    if (
      activity !== 'problems' ||
      !pluginPrefs.eslint ||
      !reviewDirtyRef.current
    ) {
      return;
    }
    reviewDirtyRef.current = false;
    setReviewTick((value) => value + 1);
  }, [activity, pluginPrefs.eslint]);

  // 自动保存定时器在卸载时清理
  useEffect(
    () => () => {
      for (const timer of autoSaveTimersRef.current.values()) {
        clearTimeout(timer);
      }
      autoSaveTimersRef.current.clear();
    },
    [],
  );

  // 跨文件跳转（转到定义 / 查看引用等）：Monaco 独立版默认不打开其它 model，
  // 这里交给标签页打开并把光标定位到目标位置
  const openFileRef = useRef(openFile);
  openFileRef.current = openFile;
  useEffect(() => {
    const monaco = setupMonaco();
    setIdeFileOpener(async (path) => {
      const name = path.split(/[\\/]/).filter(Boolean).pop() ?? path;
      await openFileRef.current({ name, path, isDir: false, mtime: 0 });
    });
    const focusTarget = (
      path: string,
      selectionOrPosition?: MonacoNs.IRange | MonacoNs.IPosition,
    ) => {
      const tryApply = (attempt: number) => {
        const editor = editorRef.current;
        const model = modelsRef.current.get(path);
        if (editor && model && editor.getModel() === model) {
          if (selectionOrPosition && 'endLineNumber' in selectionOrPosition) {
            editor.setSelection(selectionOrPosition);
            editor.revealRangeInCenterIfOutsideViewport(selectionOrPosition);
          } else if (selectionOrPosition) {
            const position = {
              lineNumber: selectionOrPosition.lineNumber,
              column: selectionOrPosition.column,
            };
            editor.setPosition(position);
            editor.revealPositionInCenterIfOutsideViewport(position);
          }
          editor.focus();
          return;
        }
        if (attempt < 40) {
          window.requestAnimationFrame(() => tryApply(attempt + 1));
        }
      };
      window.requestAnimationFrame(() => tryApply(0));
    };
    const disposable = monaco.editor.registerEditorOpener({
      async openCodeEditor(_source, resource, selectionOrPosition) {
        if (resource.scheme !== 'file') return false;
        const path = resource.fsPath;
        if (!path) return false;
        const name = path.split(/[\\/]/).filter(Boolean).pop() ?? path;
        await openFileRef.current({ name, path, isDir: false, mtime: 0 });
        focusTarget(path, selectionOrPosition);
        return true;
      },
    });
    return () => {
      setIdeFileOpener(null);
      disposable.dispose();
    };
  }, []);

  // 恢复上次会话：展开目录 + 重新打开标签页并回到上次激活的文件
  useEffect(() => {
    if (sessionRestoredRef.current) return;
    if (!bootSession) {
      sessionRestoredRef.current = true;
      return;
    }
    let cancelled = false;
    void (async () => {
      for (const dir of bootSession.expanded) {
        if (cancelled) return;
        await loadDirRef.current(dir).catch(() => {});
        if (cancelled) return;
        setExpanded((previous) => {
          if (previous.has(dir)) return previous;
          const next = new Set(previous);
          next.add(dir);
          return next;
        });
      }
      for (const path of bootSession.tabs) {
        if (cancelled) return;
        await openFileRef.current({
          name: baseName(path),
          path,
          isDir: false,
          mtime: 0,
        });
      }
      if (cancelled) return;
      if (
        bootSession.active &&
        (modelsRef.current.has(bootSession.active) ||
          isImagePath(bootSession.active))
      ) {
        setActivePath(bootSession.active);
      }
      sessionRestoredRef.current = true;
      setSessionTick((value) => value + 1);
    })();
    return () => {
      cancelled = true;
    };
  }, [bootSession]);

  // 会话与最近文件落盘：标签页 / 激活文件 / 展开目录变化时保存
  useEffect(() => {
    if (!sessionRestoredRef.current) return;
    // 外部拖入的文件不进入会话恢复：重新打开项目时只恢复项目内标签
    const paths = tabs.filter((tab) => !tab.external).map((tab) => tab.path);
    writeSession(root, {
      tabs: paths,
      active: activePath && paths.includes(activePath) ? activePath : null,
      expanded: Array.from(expanded),
    });
  }, [tabs, activePath, expanded, sessionTick, root]);

  useEffect(() => {
    if (
      activePath &&
      sessionRestoredRef.current &&
      !externalPathsRef.current.has(activePath)
    ) {
      pushRecentFile(root, activePath);
    }
  }, [activePath, root]);

  // 新建（可能带子路径）/ 恢复后逐级展开并刷新父目录，让目标条目立刻可见
  const revealChain = async (dir: string, target: string) => {
    const dirs = new Set<string>();
    if (dir) dirs.add(dir);
    for (const item of ancestorsUnderRoot(root, target)) dirs.add(item);
    const expandable = Array.from(dirs).filter((item) => item !== root);
    if (expandable.length) {
      setExpanded((previous) => {
        const next = new Set(previous);
        for (const item of expandable) next.add(item);
        return next;
      });
    }
    if (dirs.size) {
      await Promise.all(Array.from(dirs).map((item) => loadDir(item)));
    }
  };

  // 展开某条路径的所有祖先目录并选中它（过滤命中 / 代码提交面板 / 展开到当前文件）
  const revealPath = async (path: string) => {
    const dirs = ancestorsUnderRoot(root, path);
    if (dirs.length) {
      setExpanded((previous) => {
        const next = new Set(previous);
        for (const item of dirs) next.add(item);
        return next;
      });
      await Promise.all(dirs.map((item) => loadDir(item)));
    }
    setSelectedPaths(new Set([path]));
    lastSelectedRef.current = path;
    window.requestAnimationFrame(() => {
      scrollToRow(path);
    });
  };

  const revealActive = async () => {
    const path = activeRef.current;
    if (!path || externalPathsRef.current.has(path)) return;
    closeMenu();
    if (filter) {
      setFilter('');
      setFilterHits([]);
    }
    if (activity !== 'explorer') setActivity('explorer');
    await revealPath(path);
  };

  const openNewPrompt = (dir: string, template: NewEntryTemplate) => {
    closeMenu();
    setPrompt({ dir, template });
    setPromptValue(template.defaultName);
    setPromptError(null);
  };

  const nameError = (raw: string): string | null => {
    const invalid: EntryNameError | null = validateEntryName(raw);
    if (!invalid) return null;
    return invalid === 'empty'
      ? t('WebIde-Name-Empty')
      : invalid === 'illegal'
        ? t('WebIde-Name-Illegal')
        : t('WebIde-Name-Traversal');
  };

  const submitPrompt = async () => {
    if (!prompt || busy) return;
    const invalidMessage = nameError(promptValue);
    if (invalidMessage) {
      setPromptError(invalidMessage);
      return;
    }
    const name = promptValue.trim().replace(/\\/g, '/');
    setBusy(true);
    setPromptError(null);
    try {
      const full = joinPath(prompt.dir, name);
      if (prompt.template.kind === 'dir') {
        await webIdeMkdir(full);
      } else {
        await webIdeCreate(full, prompt.template.content);
      }
      invalidateWorkspaceSymbols();
      await revealChain(prompt.dir, full);
      setPrompt(null);
      void refreshGit();
      toast.success(t('WebIde-Created', { name }), { duration: 1400 });
      if (prompt.template.kind === 'file') {
        await openFile({
          name: baseName(full),
          path: full,
          isDir: false,
          mtime: 0,
        });
      } else {
        setSelectedPaths(new Set([full]));
        lastSelectedRef.current = full;
        window.requestAnimationFrame(() => {
          scrollToRow(full);
        });
      }
    } catch (error) {
      const message = String(error);
      setPromptError(
        /already exists/i.test(message)
          ? t('WebIde-Error-Exists')
          : `${t('WebIde-Create-Failed')}: ${message}`,
      );
    } finally {
      setBusy(false);
    }
  };

  const startInlineRename = (entry: WebIdeEntry) => {
    closeMenu();
    setInlineEdit({ path: entry.path, isDir: entry.isDir });
    setInlineValue(entry.name);
    setSelectedPaths(new Set([entry.path]));
    lastSelectedRef.current = entry.path;
  };

  const cancelInlineRename = () => {
    setInlineEdit(null);
    inlineEditRef.current = null;
  };

  const refocusEditInput = () => {
    window.requestAnimationFrame(() => {
      const input = editInputRef.current;
      if (!input) return;
      input.focus();
      input.select();
    });
  };

  const commitInlineRename = async (path: string, raw: string) => {
    if (inlineBusyRef.current) return;
    const invalidMessage = nameError(raw);
    if (invalidMessage) {
      toast.error(invalidMessage);
      refocusEditInput();
      return;
    }
    const name = raw.trim().replace(/\\/g, '/');
    const to = joinPath(parentDir(path), name);
    if (to === path) {
      setInlineEdit(null);
      inlineEditRef.current = null;
      return;
    }
    inlineBusyRef.current = true;
    try {
      await webIdeRename(path, to);
      invalidateWorkspaceSymbols();
      applyRename(path, to);
      setInlineEdit(null);
      inlineEditRef.current = null;
      void refreshGit();
      toast.success(t('WebIde-Renamed', { name: baseName(to) }), {
        duration: 1400,
      });
    } catch (error) {
      const message = String(error);
      toast.error(
        /already exists/i.test(message)
          ? t('WebIde-Error-Exists')
          : `${t('WebIde-Rename-Failed')}: ${message}`,
      );
      refocusEditInput();
    } finally {
      inlineBusyRef.current = false;
    }
  };

  // 右键点到多选中的一项时删除全部选中项，否则只删当前这一项
  const deletionTargets = (entry: WebIdeEntry): WebIdeEntry[] => {
    if (multiSelected && selectedPaths.has(entry.path) && multiTargets.length) {
      return multiTargets;
    }
    return [entry];
  };

  const undoDelete = async (removed: { token: string; path: string }[]) => {
    const restored: string[] = [];
    for (const item of removed) {
      try {
        const restoredPath = await webIdeRestore(item.token);
        if (restoredPath) invalidateWorkspaceSymbols();
        restored.push(restoredPath || item.path);
      } catch {
        // 目标位置被占用或回收站条目已过期，跳过
      }
    }
    if (!restored.length) return;
    await Promise.all(
      restored.map((path) => revealChain(parentDir(path) || root, path)),
    );
    const last = restored[restored.length - 1]!;
    setSelectedPaths(new Set([last]));
    lastSelectedRef.current = last;
    void refreshGit();
    window.requestAnimationFrame(() => {
      scrollToRow(last);
    });
    toast.success(
      restored.length === 1
        ? t('WebIde-Undone', { name: baseName(last) })
        : t('WebIde-Undone-Many', { count: restored.length }),
      { duration: 1600 },
    );
  };

  const deleteEntries = async (entries: WebIdeEntry[]) => {
    closeMenu();
    if (!entries.length) return;
    const single = entries.length === 1 ? entries[0]! : null;
    const message = single
      ? t(
          single.isDir
            ? 'WebIde-Delete-Confirm-Dir'
            : 'WebIde-Delete-Confirm-File',
          { name: single.name },
        )
      : t('WebIde-Delete-Confirm-Batch', { count: entries.length });
    if (!window.confirm(message)) return;

    const removed: { token: string; path: string }[] = [];
    let failed = 0;
    let lastError = '';
    for (const entry of entries) {
      try {
        const token = await webIdeDelete(entry.path);
        invalidateWorkspaceSymbols();
        removed.push({ token, path: entry.path });
      } catch (error) {
        failed += 1;
        lastError = String(error);
      }
    }
    if (!removed.length) {
      toast.error(`${t('WebIde-Delete-Failed')}: ${lastError}`);
      return;
    }

    const removedPaths = removed.map((item) => item.path);
    const isRemoved = (path: string) =>
      removedPaths.some((base) => isSameOrInside(path, base));
    closePaths(isRemoved);
    setSelectedPaths((previous) => {
      const next = new Set<string>();
      for (const path of previous) {
        if (!isRemoved(path)) next.add(path);
      }
      return next;
    });
    lastSelectedRef.current = null;
    setExpanded((previous) => {
      const next = new Set<string>();
      for (const dir of previous) {
        if (!isRemoved(dir)) next.add(dir);
      }
      return next;
    });
    setTree((previous) => {
      let next = previous;
      for (const base of removedPaths) next = removeTreeUnder(next, base);
      return next;
    });
    setFileClipboard((previous) => {
      if (!previous) return previous;
      return isRemoved(previous.path) ? null : previous;
    });
    if (inlineEditRef.current && isRemoved(inlineEditRef.current.path)) {
      setInlineEdit(null);
      inlineEditRef.current = null;
    }
    const parents = Array.from(
      new Set(removedPaths.map((path) => parentDir(path)).filter(Boolean)),
    );
    await Promise.all(parents.map((dir) => loadDir(dir)));
    void refreshGit();
    if (failed > 0) {
      toast.error(`${t('WebIde-Delete-Failed')} ×${failed}`);
    }
    const undo = () => {
      void undoDelete(removed);
    };
    if (single) {
      toast.success(t('WebIde-Deleted', { name: single.name }), {
        duration: 8000,
        action: { label: t('WebIde-Undo'), onClick: undo },
      });
    } else {
      toast.success(t('WebIde-Deleted-Many', { count: removed.length }), {
        duration: 8000,
        action: { label: t('WebIde-Undo'), onClick: undo },
      });
    }
  };

  const copyEntry = (entry: WebIdeEntry) => {
    closeMenu();
    setFileClipboard({
      path: entry.path,
      name: entry.name,
      isDir: entry.isDir,
    });
    toast.success(t('WebIde-Copied', { name: entry.name }), { duration: 1800 });
  };

  const pasteInto = async (dir: string) => {
    closeMenu();
    const clip = fileClipboard;
    if (!clip) return;
    if (clip.isDir && isSameOrInside(dir, clip.path)) {
      toast.error(t('WebIde-Copy-Folder-Into-Self'));
      return;
    }
    try {
      const created = await webIdeCopy(clip.path, dir, undefined);
      invalidateWorkspaceSymbols();
      await revealChain(parentDir(created) || root, created);
      void refreshGit();
      setSelectedPaths(new Set([created]));
      lastSelectedRef.current = created;
      window.requestAnimationFrame(() => {
        scrollToRow(created);
      });
      toast.success(t('WebIde-Pasted', { name: baseName(created) }), {
        duration: 1400,
      });
    } catch (error) {
      const message = String(error);
      if (/cannot copy a folder into itself/i.test(message)) {
        toast.error(t('WebIde-Copy-Folder-Into-Self'));
      } else {
        toast.error(`${t('WebIde-Paste-Failed')}: ${message}`);
      }
    }
  };

  const duplicateEntry = async (entry: WebIdeEntry) => {
    closeMenu();
    try {
      const created = await webIdeCopy(
        entry.path,
        parentDir(entry.path) || root,
        duplicateName(entry.name),
      );
      invalidateWorkspaceSymbols();
      await revealChain(parentDir(created) || root, created);
      void refreshGit();
      setSelectedPaths(new Set([created]));
      lastSelectedRef.current = created;
      window.requestAnimationFrame(() => {
        scrollToRow(created);
      });
      toast.success(t('WebIde-Duplicated', { name: baseName(created) }), {
        duration: 1400,
      });
    } catch (error) {
      const message = String(error);
      if (/cannot copy a folder into itself/i.test(message)) {
        toast.error(t('WebIde-Copy-Folder-Into-Self'));
      } else {
        toast.error(`${t('WebIde-Duplicate-Failed')}: ${message}`);
      }
    }
  };

  const copyText = async (value: string, successMessage: string) => {
    closeMenu();
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('clipboard unavailable');
      }
      await navigator.clipboard.writeText(value);
      toast.success(successMessage, { duration: 1400 });
    } catch (error) {
      toast.error(`${t('WebIde-Copy-Path-Failed')}: ${String(error)}`);
    }
  };

  const revealEntry = async (entry: WebIdeEntry | null) => {
    closeMenu();
    try {
      await webIdeReveal(entry ? entry.path : root);
    } catch (error) {
      toast.error(`${t('WebIde-Reveal-Failed')}: ${String(error)}`);
    }
  };

  const openTerminalAt = async (dir: string) => {
    closeMenu();
    try {
      await webIdeOpenTerminal(dir);
    } catch (error) {
      toast.error(`${t('WebIde-Open-Terminal-Failed')}: ${String(error)}`);
    }
  };

  const openProperties = async (entry: WebIdeEntry) => {
    closeMenu();
    setPropsDialog({ entry, loading: true, stat: null, error: null });
    try {
      const stat = await webIdeStat(entry.path);
      setPropsDialog((previous) =>
        previous && previous.entry.path === entry.path
          ? { ...previous, loading: false, stat }
          : previous,
      );
    } catch (error) {
      setPropsDialog((previous) =>
        previous && previous.entry.path === entry.path
          ? {
              ...previous,
              loading: false,
              error: `${t('WebIde-Stat-Failed')}: ${String(error)}`,
            }
          : previous,
      );
    }
  };

  const changeSortMode = (mode: SortMode) => {
    closeMenu();
    if (mode === sortMode) return;
    setSortMode(mode);
    writeExplorerPrefs({ sortMode: mode, showIgnored });
    setTree((previous) => {
      const next: Record<string, WebIdeEntry[]> = {};
      for (const [dir, entries] of Object.entries(previous)) {
        next[dir] = sortIdeEntries(entries, mode);
      }
      return next;
    });
  };

  const toggleShowIgnored = () => {
    closeMenu();
    const next = !showIgnored;
    setShowIgnored(next);
    writeExplorerPrefs({ sortMode, showIgnored: next });
    setTree({});
    setExpanded(new Set());
    setSelectedPaths(new Set());
    lastSelectedRef.current = null;
    void loadDir(root, next);
  };

  const updateEditorPrefs = <K extends keyof EditorPrefs>(
    key: K,
    value: EditorPrefs[K],
  ) => {
    setEditorPrefs((previous) => {
      const next = normalizeEditorPrefs({ ...previous, [key]: value });
      const unchanged = (Object.keys(next) as (keyof EditorPrefs)[]).every(
        (field) => next[field] === previous[field],
      );
      return unchanged ? previous : next;
    });
  };

  // 内置片段能力开关变化后同步已注册的自定义片段补全
  useEffect(() => {
    refreshIdeCustomSnippets(pluginPrefs.snippets);
  }, [pluginPrefs.snippets]);

  const updatePluginPref = (id: IdePluginId, enabled: boolean) => {
    setPluginPrefs((previous) =>
      previous[id] === enabled ? previous : { ...previous, [id]: enabled },
    );
  };

  const persistCustomPlugins = (next: IdeCustomPlugin[]): boolean => {
    if (!writeCustomPlugins(next)) {
      toast.error(t('WebIde-Plugins-Save-Failed'), { duration: 2600 });
      return false;
    }
    setCustomPlugins(next);
    refreshIdeCustomSnippets(pluginPrefs.snippets);
    return true;
  };

  const toggleCustomPlugin = (id: string) => {
    persistCustomPlugins(
      customPlugins.map((plugin) =>
        plugin.id === id ? { ...plugin, enabled: !plugin.enabled } : plugin,
      ),
    );
  };

  const removeCustomPlugin = (id: string) => {
    const target = customPlugins.find((plugin) => plugin.id === id);
    if (!target) return;
    if (
      !persistCustomPlugins(customPlugins.filter((plugin) => plugin.id !== id))
    )
      return;
    toast(t('WebIde-Plugins-Custom-Removed', { name: target.name }), {
      duration: 1600,
    });
  };

  /** 触发浏览器下载一份 JSON 文本（模板 / 导出的插件清单） */
  const downloadCustomPluginFile = (fileName: string, content: string) => {
    const blob = new Blob([content], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownloadPluginTemplate = () => {
    downloadCustomPluginFile(
      'nvmd-plugin-template.nvmd-plugin',
      buildCustomPluginTemplate(),
    );
    toast.success(t('WebIde-Plugins-Custom-Template-Done'), { duration: 1600 });
  };

  const handleExportCustomPlugin = (plugin: IdeCustomPlugin) => {
    const base =
      plugin.name
        .replace(/[\\/:*?"<>|\s]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || 'plugin';
    downloadCustomPluginFile(
      `${base}.nvmd-plugin`,
      serializeCustomPlugin(plugin),
    );
    toast.success(t('WebIde-Plugins-Custom-Exported', { name: plugin.name }), {
      duration: 1600,
    });
  };

  const handleCustomPluginUpload = async (file: File) => {
    if (file.size > IDE_CUSTOM_PLUGIN_FILE_LIMIT) {
      toast.error(t('WebIde-Plugins-Upload-Err-Size'), { duration: 2600 });
      return;
    }
    try {
      const parsed = parseCustomPluginsText(await file.text(), {
        fileName: file.name,
      });
      if (!parsed.ok) {
        toast.error(t(CUSTOM_PLUGIN_ERROR_KEYS[parsed.error]), {
          duration: 2600,
        });
        return;
      }
      const merged = mergeCustomPlugins(readCustomPlugins(), parsed.plugins);
      if (!merged.ok) {
        toast.error(t(CUSTOM_PLUGIN_ERROR_KEYS[merged.error]), {
          duration: 2600,
        });
        return;
      }
      if (!persistCustomPlugins(merged.plugins)) return;
      const snippetCount = merged.added.reduce(
        (sum, plugin) => sum + plugin.snippets.length,
        0,
      );
      toast.success(
        t('WebIde-Plugins-Upload-Done', {
          name: merged.added.map((plugin) => plugin.name).join('、'),
          snippets: snippetCount,
        }),
        { duration: 2200 },
      );
    } catch (error) {
      toast.error(`${t('WebIde-Plugins-Upload-Failed')}: ${String(error)}`);
    }
  };

  const resetEditorPrefs = () => {
    setEditorPrefs({ ...DEFAULT_EDITOR_PREFS });
    toast.success(t('WebIde-Settings-Reset-Done'), { duration: 1400 });
  };

  const resetPluginPrefs = () => {
    setPluginPrefs({ ...DEFAULT_IDE_PLUGIN_PREFS });
    toast.success(t('WebIde-Plugins-Reset-Done'), { duration: 1400 });
  };

  // 流光动画开关：根节点挂 is-flow 时 CSS 才播流动 / 扫光（默认关闭，只留静态渐变）
  useEffect(() => {
    const rootEl = document.querySelector('.nvmd-ide-root');
    if (!rootEl) return;
    rootEl.classList.toggle('is-flow', editorPrefs.flowAnimation);
  }, [editorPrefs.flowAnimation]);

  // 窗口失焦 / 隐藏时挂 is-idle：暂停全部 CSS 动画，多个开发窗口不会一起空转烧 CPU
  useEffect(() => {
    const rootEl = document.querySelector('.nvmd-ide-root');
    if (!rootEl) return;
    const sync = () => {
      const idle =
        document.visibilityState === 'hidden' || !document.hasFocus();
      rootEl.classList.toggle('is-idle', idle);
    };
    sync();
    window.addEventListener('focus', sync);
    window.addEventListener('blur', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.removeEventListener('focus', sync);
      window.removeEventListener('blur', sync);
      document.removeEventListener('visibilitychange', sync);
      rootEl.classList.remove('is-idle');
    };
  }, []);

  // 实时预览开关：Markdown 手动关掉后记下路径，这次会话内不再自动弹出
  const togglePreview = () => {
    const path = activeTab?.path;
    setPreviewOpen((value) => {
      const next = !value;
      if (path && activeTab?.language === 'markdown') {
        if (next) previewDismissedRef.current.delete(path);
        else previewDismissedRef.current.add(path);
      }
      return next;
    });
  };

  const closePreview = () => {
    if (activeTab?.path && activeTab.language === 'markdown') {
      previewDismissedRef.current.add(activeTab.path);
    }
    setPreviewOpen(false);
  };

  // 单击：普通点击选中（目录切换展开、文件打开）；Ctrl/Cmd 切换选中；Shift 连选
  const handleSelectEntry = (event: ReactMouseEvent, entry: WebIdeEntry) => {
    if (event.shiftKey) {
      const order = flattenVisibleEntries(tree[root], tree, expanded);
      const anchor = lastSelectedRef.current ?? entry.path;
      const from = order.findIndex((item) => item.path === anchor);
      const to = order.findIndex((item) => item.path === entry.path);
      if (from >= 0 && to >= 0) {
        const start = Math.min(from, to);
        const end = Math.max(from, to);
        const next = new Set<string>();
        for (let index = start; index <= end; index += 1) {
          next.add(order[index]!.path);
        }
        setSelectedPaths(next);
        return;
      }
    }
    if (event.ctrlKey || event.metaKey) {
      setSelectedPaths((previous) => {
        const next = new Set(previous);
        if (next.has(entry.path)) next.delete(entry.path);
        else next.add(entry.path);
        return next;
      });
      lastSelectedRef.current = entry.path;
      return;
    }
    lastSelectedRef.current = entry.path;
    setSelectedPaths(new Set([entry.path]));
    if (entry.isDir) toggleDir(entry);
    else void openFile(entry);
  };

  const activateEntry = (entry: WebIdeEntry) => {
    if (entry.isDir) toggleDir(entry);
    else void openFile(entry);
  };

  const handleContextEntry = (event: ReactMouseEvent, entry: WebIdeEntry) => {
    event.preventDefault();
    event.stopPropagation();
    // 右键点到未选中的条目就改成只选它；点在多选里保留整组选中
    if (!selectedPaths.has(entry.path)) {
      setSelectedPaths(new Set([entry.path]));
      lastSelectedRef.current = entry.path;
    }
    const dir = entry.isDir ? entry.path : parentDir(entry.path) || root;
    openMenuAt(event.clientX, event.clientY, 'entry', { dir, entry });
  };

  const handleContextRoot = (event: ReactMouseEvent) => {
    event.preventDefault();
    setSelectedPaths(new Set());
    lastSelectedRef.current = null;
    openMenuAt(event.clientX, event.clientY, 'root', {
      dir: root,
      entry: null,
    });
  };

  const handleRowAction = (action: RowAction, entry: WebIdeEntry) => {
    if (action === 'new-file') {
      openNewPrompt(
        entry.isDir ? entry.path : parentDir(entry.path) || root,
        BLANK_FILE_TEMPLATE,
      );
    } else if (action === 'rename') {
      startInlineRename(entry);
    } else {
      // 行悬停的删除按钮只删这一行；多选后批量删除走右键菜单 / Delete 键
      void deleteEntries([entry]);
    }
  };

  const handleDragStartRow = (event: ReactDragEvent, entry: WebIdeEntry) => {
    if (inlineEditRef.current) {
      event.preventDefault();
      return;
    }
    const paths =
      selectedPaths.has(entry.path) && selectedPaths.size > 1
        ? Array.from(selectedPaths)
        : [entry.path];
    dragPathsRef.current = paths;
    setDragPaths(paths);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', entry.path);
  };

  const handleDragEndRow = () => {
    dragPathsRef.current = [];
    setDragPaths([]);
    setDragOverDir(null);
  };

  const canDropInto = (targetDir: string) => {
    const paths = dragPathsRef.current;
    if (!paths.length) return false;
    return paths.every((path) => {
      const dragged = entryByPath.get(path);
      return dragged
        ? canMoveEntryToDir(path, dragged.isDir, targetDir)
        : false;
    });
  };

  const handleDragOverDir = (event: ReactDragEvent, entry: WebIdeEntry) => {
    if (!entry.isDir || !canDropInto(entry.path)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';
    if (dragOverDir !== entry.path) setDragOverDir(entry.path);
  };

  const handleDragLeaveDir = (event: ReactDragEvent, entry: WebIdeEntry) => {
    if (dragOverDir !== entry.path) return;
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    setDragOverDir(null);
  };

  const handleDragOverRoot = (event: ReactDragEvent) => {
    if (!canDropInto(root)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  };

  const handleDropDir = async (event: ReactDragEvent, targetDir: string) => {
    event.preventDefault();
    event.stopPropagation();
    const paths = dragPathsRef.current;
    dragPathsRef.current = [];
    setDragPaths([]);
    setDragOverDir(null);
    if (!paths.length) return;
    const movable: { path: string; name: string }[] = [];
    for (const path of paths) {
      const dragged = entryByPath.get(path);
      if (!dragged) continue;
      if (!canMoveEntryToDir(path, dragged.isDir, targetDir)) continue;
      movable.push({ path, name: dragged.name });
    }
    if (!movable.length) return;
    let moved = 0;
    let failed = 0;
    for (const item of movable) {
      const to = joinPath(targetDir, item.name);
      try {
        await webIdeRename(item.path, to);
        invalidateWorkspaceSymbols();
        applyRename(item.path, to);
        moved += 1;
      } catch {
        failed += 1;
      }
    }
    if (moved > 0) {
      void refreshGit();
      toast.success(t('WebIde-Moved', { count: moved }), { duration: 1400 });
    }
    if (failed > 0) toast.error(t('WebIde-Move-Failed'));
  };

  const pickFilterHit = async (hit: WebIdeSearchHit) => {
    setFilter('');
    setFilterHits([]);
    if (hit.isDir) {
      await revealPath(hit.path);
      return;
    }
    await openFile(hit);
  };

  const openHit = async (hit: WebIdeSearchHit) => {
    if (hit.isDir) {
      setSearchQuery('');
      setSearchHits([]);
      setActivity('explorer');
      await revealPath(hit.path);
      return;
    }
    setSearchQuery('');
    setSearchHits([]);
    await openFile(hit);
    if (hit.line !== null) {
      const line = hit.line;
      window.setTimeout(() => {
        const editor = editorRef.current;
        if (!editor) return;
        const model = editor.getModel();
        const clamped = model
          ? Math.min(Math.max(1, line), model.getLineCount())
          : line;
        editor.setPosition({ lineNumber: clamped, column: 1 });
        editor.revealLineInCenter(clamped);
        editor.focus();
      }, 150);
    }
  };

  /** 替换结果写盘，并同步已经打开的 Monaco model 与脏标记（打开的文件以内存内容为准） */
  const commitReplacedText = async (path: string, nextText: string) => {
    await webIdeWrite(path, nextText);
    invalidateWorkspaceSymbols();
    const model = modelsRef.current.get(path);
    if (model) {
      savedRef.current.set(path, nextText);
      if (model.getValue() !== nextText) {
        model.pushEditOperations(
          [],
          [{ range: model.getFullModelRange(), text: nextText }],
          () => null,
        );
      }
    }
    setTabs((previous) =>
      previous.map((tab) =>
        tab.path === path && tab.dirty ? { ...tab, dirty: false } : tab,
      ),
    );
    setSplitPane((previous) =>
      previous && previous.path === path && previous.dirty
        ? { ...previous, dirty: false }
        : previous,
    );
  };

  /** 单条内容命中「替换」：只替换该行第一处匹配 */
  const replaceHit = async (hit: WebIdeSearchHit) => {
    const query = searchQuery.trim();
    if (!query || hit.line === null || hit.isDir || replaceBusy) return;
    setReplaceBusy(true);
    try {
      const model = modelsRef.current.get(hit.path);
      const text = model ? model.getValue() : await webIdeRead(hit.path);
      const result = replaceFirstInLine(text, hit.line, query, replaceValue, {
        caseSensitive: searchMatchCase,
        wholeWord: searchWholeWord,
      });
      if (!result.count) {
        toast(t('WebIde-Replace-None'), { duration: 1400 });
        return;
      }
      await commitReplacedText(hit.path, result.text);
      setSearchTick((value) => value + 1);
      void refreshGit();
      toast.success(t('WebIde-Replace-Done', { count: result.count }), {
        duration: 1400,
      });
    } catch (error) {
      toast.error(`${t('WebIde-Replace-Failed')}: ${String(error)}`);
    } finally {
      setReplaceBusy(false);
    }
  };

  /** 全部替换：对当前内容命中涉及的文件，替换文件内所有匹配 */
  const replaceAllHits = async () => {
    const query = searchQuery.trim();
    if (!query || replaceBusy) return;
    const files = Array.from(
      new Set(
        searchHits
          .filter((hit) => !hit.isDir && hit.line !== null)
          .map((hit) => hit.path),
      ),
    );
    if (!files.length) {
      toast(t('WebIde-Replace-None'), { duration: 1400 });
      return;
    }
    setReplaceBusy(true);
    let total = 0;
    let changedFiles = 0;
    let failed = 0;
    for (const path of files) {
      try {
        const model = modelsRef.current.get(path);
        const text = model ? model.getValue() : await webIdeRead(path);
        const result = replaceAllMatches(text, query, replaceValue, {
          caseSensitive: searchMatchCase,
          wholeWord: searchWholeWord,
        });
        if (!result.count) continue;
        await commitReplacedText(path, result.text);
        total += result.count;
        changedFiles += 1;
      } catch {
        failed += 1;
      }
    }
    setReplaceBusy(false);
    setSearchTick((value) => value + 1);
    if (total > 0) {
      void refreshGit();
      toast.success(
        t('WebIde-Replace-All-Done', { count: total, files: changedFiles }),
        { duration: 1600 },
      );
    } else if (failed > 0) {
      toast.error(t('WebIde-Replace-Failed'));
    } else {
      toast(t('WebIde-Replace-None'), { duration: 1400 });
    }
  };

  const openGitEntry = async (item: WebIdeGitEntry) => {
    const entry = entryByPath.get(item.path);
    if (entry?.isDir) {
      setActivity('explorer');
      await revealPath(entry.path);
      return;
    }
    await openFile(
      entry ?? {
        name: baseName(item.path),
        path: item.path,
        isDir: false,
        mtime: 0,
      },
    );
  };

  // 回滚 / 切分支 / 拉取后把已打开标签的内容同步成磁盘最新（文件已不存在则直接关标签）
  const reloadModelFromDisk = async (path: string) => {
    const model = modelsRef.current.get(path);
    if (!model) return;
    try {
      const content = await webIdeRead(path);
      savedRef.current.set(path, content);
      if (model.getValue() !== content) model.setValue(content);
      setTabs((previous) => {
        if (!previous.some((tab) => tab.path === path && tab.dirty)) {
          return previous;
        }
        return previous.map((tab) =>
          tab.path === path ? { ...tab, dirty: false } : tab,
        );
      });
    } catch {
      closePaths((target) => target === path);
    }
  };

  // 切分支 / 拉取后工作区文件可能整体变化：重新拉取已加载目录并刷新未修改的已打开文件
  const resyncWorkspace = async () => {
    const dirs = Object.keys(tree);
    await Promise.all(dirs.map((dir) => loadDir(dir, undefined, true)));
    for (const tab of tabsRef.current) {
      if (!tab.dirty && !virtualPathsRef.current.has(tab.path)) {
        await reloadModelFromDisk(tab.path);
      }
    }
  };

  const toggleGitSelected = (path: string) => {
    setGitSelected((previous) => {
      const next = new Set(previous);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const toggleAllGitSelected = () => {
    setGitSelected((previous) => {
      const every =
        git.entries.length > 0 &&
        git.entries.every((item) => previous.has(item.path));
      return every
        ? new Set<string>()
        : new Set(git.entries.map((item) => item.path));
    });
  };

  const openGitDiff = async (item: WebIdeGitEntry) => {
    const name = baseName(item.path);
    setDiffDialog({
      path: item.path,
      name,
      loading: true,
      diff: '',
      error: null,
    });
    try {
      const diff = await webIdeGitDiff(root, item.path);
      setDiffDialog((previous) =>
        previous && previous.path === item.path
          ? {
              ...previous,
              loading: false,
              diff: typeof diff === 'string' ? diff : '',
            }
          : previous,
      );
    } catch (error) {
      setDiffDialog((previous) =>
        previous && previous.path === item.path
          ? {
              ...previous,
              loading: false,
              error: `${t('WebIde-Git-Diff-Failed')}: ${String(error)}`,
            }
          : previous,
      );
    }
  };

  const discardGitPaths = async (paths: string[]) => {
    if (!paths.length || gitBusy) return;
    const message =
      paths.length === 1
        ? t('WebIde-Git-Discard-Confirm', { name: baseName(paths[0]!) })
        : t('WebIde-Git-Discard-Confirm-Many', { count: paths.length });
    if (!window.confirm(message)) return;
    setGitBusy(true);
    try {
      await webIdeGitDiscard(root, paths);
    } catch (error) {
      setGitBusy(false);
      toast.error(`${t('WebIde-Git-Discard-Failed')}: ${String(error)}`);
      return;
    }
    try {
      // 未跟踪 / 已暂存新增的文件会被直接删掉；其余是恢复成 HEAD 的内容
      const removedPaths = paths.filter((path) => {
        const status = gitByPath.get(path);
        return status === 'U' || status === 'A';
      });
      if (removedPaths.length) {
        const isRemoved = (path: string) =>
          removedPaths.some((base) => isSameOrInside(path, base));
        closePaths(isRemoved);
      }
      for (const path of paths) {
        if (!removedPaths.includes(path)) await reloadModelFromDisk(path);
      }
      setDiffDialog((previous) =>
        previous && paths.includes(previous.path) ? null : previous,
      );
      const dirs = new Set<string>();
      for (const path of paths) {
        const parent = parentDir(path) || root;
        if (
          parent === root ||
          Object.prototype.hasOwnProperty.call(tree, parent)
        ) {
          dirs.add(parent);
        }
      }
      await Promise.all(
        Array.from(dirs).map((dir) => loadDir(dir, undefined, true)),
      );
      await refreshGit();
      if (paths.length === 1) {
        toast.success(t('WebIde-Git-Discarded', { name: baseName(paths[0]!) }));
      } else {
        toast.success(t('WebIde-Git-Discarded-Many', { count: paths.length }));
      }
    } finally {
      setGitBusy(false);
    }
  };

  /** 真正执行提交（可附带推送）：已通过提交前检查或用户确认「仍然提交」后调用 */
  const performGitCommit = async (push: boolean) => {
    if (gitBusy) return;
    const message = commitMessage.trim();
    const paths = gitSelectedPaths;
    setGitBusy(true);
    try {
      const result = await webIdeGitCommit(root, message, paths, amend, push);
      toast.success(t('WebIde-Git-Committed', { hash: result?.hash ?? '' }), {
        duration: 2000,
      });
      if (result?.pushError) {
        toast.error(`${t('WebIde-Git-Push-Failed')}: ${result.pushError}`);
      } else if (push) {
        toast.success(t('WebIde-Git-Push-Done'));
      }
      setCommitMessage('');
      setAmend(false);
      await refreshGit();
    } catch (error) {
      toast.error(`${t('WebIde-Git-Commit-Failed')}: ${String(error)}`);
    } finally {
      setGitBusy(false);
    }
  };

  const runGitCommit = async (push: boolean) => {
    if (gitBusy) return;
    const message = commitMessage.trim();
    if (!message) {
      toast.error(t('WebIde-Git-Message-Required'));
      return;
    }
    const paths = gitSelectedPaths;
    if (!paths.length && !amend) {
      toast.error(t('WebIde-Git-No-Selection'));
      return;
    }
    // 提交前先 fetch 比对：远端新提交是否改到了本地也改过的文件、本地是否落后远端
    setGitBusy(true);
    let check: WebIdeGitConflictCheck | null = null;
    try {
      check = await webIdeGitCheckConflicts(root);
    } catch (error) {
      // 检查本身失败（旧内核 / 非仓库等）不拦提交，只提示
      toast.error(`${t('WebIde-Git-Check-Failed')}: ${String(error)}`);
    } finally {
      setGitBusy(false);
    }
    if (check && check.available) {
      const offline = Boolean(check.upstream) && !check.fetched;
      if (check.conflicts.length > 0 || check.behind > 0 || offline) {
        setCommitCheck({ check, push });
        return;
      }
    }
    await performGitCommit(push);
  };

  const runGitSync = async (kind: 'pull' | 'push') => {
    if (gitBusy) return;
    setGitBusy(true);
    try {
      if (kind === 'pull') {
        await webIdeGitPull(root);
        toast.success(t('WebIde-Git-Pull-Done'));
      } else {
        await webIdeGitPush(root);
        toast.success(t('WebIde-Git-Push-Done'));
      }
      await refreshGit();
      if (kind === 'pull') await resyncWorkspace();
    } catch (error) {
      toast.error(
        `${t(
          kind === 'pull' ? 'WebIde-Git-Pull-Failed' : 'WebIde-Git-Push-Failed',
        )}: ${String(error)}`,
      );
    } finally {
      setGitBusy(false);
    }
  };

  const openBranchMenu = (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (!git.available || gitBusy) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const rootEl = document.querySelector('.nvmd-ide-root');
    let minTop = 8;
    let maxBottom = window.innerHeight - 8;
    let minLeft = 8;
    let maxRight = window.innerWidth - 8;
    if (rootEl) {
      const box = rootEl.getBoundingClientRect();
      const padBottom =
        Number.parseFloat(getComputedStyle(rootEl).paddingBottom) || 0;
      minTop = Math.max(8, box.top + 8);
      maxBottom = Math.min(window.innerHeight - 8, box.bottom - padBottom - 8);
      minLeft = Math.max(8, box.left + 8);
      maxRight = Math.min(window.innerWidth - 8, box.right - 8);
    }
    const width = 232;
    const x = Math.max(minLeft, Math.min(rect.left, maxRight - width));
    const y = Math.max(minTop, Math.min(rect.bottom + 6, maxBottom - 240));
    setNewBranchName('');
    setBranchMenu({ x, y, loading: true, error: null, branches: [] });
    void webIdeGitBranches(root)
      .then((result) => {
        setBranchMenu((previous) =>
          previous
            ? {
                ...previous,
                loading: false,
                branches:
                  result && Array.isArray(result.branches)
                    ? result.branches
                    : [],
              }
            : previous,
        );
      })
      .catch((error) => {
        setBranchMenu((previous) =>
          previous
            ? { ...previous, loading: false, error: String(error) }
            : previous,
        );
      });
  };

  const switchBranch = async (branch: string) => {
    if (gitBusy) return;
    setBranchMenu(null);
    if (branch === git.branch) return;
    setGitBusy(true);
    try {
      await webIdeGitCheckout(root, branch);
      toast.success(t('WebIde-Git-Branch-Checked-Out', { name: branch }));
      await refreshGit();
      await resyncWorkspace();
    } catch (error) {
      toast.error(
        `${t('WebIde-Git-Branch-Checkout-Failed')}: ${String(error)}`,
      );
    } finally {
      setGitBusy(false);
    }
  };

  const createBranch = async () => {
    if (gitBusy) return;
    const name = newBranchName.trim();
    if (!name) {
      toast.error(t('WebIde-Git-Branch-Name-Required'));
      return;
    }
    setGitBusy(true);
    try {
      await webIdeGitBranchCreate(root, name, true);
      setBranchMenu(null);
      setNewBranchName('');
      toast.success(t('WebIde-Git-Branch-Created', { name }));
      await refreshGit();
      await resyncWorkspace();
    } catch (error) {
      toast.error(`${t('WebIde-Git-Branch-Create-Failed')}: ${String(error)}`);
    } finally {
      setGitBusy(false);
    }
  };

  const openHistory = async (path: string | null) => {
    const name = path ? baseName(path) : '';
    setHistoryQuery('');
    setHistoryScope('message');
    setHistoryFileResult(null);
    setHistoryDialog({ path, name, loading: true, commits: [], error: null });
    try {
      const commits = await webIdeGitLog(root, 50, path ?? undefined);
      setHistoryDialog((previous) =>
        previous && previous.path === path
          ? {
              ...previous,
              loading: false,
              commits: Array.isArray(commits) ? commits : [],
            }
          : previous,
      );
    } catch (error) {
      setHistoryDialog((previous) =>
        previous && previous.path === path
          ? {
              ...previous,
              loading: false,
              error: `${t('WebIde-Git-History-Failed')}: ${String(error)}`,
            }
          : previous,
      );
    }
  };

  // ---------- 命令面板 / 快速打开 / 查找替换 / 预览 / 大纲 / 提交详情 ----------

  const collectQuickFiles = async () => {
    if (quickFilesRef.current) return;
    setQuickLoading(true);
    const out: string[] = [];
    const walk = async (dir: string, depth: number) => {
      if (out.length >= QUICK_OPEN_LIMIT || depth > 10) return;
      let entries: WebIdeEntry[];
      try {
        const listed = await webIdeList(dir, false);
        entries = Array.isArray(listed) ? listed : [];
      } catch {
        return;
      }
      for (const entry of entries) {
        if (out.length >= QUICK_OPEN_LIMIT) break;
        if (entry.isDir) {
          if (IGNORED_DIR_NAMES.has(entry.name)) continue;
          await walk(entry.path, depth + 1);
        } else {
          out.push(entry.path);
        }
      }
    };
    try {
      await walk(root, 0);
    } finally {
      out.sort((a, b) =>
        relativeTo(root, a).localeCompare(relativeTo(root, b)),
      );
      quickFilesRef.current = out;
      setQuickFiles(out);
      setQuickLoading(false);
    }
  };

  const openPalette = (mode: 'files' | 'commands') => {
    setShortcutHelp(false);
    setManualOpen(false);
    setPalette({ mode, query: '', index: 0 });
    if (mode === 'files') void collectQuickFiles();
  };

  const openManual = () => {
    setShortcutHelp(false);
    setPalette(null);
    setManualOpen(true);
  };

  const closeManual = useCallback(() => setManualOpen(false), []);

  const closePalette = () => setPalette(null);

  const triggerEditorAction = (actionId: string) => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    editor.trigger('ide-shortcut', actionId, null);
  };

  const jumpToLine = (line: number) => {
    const editor = editorRef.current;
    if (!editor) return;
    const model = editor.getModel();
    const clamped = model
      ? Math.min(Math.max(1, line), model.getLineCount())
      : Math.max(1, line);
    editor.setPosition({ lineNumber: clamped, column: 1 });
    editor.revealLineInCenter(clamped);
    editor.focus();
  };

  /** 终端里检测到的本地服务地址：交给系统默认浏览器打开 */
  const openPreviewUrl = (url: string) => {
    void openExternal(url).catch(() => {
      try {
        if (!window.open(url, '_blank', 'noopener,noreferrer')) {
          toast.error(t('WebIde-Preview-Url-Failed'));
        }
      } catch {
        toast.error(t('WebIde-Preview-Url-Failed'));
      }
    });
  };

  /** 端口面板：结束占用该端口的进程 */
  const killPortProcess = async (host: string) => {
    const port = Number.parseInt(host.split(':').pop() ?? '', 10);
    if (!Number.isFinite(port)) return;
    setPortBusy(host);
    try {
      const result = await webIdeKillPort(port);
      toast.success(t('WebIde-Port-Killed', { result }), { duration: 1800 });
    } catch (error) {
      toast.error(`${t('WebIde-Port-Kill-Failed')}: ${String(error)}`);
    } finally {
      setPortBusy(null);
    }
  };

  /** 问题面板条目：打开对应文件并定位到诊断所在行列 */
  const revealLocation = async (
    path: string,
    lineNumber: number,
    columnNumber = 1,
  ) => {
    if (
      path !== activeRef.current ||
      !tabsRef.current.some((tab) => tab.path === path)
    ) {
      setSelectedPaths(new Set([path]));
      lastSelectedRef.current = path;
      await openFile({
        name: baseName(path),
        path,
        isDir: false,
        mtime: 0,
      });
    }
    let attempts = 0;
    const apply = () => {
      const editor = editorRef.current;
      const model = modelsRef.current.get(path);
      if (editor && model && editor.getModel() === model) {
        const line = Math.min(Math.max(1, lineNumber), model.getLineCount());
        const column = Math.min(
          Math.max(1, columnNumber),
          model.getLineMaxColumn(line),
        );
        const position = { lineNumber: line, column };
        editor.setPosition(position);
        editor.revealPositionInCenterIfOutsideViewport(position);
        editor.focus();
        return;
      }
      if (attempts < 30) {
        attempts += 1;
        window.requestAnimationFrame(apply);
      }
    };
    window.requestAnimationFrame(apply);
  };

  const openProblem = (problem: IdeProblem) =>
    revealLocation(problem.path, problem.line, problem.column);

  const openBookmark = (bookmark: IdeBookmark) =>
    revealLocation(bookmark.path, bookmark.line, 1);

  const openTodo = (item: IdeTodoItem) =>
    revealLocation(item.path, item.line, item.column);

  const openCommitDialog = async (commit: WebIdeGitCommit) => {
    setCommitDialog({
      hash: commit.hash,
      subject: commit.subject,
      loading: true,
      files: [],
      error: null,
      activePath: null,
      diffLoading: false,
      diffError: null,
      diff: null,
    });
    try {
      const files = await webIdeGitCommitFiles(root, commit.hash);
      setCommitDialog((previous) =>
        previous && previous.hash === commit.hash
          ? {
              ...previous,
              loading: false,
              files: Array.isArray(files) ? files : [],
            }
          : previous,
      );
    } catch (error) {
      setCommitDialog((previous) =>
        previous && previous.hash === commit.hash
          ? {
              ...previous,
              loading: false,
              error: `${t('WebIde-Git-Commit-Detail-Failed')}: ${String(error)}`,
            }
          : previous,
      );
    }
  };

  const openCommitFileDiff = async (
    hash: string,
    file: WebIdeGitCommitFile,
  ) => {
    setCommitDialog((previous) =>
      previous && previous.hash === hash
        ? {
            ...previous,
            activePath: file.path,
            diffLoading: true,
            diffError: null,
            diff: null,
          }
        : previous,
    );
    try {
      const versions = await webIdeGitCommitFile(root, hash, file.path);
      setCommitDialog((previous) =>
        previous && previous.hash === hash && previous.activePath === file.path
          ? {
              ...previous,
              diffLoading: false,
              diff: {
                old: versions?.old ?? '',
                new: versions?.new ?? '',
                language: languageForPath(file.path),
              },
            }
          : previous,
      );
    } catch (error) {
      setCommitDialog((previous) =>
        previous && previous.hash === hash && previous.activePath === file.path
          ? {
              ...previous,
              diffLoading: false,
              diffError: `${t('WebIde-Git-Commit-Diff-Failed')}: ${String(error)}`,
            }
          : previous,
      );
    }
  };

  // 全局快捷键：命令面板 / 快速打开 / 查找替换 / 跳转行
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (event.key === 'F1') {
        event.preventDefault();
        event.stopPropagation();
        setShortcutHelp(false);
        setManualOpen(false);
        setPalette({ mode: 'commands', query: '', index: 0 });
        return;
      }
      if (mod && !event.altKey && !event.shiftKey && key === 't') {
        event.preventDefault();
        event.stopPropagation();
        openSymbolPalette();
        return;
      }
      if (mod && !event.altKey && key === 'p') {
        event.preventDefault();
        event.stopPropagation();
        setShortcutHelp(false);
        setManualOpen(false);
        setPalette({
          mode: event.shiftKey ? 'commands' : 'files',
          query: '',
          index: 0,
        });
        if (!event.shiftKey) void collectQuickFiles();
        return;
      }
      if (
        mod &&
        !event.altKey &&
        !event.shiftKey &&
        (key === 'f' || key === 'h' || key === 'g')
      ) {
        const target =
          event.target instanceof HTMLElement ? event.target : null;
        const editingOutside =
          target &&
          target.closest('input, textarea, select, [contenteditable="true"]') &&
          !target.closest('.monaco-editor');
        if (editingOutside) return;
        const editor = editorRef.current;
        if (!editor) return;
        event.preventDefault();
        event.stopPropagation();
        editor.focus();
        editor.trigger(
          'ide-shortcut',
          key === 'f'
            ? 'actions.find'
            : key === 'h'
              ? 'editor.action.startFindReplaceAction'
              : 'editor.action.gotoLine',
          null,
        );
        return;
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root]);

  // 快捷键说明按 Esc 关闭
  useEffect(() => {
    if (!shortcutHelp) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setShortcutHelp(false);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [shortcutHelp]);

  // 命令面板打开时聚焦输入框
  const paletteMode = palette?.mode ?? null;
  useEffect(() => {
    if (!paletteMode) return;
    const input = paletteInputRef.current;
    if (!input) return;
    input.focus();
  }, [paletteMode]);

  // 某次提交的并排 diff：创建 Monaco DiffEditor，关闭或切换文件时释放
  useEffect(() => {
    const container = commitDiffRef.current;
    const diff = commitDialog?.diff;
    if (!container || !diff) return;
    const monaco = setupMonaco();
    const original = monaco.editor.createModel(diff.old, diff.language);
    const modified = monaco.editor.createModel(diff.new, diff.language);
    const editor = monaco.editor.createDiffEditor(container, {
      automaticLayout: true,
      readOnly: true,
      originalEditable: false,
      renderSideBySide: true,
      useInlineViewWhenSpaceIsLimited: false,
      scrollBeyondLastLine: false,
      fontSize: editorPrefsRef.current.fontSize,
      lineHeight: editorPrefsRef.current.lineHeight,
      theme: ideThemeName(true),
    });
    editor.setModel({ original, modified });
    return () => {
      editor.dispose();
      original.dispose();
      modified.dispose();
    };
  }, [commitDialog?.diff, commitDialog?.activePath]);

  // 图标按钮悬停提示：pointerover 事件委托，一进按钮就显示中文说明，离开还原原生 title
  const hideIconTip = useCallback(() => {
    const stash = tipStashRef.current;
    if (stash) {
      if (stash.el.isConnected && !stash.el.hasAttribute('title')) {
        stash.el.setAttribute('title', stash.title);
      }
      tipStashRef.current = null;
    }
    setIconTip((previous) => (previous ? null : previous));
  }, []);

  useEffect(
    () => () => {
      const stash = tipStashRef.current;
      if (stash?.el.isConnected && !stash.el.hasAttribute('title')) {
        stash.el.setAttribute('title', stash.title);
      }
      tipStashRef.current = null;
    },
    [],
  );

  const handleIconTipOver = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') return;
    const element = event.target instanceof Element ? event.target : null;
    const target = element?.closest<HTMLElement>(ICON_TIP_SELECTOR) ?? null;
    if (!target || !event.currentTarget.contains(target)) {
      hideIconTip();
      return;
    }
    if (target === tipStashRef.current?.el) return;
    hideIconTip();
    const text = (
      target.dataset.tip ||
      target.getAttribute('title') ||
      target.getAttribute('aria-label') ||
      ''
    ).trim();
    if (!text) return;
    const title = target.getAttribute('title');
    if (title) {
      target.removeAttribute('title');
      tipStashRef.current = { el: target, title };
    }
    const rect = target.getBoundingClientRect();
    const below = rect.top < 40;
    const half = Math.min(130, Math.max(40, (text.length * 6.5) / 2 + 8));
    const left = Math.min(
      Math.max(rect.left + rect.width / 2, half + 4),
      window.innerWidth - half - 4,
    );
    setIconTip({
      text,
      left,
      top: below ? rect.bottom + 6 : rect.top - 6,
      below,
    });
  };

  const handleIconTipOut = (event: ReactPointerEvent<HTMLDivElement>) => {
    const element = event.target instanceof Element ? event.target : null;
    const target = element?.closest<HTMLElement>(ICON_TIP_SELECTOR) ?? null;
    if (!target) return;
    const next = event.relatedTarget as Node | null;
    if (next && target.contains(next)) return;
    hideIconTip();
  };

  const rootEntries = tree[root];
  const activeRelPath = activeTab ? relativeTo(root, activeTab.path) : root;
  const activeActivity =
    ACTIVITIES.find((item) => item.id === activity) ?? ACTIVITIES[0]!;
  const searchFileCount = new Set(
    searchHits.filter((hit) => hit.line !== null).map((hit) => hit.path),
  ).size;
  const selectedDir = activeTab ? parentDir(activeTab.path) || root : root;
  const menuEntry = menu?.target.entry ?? null;
  const menuDir = menu?.target.dir ?? root;
  const menuMulti =
    menu !== null &&
    menu.kind === 'entry' &&
    menuEntry !== null &&
    multiSelected &&
    selectedPaths.has(menuEntry.path);
  const menuSubLeft = menu
    ? menu.x + MENU_WIDTH + SUBMENU_WIDTH > menu.bounds.maxRight
    : false;
  const menuStyle: CSSProperties | undefined = menu
    ? {
        left: menu.x,
        top: menu.y,
        ...(menu.kind === 'new'
          ? {
              maxHeight: Math.max(
                120,
                menu.bounds.maxBottom - menu.bounds.minTop,
              ),
            }
          : {}),
      }
    : undefined;
  const menuSubStyle: CSSProperties | undefined = menu
    ? {
        top:
          Math.max(
            menu.bounds.minTop,
            Math.min(
              menu.y,
              menu.bounds.maxBottom -
                (NEW_ENTRY_TEMPLATES.length * MENU_ROW_HEIGHT + 16),
            ),
          ) - menu.y,
        maxHeight: Math.max(120, menu.bounds.maxBottom - menu.bounds.minTop),
        ...(menuSubLeft
          ? { right: 'calc(100% + 4px)' }
          : { left: 'calc(100% + 4px)' }),
      }
    : undefined;
  const tabMenuStyle: CSSProperties | undefined = tabMenu
    ? { left: tabMenu.x, top: tabMenu.y }
    : undefined;
  const tabMenuIndex = tabMenu
    ? tabs.findIndex((tab) => tab.path === tabMenu.path)
    : -1;
  const tabMenuOthers = tabMenu
    ? tabs.filter((tab) => tab.path !== tabMenu.path).map((tab) => tab.path)
    : [];
  const tabMenuLeft =
    tabMenu && tabMenuIndex > 0
      ? tabs.slice(0, tabMenuIndex).map((tab) => tab.path)
      : [];
  const tabMenuUnmodified = tabs
    .filter((tab) => !tab.dirty)
    .map((tab) => tab.path);
  const closeShortcut = /Mac|iPhone|iPad/i.test(navigator.platform)
    ? '⌘W'
    : 'Ctrl+W';
  const dialogTitle = prompt
    ? t('WebIde-New-Title', { label: t(prompt.template.labelKey) })
    : '';
  const propStat = propsDialog?.stat ?? null;
  const historyShown = useMemo(() => {
    if (!historyDialog) return [] as WebIdeGitCommit[];
    const query = historyQuery.trim().toLowerCase();
    if (historyDialog.path === null && historyScope === 'file') {
      if (!query) return historyDialog.commits;
      return historyFileResult?.commits ?? [];
    }
    if (!query) return historyDialog.commits;
    return historyDialog.commits.filter((commit) =>
      `${commit.subject} ${commit.shortHash} ${commit.hash} ${commit.author}`
        .toLowerCase()
        .includes(query),
    );
  }, [historyDialog, historyFileResult, historyQuery, historyScope]);
  const historyFileScope =
    historyDialog !== null &&
    historyDialog.path === null &&
    historyScope === 'file';
  const historyFileQuery = historyFileScope && historyQuery.trim().length > 0;
  const historyLoading =
    Boolean(historyDialog?.loading) ||
    (historyFileQuery && Boolean(historyFileResult?.loading));
  const diffText =
    diffDialog && !diffDialog.loading && !diffDialog.error
      ? diffDialog.diff
      : '';
  const diffLines = diffText ? diffText.replace(/\n$/, '').split('\n') : [];
  const diffTruncated = diffLines.length > MAX_DIFF_LINES;
  const parsedDiff: IdeParsedDiff = useMemo(
    () => parseUnifiedDiff(diffText),
    [diffText],
  );
  const gitGraphLayout: IdeGitGraphLayout = useMemo(
    () => layoutIdeGitGraph(gitGraphDialog?.commits ?? []),
    [gitGraphDialog?.commits],
  );
  const markdownHeadings: IdeMarkdownHeading[] = useMemo(
    () =>
      previewLanguage === 'markdown' ? extractMarkdownHeadings(activeText) : [],
    [activeText, previewLanguage],
  );

  const headingNodes = () =>
    Array.from(
      previewScrollRef.current?.querySelectorAll<HTMLElement>(
        'h1,h2,h3,h4,h5,h6',
      ) ?? [],
    );

  const scrollToMarkdownHeading = (index: number) => {
    const container = previewScrollRef.current;
    const node = headingNodes()[index];
    if (!container || !node) return;
    const rect = node.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const top = rect.top - containerRect.top + container.scrollTop;
    container.scrollTo({ top: Math.max(0, top - 8), behavior: 'smooth' });
    const heading = markdownHeadings[index];
    const editor = editorRef.current;
    if (editor && heading) editor.revealLineInCenter(heading.line);
  };

  const handlePreviewScroll = () => {
    const container = previewScrollRef.current;
    if (!container) return;
    const containerRect = container.getBoundingClientRect();
    const offsets = headingNodes().map(
      (node) =>
        node.getBoundingClientRect().top -
        containerRect.top +
        container.scrollTop,
    );
    if (offsets.length) {
      setActiveTocIndex(activeHeadingIndex(offsets, container.scrollTop));
    }
    if (scrollSyncGuardRef.current) return;
    const editor = editorRef.current;
    if (!editor || !activeRef.current) return;
    const maxEditor = editor.getScrollHeight() - editor.getLayoutInfo().height;
    if (maxEditor <= 0) return;
    const ratio = scrollRatio(
      container.scrollTop,
      container.scrollHeight,
      container.clientHeight,
    );
    scrollSyncGuardRef.current = true;
    editor.setScrollTop(Math.round(ratio * maxEditor));
    window.setTimeout(() => {
      scrollSyncGuardRef.current = false;
    }, 80);
  };

  // 预览渲染后给标题补上 id（与 TOC 顺序一致）
  useEffect(() => {
    if (!previewOpen || previewLanguage !== 'markdown') return;
    const nodes = headingNodes();
    nodes.forEach((node, index) => {
      const heading = markdownHeadings[index];
      if (heading) node.id = heading.id;
    });
    // oxlint-disable-next-line react/set-state-in-effect
    setActiveTocIndex(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeText, markdownHeadings, previewOpen, previewLanguage]);

  // 编辑器滚动 → Markdown 预览滚动同步（按比例）
  useEffect(() => {
    if (!previewOpen || previewLanguage !== 'markdown') return;
    const editor = editorRef.current;
    if (!editor) return;
    const sub = editor.onDidScrollChange(() => {
      if (scrollSyncGuardRef.current) return;
      const container = previewScrollRef.current;
      if (!container) return;
      const ratio = scrollRatio(
        editor.getScrollTop(),
        editor.getScrollHeight(),
        editor.getLayoutInfo().height,
      );
      scrollSyncGuardRef.current = true;
      container.scrollTop = Math.round(
        ratio * (container.scrollHeight - container.clientHeight),
      );
      window.setTimeout(() => {
        scrollSyncGuardRef.current = false;
      }, 80);
    });
    return () => sub.dispose();
  }, [previewOpen, previewLanguage, activePath]);

  /** 区块级暂存（cached 正向）/ 取消暂存（cached 反向）/ 放弃工作区改动（反向） */
  const applyDiffHunk = async (
    hunkIndex: number,
    mode: 'stage' | 'unstage' | 'discard',
  ) => {
    const target = diffDialog;
    if (!target || hunkBusy) return;
    const patch = buildHunkPatch(parsedDiff, [hunkIndex]);
    if (!patch) return;
    setHunkBusy(true);
    try {
      if (mode === 'stage') {
        await webIdeGitApplyPatch(root, patch, true, false);
      } else if (mode === 'unstage') {
        await webIdeGitApplyPatch(root, patch, true, true);
      } else {
        await webIdeGitApplyPatch(root, patch, false, true);
      }
      invalidateWorkspaceSymbols();
      const diff = await webIdeGitDiff(root, target.path);
      setDiffDialog((previous) =>
        previous && previous.path === target.path
          ? { ...previous, loading: false, diff, error: null }
          : previous,
      );
      void refreshGit();
      toast.success(
        t(
          mode === 'stage'
            ? 'WebIde-Hunk-Staged'
            : mode === 'unstage'
              ? 'WebIde-Hunk-Unstaged'
              : 'WebIde-Hunk-Discarded',
        ),
        { duration: 1500 },
      );
    } catch (error) {
      toast.error(`${t('WebIde-Hunk-Failed')}: ${String(error)}`);
    } finally {
      setHunkBusy(false);
    }
  };

  const activeLanguage = activeTab?.language ?? '';
  const activeIsImage = activeLanguage === 'image';
  const previewable = isPreviewableLanguage(activeLanguage);
  // Markdown 里的相对图片按当前文件所在目录解析成本地资源
  const markdownPath = activeTab?.path ?? '';
  const markdownComponents = useMemo<Components>(
    () => ({
      img: (props) => (
        <IdeMarkdownImage markdownPath={markdownPath} {...props} />
      ),
      pre: (props) => (
        <IdeMarkdownCodeBlock>
          {props.children as ReactNode}
        </IdeMarkdownCodeBlock>
      ),
    }),
    [markdownPath],
  );
  const latestPreviewUrl = previewUrls.length
    ? previewUrls[previewUrls.length - 1]!
    : null;
  const problemGroups = useMemo(() => groupIdeProblems(problems), [problems]);
  const todoGroups = useMemo(() => groupTodoItems(todos), [todos]);
  const todoCounts = useMemo(() => countTodoKinds(todos), [todos]);
  const problemCounts = useMemo(() => countIdeProblems(problems), [problems]);
  const totalProblems = problemCounts.errors + problemCounts.warnings;
  const bookmarkGroups = useMemo(() => {
    const groups: { path: string; name: string; items: IdeBookmark[] }[] = [];
    for (const bookmark of bookmarks) {
      const last = groups[groups.length - 1];
      if (last && last.path === bookmark.path) {
        last.items.push(bookmark);
      } else {
        groups.push({
          path: bookmark.path,
          name: baseName(bookmark.path),
          items: [bookmark],
        });
      }
    }
    return groups;
  }, [bookmarks]);
  const outlineSymbols: OutlineSymbol[] = activeTab
    ? extractOutlineSymbols(activeLanguage, activeText)
    : [];
  const crumbSymbols = symbolsAtLine(outlineSymbols, cursor.line).slice(-4);
  const isMacPlatform = /Mac|iPhone|iPad/i.test(navigator.platform);
  const modKeyLabel = isMacPlatform ? '⌘' : 'Ctrl+';
  const outlineKindGlyph: Record<string, string> = {
    function: 'ƒ',
    method: 'ƒ',
    class: 'C',
    interface: 'I',
    type: 'T',
    enum: 'E',
    variable: 'V',
    section: '§',
    style: '#',
    heading: 'H',
    property: '·',
  };

  const pluginQuery = pluginFilter.trim().toLowerCase();
  const pluginEntries = IDE_PLUGIN_IDS.map((id) => ({
    id,
    label: t(PLUGIN_LABEL_KEYS[id]),
    hint: t(PLUGIN_HINT_KEYS[id]),
  })).filter(
    (item) =>
      !pluginQuery ||
      item.label.toLowerCase().includes(pluginQuery) ||
      item.hint.toLowerCase().includes(pluginQuery),
  );
  const enabledPluginCount = IDE_PLUGIN_IDS.filter(
    (id) => pluginPrefs[id],
  ).length;

  const paletteCommands: {
    id: string;
    label: string;
    shortcut?: string;
    run: () => void;
  }[] = [
    {
      id: 'save',
      label: t('WebIde-Cmd-Save'),
      shortcut: `${modKeyLabel}S`,
      run: saveActive,
    },
    {
      id: 'save-all',
      label: t('WebIde-Cmd-SaveAll'),
      run: saveAll,
    },
    {
      id: 'format',
      label: t('WebIde-Cmd-Format'),
      shortcut: 'Shift+Alt+F',
      run: () => triggerEditorAction('editor.action.formatDocument'),
    },
    {
      id: 'find',
      label: t('WebIde-Cmd-Find'),
      shortcut: `${modKeyLabel}F`,
      run: () => triggerEditorAction('actions.find'),
    },
    {
      id: 'replace',
      label: t('WebIde-Cmd-Replace'),
      shortcut: `${modKeyLabel}H`,
      run: () => triggerEditorAction('editor.action.startFindReplaceAction'),
    },
    {
      id: 'goto-line',
      label: t('WebIde-Cmd-GotoLine'),
      shortcut: `${modKeyLabel}G`,
      run: () => triggerEditorAction('editor.action.gotoLine'),
    },
    {
      id: 'quick-open',
      label: t('WebIde-Cmd-QuickOpen'),
      shortcut: `${modKeyLabel}P`,
      run: () => openPalette('files'),
    },
    {
      id: 'commands',
      label: t('WebIde-Cmd-Commands'),
      shortcut: `${modKeyLabel}Shift+P`,
      run: () => openPalette('commands'),
    },
    {
      id: 'goto-symbol',
      label: t('WebIde-Cmd-GotoSymbol'),
      shortcut: `${modKeyLabel}T`,
      run: openSymbolPalette,
    },
    {
      id: 'rename-symbol',
      label: t('WebIde-Cmd-RenameSymbol'),
      shortcut: 'F2',
      run: () => {
        const editor = editorRef.current;
        if (editor) startRenameSymbol(editor);
      },
    },
    {
      id: 'find-references',
      label: t('WebIde-Cmd-FindReferences'),
      shortcut: 'Shift+F12',
      run: () => {
        const editor = editorRef.current;
        if (editor) startFindReferencesAtCursor(editor);
      },
    },
    {
      id: 'resolve-conflicts',
      label: t('WebIde-Cmd-Conflicts'),
      run: openConflictDialog,
    },
    {
      id: 'git-graph',
      label: t('WebIde-Cmd-GitGraph'),
      run: () => void openGitGraphDialog(),
    },
    {
      id: 'preview',
      label: t('WebIde-Cmd-Preview'),
      run: togglePreview,
    },
    {
      id: 'outline',
      label: t('WebIde-Cmd-Outline'),
      run: () => setOutlineOpen((value) => !value),
    },
    {
      id: 'shortcuts',
      label: t('WebIde-Cmd-Shortcuts'),
      run: () => setShortcutHelp(true),
    },
    {
      id: 'manual',
      label: t('WebIde-Cmd-Manual'),
      run: openManual,
    },
    {
      id: 'new-file',
      label: t('WebIde-Cmd-NewFile'),
      run: () => openNewPrompt(selectedDir, BLANK_FILE_TEMPLATE),
    },
    {
      id: 'new-folder',
      label: t('WebIde-Cmd-NewFolder'),
      run: () =>
        openNewPrompt(
          selectedDir,
          NEW_ENTRY_TEMPLATES.find((item) => item.kind === 'dir') ??
            FOLDER_TEMPLATE,
        ),
    },
    {
      id: 'search',
      label: t('WebIde-Activity-Search'),
      run: () => {
        switchActivity('search');
        window.setTimeout(() => searchInputRef.current?.focus(), 80);
      },
    },
    {
      id: 'problems',
      label: t('WebIde-Activity-Problems'),
      run: () => switchActivity('problems'),
    },
    {
      id: 'toggle-bookmark',
      label: t('WebIde-Cmd-ToggleBookmark'),
      shortcut: 'Alt+B',
      run: () => {
        const editor = editorRef.current;
        if (!editor) return;
        editor.focus();
        toggleBookmarkAtCursor(editor);
      },
    },
    {
      id: 'next-bookmark',
      label: t('WebIde-Cmd-NextBookmark'),
      run: () => jumpBookmark(1),
    },
    {
      id: 'prev-bookmark',
      label: t('WebIde-Cmd-PrevBookmark'),
      run: () => jumpBookmark(-1),
    },
    {
      id: 'bookmarks',
      label: t('WebIde-Activity-Bookmarks'),
      run: () => switchActivity('bookmarks'),
    },
    {
      id: 'git',
      label: t('WebIde-Activity-Git'),
      run: () => switchActivity('source'),
    },
    {
      id: 'history',
      label: t('WebIde-Git-History'),
      run: () => void openHistory(null),
    },
    {
      id: 'explorer',
      label: t('WebIde-Activity-Explorer'),
      run: () => switchActivity('explorer'),
    },
    {
      id: 'plugins',
      label: t('WebIde-Activity-Plugins'),
      run: () => switchActivity('plugins'),
    },
    {
      id: 'settings',
      label: t('WebIde-Activity-Settings'),
      run: () => switchActivity('settings'),
    },
    {
      id: 'terminal',
      label: t('WebIde-Cmd-ToggleTerminal'),
      run: () => setCollapsed?.(!collapsed),
    },
    {
      id: 'reveal',
      label: t('WebIde-Reveal-Active'),
      run: () => void revealActive(),
    },
    {
      id: 'collapse',
      label: t('WebIde-Collapse-All'),
      run: collapseAll,
    },
    {
      id: 'refresh',
      label: t('WebIde-Refresh'),
      run: refreshTree,
    },
  ];

  const paletteItems: {
    key: string;
    title: string;
    subtitle?: string;
    shortcut?: string;
    run: () => void;
  }[] = [];
  if (palette) {
    const queryText = palette.query.trim();
    if (palette.mode === 'commands') {
      const lowered = queryText.toLowerCase();
      for (const command of paletteCommands) {
        if (lowered && !command.label.toLowerCase().includes(lowered)) continue;
        paletteItems.push({
          key: command.id,
          title: command.label,
          shortcut: command.shortcut,
          run: () => {
            closePalette();
            command.run();
          },
        });
      }
    } else if (palette.mode === 'symbols') {
      const matches = searchWorkspaceSymbols(
        symbolIndexRef.current ?? [],
        queryText,
        80,
      );
      for (const symbol of matches) {
        paletteItems.push({
          key: `${symbol.path}:${symbol.line}:${symbol.name}:${symbol.kind}`,
          title: symbol.name,
          subtitle: `${symbol.kind} · ${relativeTo(root, symbol.path)}:${symbol.line}`,
          run: () => {
            closePalette();
            void revealLocation(symbol.path, symbol.line, 1);
          },
        });
      }
    } else if (queryText) {
      const ranked: { path: string; score: number }[] = [];
      for (const path of quickFiles ?? []) {
        const score = quickOpenScore(path, root, queryText);
        if (score >= 0) ranked.push({ path, score });
      }
      ranked.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
      for (const item of ranked.slice(0, 80)) {
        paletteItems.push({
          key: item.path,
          title: baseName(item.path),
          subtitle: relativeTo(root, item.path),
          run: () => {
            closePalette();
            void openFile({
              name: baseName(item.path),
              path: item.path,
              isDir: false,
              mtime: 0,
            });
          },
        });
      }
    } else {
      for (const path of readRecentFiles(root)) {
        paletteItems.push({
          key: path,
          title: baseName(path),
          subtitle: `${t('WebIde-Palette-Recent')} · ${relativeTo(root, path)}`,
          run: () => {
            closePalette();
            void openFile({
              name: baseName(path),
              path,
              isDir: false,
              mtime: 0,
            });
          },
        });
      }
    }
  }
  const paletteActiveIndex = palette
    ? Math.min(palette.index, Math.max(0, paletteItems.length - 1))
    : 0;

  const treeView: TreeView = {
    tree,
    expanded,
    loadingDirs,
    activePath,
    openPaths,
    selectedPaths,
    editingPath: inlineEdit?.path ?? null,
    editingValue: inlineValue,
    editInputRef,
    dragPaths,
    dropDir: dragOverDir,
    gitByPath,
    gitDirs,
    onSelectEntry: handleSelectEntry,
    onActivateEntry: activateEntry,
    onContextEntry: handleContextEntry,
    onRowAction: handleRowAction,
    onEditingChange: setInlineValue,
    onEditingCommit: (entry, value) => {
      void commitInlineRename(entry.path, value);
    },
    onEditingCancel: cancelInlineRename,
    onDragStartRow: handleDragStartRow,
    onDragEndRow: handleDragEndRow,
    onDragOverDir: handleDragOverDir,
    onDragLeaveDir: handleDragLeaveDir,
    onDropDir: (event, entry) => {
      if (entry.isDir && dragOverDir === entry.path) {
        void handleDropDir(event, entry.path);
      }
    },
  };

  const renderRailButton = (item: (typeof ACTIVITIES)[number]) => {
    const Icon = item.icon;
    const active = item.id === activity;
    const label = t(item.labelKey);
    return (
      <button
        key={item.id}
        type='button'
        className={cn('nvmd-ide-rail-btn', active && 'is-active')}
        title={label}
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        onClick={() => switchActivity(item.id)}
      >
        <Icon aria-hidden='true' />
        <span className='nvmd-ide-rail-text'>{label}</span>
        {item.id === 'problems' && totalProblems > 0 && (
          <span
            className={cn(
              'nvmd-ide-rail-badge',
              problemCounts.errors > 0 ? 'is-error' : 'is-warning',
            )}
            aria-hidden='true'
          >
            {totalProblems}
          </span>
        )}
        {item.id === 'bookmarks' && bookmarks.length > 0 && (
          <span className='nvmd-ide-rail-badge is-bookmark' aria-hidden='true'>
            {bookmarks.length}
          </span>
        )}
        {item.id === 'todos' && todos.length > 0 && (
          <span className='nvmd-ide-rail-badge is-todo' aria-hidden='true'>
            {todos.length}
          </span>
        )}
      </button>
    );
  };

  return (
    <div
      className='nvmd-ide'
      onPointerOver={handleIconTipOver}
      onPointerOut={handleIconTipOut}
      onPointerDownCapture={hideIconTip}
      onWheelCapture={hideIconTip}
      onScrollCapture={hideIconTip}
      onKeyDownCapture={hideIconTip}
      onDragEnterCapture={handleExternalDragEnter}
      onDragOverCapture={handleExternalDragOver}
      onDragLeaveCapture={handleExternalDragLeave}
      onDropCapture={handleExternalDrop}
    >
      {dropActive && (
        <div className='nvmd-ide-drop-overlay' aria-hidden='true'>
          <div className='nvmd-ide-drop-card'>
            <span className='nvmd-ide-drop-icon'>
              <ArrowDownToLine aria-hidden='true' />
            </span>
            <strong>{t('WebIde-Drop-Title')}</strong>
            <span className='nvmd-ide-drop-hint'>{t('WebIde-Drop-Hint')}</span>
          </div>
        </div>
      )}
      <div className='nvmd-ide-body'>
        <nav className='nvmd-ide-rail' aria-label={t('WebIde-Activity')}>
          {/* 窗口过矮时仅上方菜单项滚动，「设置」固定在底部始终可点 */}
          <div className='nvmd-ide-rail-scroll'>
            {ACTIVITIES.filter((item) => !item.bottom).map(renderRailButton)}
          </div>
          <div className='nvmd-ide-rail-fixed'>
            {ACTIVITIES.filter((item) => item.bottom).map(renderRailButton)}
          </div>
        </nav>
        <aside className='nvmd-ide-side' style={{ width: sideWidth }}>
          <div
            key={activity}
            className={cn(
              'nvmd-ide-side-pane',
              activityDir === 'down' ? 'is-enter-down' : 'is-enter-up',
            )}
          >
            <div className='nvmd-ide-side-head' data-tauri-drag-region>
              <span data-tauri-drag-region>{t(activeActivity.labelKey)}</span>
              {activity === 'explorer' && (
                <div className='nvmd-ide-side-actions'>
                  <button
                    type='button'
                    className='nvmd-ide-icon-btn'
                    title={t('WebIde-New-Button')}
                    aria-label={t('WebIde-New-Button')}
                    onClick={(event) => {
                      const rect = event.currentTarget.getBoundingClientRect();
                      openMenuAt(rect.left, rect.bottom + 4, 'new', {
                        dir: selectedDir,
                        entry: null,
                      });
                    }}
                  >
                    <Plus aria-hidden='true' />
                  </button>
                  <button
                    type='button'
                    className='nvmd-ide-icon-btn'
                    title={t('WebIde-New-Folder-Button')}
                    aria-label={t('WebIde-New-Folder-Button')}
                    onClick={() => openNewPrompt(selectedDir, FOLDER_TEMPLATE)}
                  >
                    <FolderPlus aria-hidden='true' />
                  </button>
                  <button
                    type='button'
                    className='nvmd-ide-icon-btn'
                    title={t('WebIde-Collapse-All')}
                    aria-label={t('WebIde-Collapse-All')}
                    onClick={collapseAll}
                  >
                    <ChevronsDownUp aria-hidden='true' />
                  </button>
                  <button
                    type='button'
                    className='nvmd-ide-icon-btn'
                    title={t('WebIde-Reveal-Active')}
                    aria-label={t('WebIde-Reveal-Active')}
                    disabled={!activeTab || activeTab.external}
                    onClick={() => void revealActive()}
                  >
                    <LocateFixed aria-hidden='true' />
                  </button>
                  <button
                    type='button'
                    className='nvmd-ide-icon-btn'
                    title={t('WebIde-Refresh')}
                    aria-label={t('WebIde-Refresh')}
                    onClick={refreshTree}
                  >
                    <RefreshCw aria-hidden='true' />
                  </button>
                </div>
              )}
            </div>
            {activity === 'explorer' ? (
              <>
                <div className='nvmd-ide-filter'>
                  <Search aria-hidden='true' />
                  <input
                    className='nvmd-ide-filter-input'
                    value={filter}
                    placeholder={t('WebIde-Filter-Placeholder')}
                    spellCheck={false}
                    autoComplete='off'
                    onChange={(event) => setFilter(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape' && filter) {
                        event.preventDefault();
                        event.stopPropagation();
                        setFilter('');
                        setFilterHits([]);
                      }
                    }}
                  />
                  {filter && (
                    <button
                      type='button'
                      className='nvmd-ide-filter-clear'
                      title={t('WebIde-Close')}
                      aria-label={t('WebIde-Close')}
                      onClick={() => {
                        setFilter('');
                        setFilterHits([]);
                      }}
                    >
                      <X aria-hidden='true' />
                    </button>
                  )}
                </div>
                {filter.trim() ? (
                  <div className='nvmd-ide-tree nvmd-ide-tree-results'>
                    {filterLoading ? (
                      <p className='nvmd-ide-tree-note'>
                        {t('WebIde-Filter-Loading')}
                      </p>
                    ) : filterHits.length ? (
                      <HitList
                        hits={filterHits}
                        root={root}
                        onPick={(hit) => void pickFilterHit(hit)}
                      />
                    ) : (
                      <p className='nvmd-ide-tree-note'>
                        {t('WebIde-Filter-Empty')}
                      </p>
                    )}
                  </div>
                ) : (
                  <div
                    className='nvmd-ide-tree'
                    onClick={(event) => {
                      if (event.target !== event.currentTarget) return;
                      setSelectedPaths(new Set());
                      lastSelectedRef.current = null;
                    }}
                    onContextMenu={handleContextRoot}
                    onDragOver={handleDragOverRoot}
                    onDragLeave={(event) => {
                      const next = event.relatedTarget;
                      if (
                        next instanceof Node &&
                        event.currentTarget.contains(next)
                      ) {
                        return;
                      }
                      setDragOverDir(null);
                    }}
                    onDrop={(event) => void handleDropDir(event, root)}
                  >
                    {rootEntries ? (
                      rootEntries.length ? (
                        <TreeRows
                          entries={rootEntries}
                          depth={0}
                          view={treeView}
                        />
                      ) : (
                        <p className='nvmd-ide-tree-note'>
                          {t('WebIde-Files-Empty')}
                        </p>
                      )
                    ) : (
                      <p className='nvmd-ide-tree-note'>
                        {t('WebIde-Loading')}
                      </p>
                    )}
                  </div>
                )}
              </>
            ) : activity === 'search' ? (
              <div className='nvmd-ide-search'>
                <div className='nvmd-ide-filter'>
                  <Search aria-hidden='true' />
                  <input
                    ref={searchInputRef}
                    className='nvmd-ide-filter-input'
                    value={searchQuery}
                    placeholder={t('WebIde-Search-Placeholder')}
                    spellCheck={false}
                    autoComplete='off'
                    onChange={(event) => setSearchQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape' && searchQuery) {
                        event.preventDefault();
                        event.stopPropagation();
                        setSearchQuery('');
                        setSearchHits([]);
                      }
                    }}
                  />
                  {searchQuery && (
                    <button
                      type='button'
                      className='nvmd-ide-filter-clear'
                      title={t('WebIde-Close')}
                      aria-label={t('WebIde-Close')}
                      onClick={() => {
                        setSearchQuery('');
                        setSearchHits([]);
                      }}
                    >
                      <X aria-hidden='true' />
                    </button>
                  )}
                </div>
                <div className='nvmd-ide-search-options'>
                  <button
                    type='button'
                    className={cn(
                      'nvmd-ide-search-option',
                      searchMatchCase && 'is-active',
                    )}
                    title={t('WebIde-Search-MatchCase')}
                    aria-label={t('WebIde-Search-MatchCase')}
                    aria-pressed={searchMatchCase}
                    onClick={() => setSearchMatchCase((value) => !value)}
                  >
                    Aa
                  </button>
                  <button
                    type='button'
                    className={cn(
                      'nvmd-ide-search-option',
                      searchWholeWord && 'is-active',
                    )}
                    title={t('WebIde-Search-WholeWord')}
                    aria-label={t('WebIde-Search-WholeWord')}
                    aria-pressed={searchWholeWord}
                    onClick={() => setSearchWholeWord((value) => !value)}
                  >
                    <span className='nvmd-ide-search-option-word'>ab</span>
                  </button>
                  <span className='nvmd-ide-search-options-hint'>
                    {searchMatchCase || searchWholeWord
                      ? t('WebIde-Search-Options-On')
                      : t('WebIde-Search-Options-Hint')}
                  </span>
                </div>
                <div className='nvmd-ide-replace'>
                  <div className='nvmd-ide-filter'>
                    <Replace aria-hidden='true' />
                    <input
                      className='nvmd-ide-filter-input'
                      value={replaceValue}
                      placeholder={t('WebIde-Replace-Placeholder')}
                      aria-label={t('WebIde-Replace-Placeholder')}
                      spellCheck={false}
                      autoComplete='off'
                      onChange={(event) => setReplaceValue(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape' && replaceValue) {
                          event.preventDefault();
                          event.stopPropagation();
                          setReplaceValue('');
                        }
                      }}
                    />
                    {replaceValue && (
                      <button
                        type='button'
                        className='nvmd-ide-filter-clear'
                        title={t('WebIde-Close')}
                        aria-label={t('WebIde-Close')}
                        onClick={() => setReplaceValue('')}
                      >
                        <X aria-hidden='true' />
                      </button>
                    )}
                  </div>
                  <div className='nvmd-ide-replace-actions'>
                    <button
                      type='button'
                      className='nvmd-ide-replace-btn'
                      disabled={
                        replaceBusy ||
                        !searchQuery.trim() ||
                        !searchHits.some((hit) => hit.line !== null)
                      }
                      onClick={() => {
                        const first = searchHits.find(
                          (hit) => hit.line !== null,
                        );
                        if (first) void replaceHit(first);
                      }}
                    >
                      {t('WebIde-Replace-Button')}
                    </button>
                    <button
                      type='button'
                      className='nvmd-ide-replace-btn is-primary'
                      disabled={
                        replaceBusy ||
                        !searchQuery.trim() ||
                        searchFileCount === 0
                      }
                      onClick={() => void replaceAllHits()}
                    >
                      {t('WebIde-Replace-All')}
                    </button>
                  </div>
                </div>
                <div className='nvmd-ide-search-results'>
                  {searchLoading ? (
                    <p className='nvmd-ide-tree-note'>
                      {t('WebIde-Search-Loading')}
                    </p>
                  ) : !searchQuery.trim() ? (
                    <p className='nvmd-ide-tree-note'>
                      {t('WebIde-Search-Hint')}
                    </p>
                  ) : searchHits.length ? (
                    <>
                      <p className='nvmd-ide-search-count'>
                        {t('WebIde-Search-Results-Grouped', {
                          count: searchHits.length,
                          files: searchFileCount,
                        })}
                      </p>
                      <HitList
                        hits={searchHits}
                        root={root}
                        onPick={(hit) => void openHit(hit)}
                        onReplace={(hit) => void replaceHit(hit)}
                        replaceDisabled={replaceBusy}
                      />
                    </>
                  ) : (
                    <p className='nvmd-ide-tree-note'>
                      {t('WebIde-Search-Empty')}
                    </p>
                  )}
                </div>
              </div>
            ) : activity === 'todos' ? (
              <div className='nvmd-ide-todos'>
                <div className='nvmd-ide-todos-head'>
                  <span className='nvmd-ide-todos-summary'>
                    {t('WebIde-Todos-Summary', {
                      count: todos.length,
                      files: todoGroups.length,
                    })}
                  </span>
                  <button
                    type='button'
                    className='nvmd-ide-icon-btn'
                    title={t('WebIde-Todos-Refresh')}
                    aria-label={t('WebIde-Todos-Refresh')}
                    disabled={todosLoading}
                    onClick={() => setTodoTick((value) => value + 1)}
                  >
                    <RefreshCw
                      className={todosLoading ? 'is-spin' : undefined}
                      aria-hidden='true'
                    />
                  </button>
                </div>
                {todos.length > 0 && (
                  <div className='nvmd-ide-todos-kinds'>
                    {(Object.keys(todoCounts) as IdeTodoKind[]).map((kind) =>
                      todoCounts[kind] > 0 ? (
                        <span
                          key={kind}
                          className={`nvmd-ide-todo-kind is-${kind.toLowerCase()}`}
                        >
                          {kind} {todoCounts[kind]}
                        </span>
                      ) : null,
                    )}
                  </div>
                )}
                {todosError && !todosLoading ? (
                  <p
                    className='nvmd-ide-tree-note nvmd-ide-todos-error'
                    role='alert'
                  >
                    {t('WebIde-Todos-Failed', { error: todosError })}
                  </p>
                ) : todosLoading && !todos.length ? (
                  <p className='nvmd-ide-tree-note'>
                    {t('WebIde-Todos-Loading')}
                  </p>
                ) : todos.length ? (
                  <div className='nvmd-ide-todos-list'>
                    {todoGroups.map((group) => (
                      <section key={group.path} className='nvmd-ide-todo-group'>
                        <div className='nvmd-ide-todo-file' title={group.path}>
                          <FileTypeIcon name={group.name} />
                          <span className='nvmd-ide-todo-file-name'>
                            {group.name}
                          </span>
                          <span className='nvmd-ide-todo-file-path'>
                            {relativeTo(root, group.path)}
                          </span>
                        </div>
                        {group.items.map((item) => (
                          <button
                            key={`${item.line}:${item.column}:${item.text}`}
                            type='button'
                            className='nvmd-ide-todo-item'
                            title={`${item.path}:${item.line} ${item.text}`}
                            onClick={() => void openTodo(item)}
                          >
                            <span
                              className={`nvmd-ide-todo-badge is-${item.kind.toLowerCase()}`}
                            >
                              {item.kind}
                            </span>
                            <span className='nvmd-ide-todo-text'>
                              {item.text || t('WebIde-Todos-NoText')}
                            </span>
                            <span className='nvmd-ide-todo-line'>
                              L{item.line}
                            </span>
                          </button>
                        ))}
                      </section>
                    ))}
                  </div>
                ) : (
                  <p className='nvmd-ide-tree-note'>
                    {t('WebIde-Todos-Empty')}
                  </p>
                )}
              </div>
            ) : activity === 'problems' ? (
              <div className='nvmd-ide-problems'>
                <div className='nvmd-ide-problems-head'>
                  <span className='nvmd-ide-problems-count'>
                    {t('WebIde-Problems-Summary', {
                      errors: problemCounts.errors,
                      warnings: problemCounts.warnings,
                    })}
                  </span>
                  <button
                    type='button'
                    className='nvmd-ide-icon-btn'
                    title={t('WebIde-Problems-Review-Refresh')}
                    aria-label={t('WebIde-Problems-Review-Refresh')}
                    disabled={reviewLoading}
                    onClick={() => {
                      reviewDirtyRef.current = false;
                      setReviewTick((value) => value + 1);
                    }}
                  >
                    <RefreshCw
                      className={reviewLoading ? 'is-spin' : undefined}
                      aria-hidden='true'
                    />
                  </button>
                </div>
                {reviewError && (
                  <p
                    className='nvmd-ide-tree-note nvmd-ide-problems-error'
                    role='alert'
                  >
                    {t('WebIde-Problems-Failed', { error: reviewError })}
                  </p>
                )}
                {reviewLoading && !problems.length ? (
                  <p className='nvmd-ide-tree-note'>
                    {t('WebIde-Problems-Loading')}
                  </p>
                ) : problems.length ? (
                  <div className='nvmd-ide-problems-list'>
                    {problemGroups.map((group) => {
                      const expandedGroup = expandedProblemGroups.has(
                        group.path,
                      );
                      const groupCounts = countIdeProblems(group.items);
                      return (
                        <section
                          key={group.path}
                          className={cn(
                            'nvmd-ide-problem-group',
                            expandedGroup && 'is-expanded',
                          )}
                        >
                          <button
                            type='button'
                            className='nvmd-ide-problem-file'
                            title={`${group.path} · ${t(
                              'WebIde-Problems-Summary',
                              {
                                errors: groupCounts.errors,
                                warnings: groupCounts.warnings,
                              },
                            )}`}
                            aria-expanded={expandedGroup}
                            onClick={() =>
                              setExpandedProblemGroups((previous) => {
                                const next = new Set(previous);
                                if (next.has(group.path)) {
                                  next.delete(group.path);
                                } else {
                                  next.add(group.path);
                                }
                                return next;
                              })
                            }
                          >
                            <ChevronRight
                              className='nvmd-ide-problem-caret'
                              aria-hidden='true'
                            />
                            <FileTypeIcon name={group.name} />
                            <span className='nvmd-ide-problem-file-name'>
                              {group.name}
                            </span>
                            <span className='nvmd-ide-problem-file-path'>
                              {relativeTo(root, group.path)}
                            </span>
                            <span
                              className='nvmd-ide-problem-counts'
                              aria-hidden='true'
                            >
                              <span
                                className={cn(
                                  'nvmd-ide-problem-count',
                                  groupCounts.errors > 0
                                    ? 'is-error'
                                    : 'is-zero',
                                )}
                              >
                                <CircleAlert aria-hidden='true' />
                                <span>{groupCounts.errors}</span>
                              </span>
                              <span
                                className={cn(
                                  'nvmd-ide-problem-count',
                                  groupCounts.warnings > 0
                                    ? 'is-warning'
                                    : 'is-zero',
                                )}
                              >
                                <TriangleAlert aria-hidden='true' />
                                <span>{groupCounts.warnings}</span>
                              </span>
                            </span>
                          </button>
                          {expandedGroup &&
                            group.items.map((item, index) => (
                              <button
                                key={`${item.line}:${item.column}:${index}:${item.message}`}
                                type='button'
                                className='nvmd-ide-problem-item'
                                title={item.message}
                                onClick={() => void openProblem(item)}
                              >
                                <span
                                  className={cn(
                                    'nvmd-ide-problem-badge',
                                    item.severity === 'error'
                                      ? 'is-error'
                                      : 'is-warning',
                                  )}
                                  aria-hidden='true'
                                >
                                  {item.severity === 'error' ? (
                                    <CircleAlert />
                                  ) : (
                                    <TriangleAlert />
                                  )}
                                </span>
                                <span className='nvmd-ide-problem-body'>
                                  <span className='nvmd-ide-problem-message'>
                                    {item.message}
                                  </span>
                                  <span className='nvmd-ide-problem-meta'>
                                    {`${item.source ? `${item.source} · ` : ''}L${item.line}:${item.column}`}
                                  </span>
                                </span>
                              </button>
                            ))}
                        </section>
                      );
                    })}
                  </div>
                ) : reviewError ? null : (
                  <p className='nvmd-ide-problems-empty'>
                    {t('WebIde-Problems-Empty')}
                  </p>
                )}
              </div>
            ) : activity === 'bookmarks' ? (
              <div className='nvmd-ide-bookmarks'>
                {bookmarks.length ? (
                  <>
                    <div className='nvmd-ide-bookmarks-head'>
                      <span>
                        {t('WebIde-Bookmarks-Count', {
                          count: bookmarks.length,
                        })}
                      </span>
                      <button
                        type='button'
                        className='nvmd-ide-bookmarks-clear'
                        onClick={() => clearIdeBookmarks()}
                      >
                        {t('WebIde-Bookmarks-Clear')}
                      </button>
                    </div>
                    <div className='nvmd-ide-bookmarks-list'>
                      {bookmarkGroups.map((group) => (
                        <section
                          key={group.path}
                          className='nvmd-ide-problem-group'
                        >
                          <div
                            className='nvmd-ide-problem-file'
                            title={group.path}
                          >
                            <FileTypeIcon name={group.name} />
                            <span className='nvmd-ide-problem-file-name'>
                              {group.name}
                            </span>
                            <span className='nvmd-ide-problem-file-path'>
                              {relativeTo(root, group.path)}
                            </span>
                          </div>
                          {group.items.map((item) => (
                            <div
                              key={`${item.path}:${item.line}`}
                              className='nvmd-ide-bookmark-row'
                            >
                              <button
                                type='button'
                                className='nvmd-ide-problem-item nvmd-ide-bookmark-item'
                                title={
                                  item.label
                                    ? `L${item.line} · ${item.label}`
                                    : t('WebIde-Bookmark')
                                }
                                onClick={() => void openBookmark(item)}
                              >
                                <span
                                  className='nvmd-ide-bookmark-badge'
                                  aria-hidden='true'
                                >
                                  <Bookmark />
                                </span>
                                <span className='nvmd-ide-problem-body'>
                                  <span className='nvmd-ide-problem-message'>
                                    {item.label || t('WebIde-Bookmark')}
                                  </span>
                                  <span className='nvmd-ide-problem-meta'>
                                    {`L${item.line}`}
                                  </span>
                                </span>
                              </button>
                              <button
                                type='button'
                                className='nvmd-ide-bookmark-remove'
                                title={t('WebIde-Bookmarks-Remove')}
                                aria-label={t('WebIde-Bookmarks-Remove')}
                                onClick={() =>
                                  removeIdeBookmark(item.path, item.line)
                                }
                              >
                                <X aria-hidden='true' />
                              </button>
                            </div>
                          ))}
                        </section>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className='nvmd-ide-problems-empty'>
                    {t('WebIde-Bookmarks-Empty')}
                  </p>
                )}
              </div>
            ) : activity === 'settings' ? (
              <div className='nvmd-ide-settings'>
                <div className='nvmd-ide-settings-scroll'>
                  <p className='nvmd-ide-settings-note'>
                    {t('WebIde-Settings-Note')}
                  </p>
                  <section className='nvmd-ide-settings-section'>
                    <h3 className='nvmd-ide-settings-heading'>
                      {t('WebIde-Settings-Editor')}
                    </h3>
                    <SettingRange
                      label={t('WebIde-Settings-Font-Size')}
                      hint={t('WebIde-Settings-Font-Size-Hint')}
                      value={editorPrefs.fontSize}
                      min={EDITOR_FONT_SIZE_RANGE.min}
                      max={EDITOR_FONT_SIZE_RANGE.max}
                      unit=' px'
                      onChange={(value) => updateEditorPrefs('fontSize', value)}
                    />
                    <SettingRange
                      label={t('WebIde-Settings-Line-Height')}
                      hint={t('WebIde-Settings-Line-Height-Hint')}
                      value={editorPrefs.lineHeight}
                      min={EDITOR_LINE_HEIGHT_RANGE.min}
                      max={EDITOR_LINE_HEIGHT_RANGE.max}
                      unit=' px'
                      onChange={(value) =>
                        updateEditorPrefs('lineHeight', value)
                      }
                    />
                    <div
                      className='nvmd-ide-setting'
                      title={t('WebIde-Settings-Tab-Size-Hint')}
                    >
                      <span className='nvmd-ide-setting-label'>
                        {t('WebIde-Settings-Tab-Size')}
                      </span>
                      <div
                        className='nvmd-ide-segment'
                        role='group'
                        aria-label={t('WebIde-Settings-Tab-Size')}
                      >
                        {EDITOR_TAB_SIZES.map((size) => (
                          <button
                            key={size}
                            type='button'
                            className={cn(
                              'nvmd-ide-segment-btn',
                              editorPrefs.tabSize === size && 'is-active',
                            )}
                            aria-pressed={editorPrefs.tabSize === size}
                            onClick={() => updateEditorPrefs('tabSize', size)}
                          >
                            {size}
                          </button>
                        ))}
                      </div>
                    </div>
                    <SettingToggle
                      label={t('WebIde-Settings-Ligatures')}
                      hint={t('WebIde-Settings-Ligatures-Hint')}
                      checked={editorPrefs.ligatures}
                      onChange={(next) => updateEditorPrefs('ligatures', next)}
                    />
                  </section>
                  <section className='nvmd-ide-settings-section'>
                    <h3 className='nvmd-ide-settings-heading'>
                      {t('WebIde-Settings-Behavior')}
                    </h3>
                    <SettingToggle
                      label={t('WebIde-Settings-Wrap')}
                      hint={t('WebIde-Settings-Wrap-Hint')}
                      checked={editorPrefs.wordWrap}
                      onChange={(next) => updateEditorPrefs('wordWrap', next)}
                    />
                    <SettingToggle
                      label={t('WebIde-Settings-Minimap')}
                      hint={t('WebIde-Settings-Minimap-Hint')}
                      checked={editorPrefs.minimap}
                      onChange={(next) => updateEditorPrefs('minimap', next)}
                    />
                    <SettingToggle
                      label={t('WebIde-Settings-Sticky')}
                      hint={t('WebIde-Settings-Sticky-Hint')}
                      checked={editorPrefs.stickyScroll}
                      onChange={(next) =>
                        updateEditorPrefs('stickyScroll', next)
                      }
                    />
                    <SettingToggle
                      label={t('WebIde-Settings-Smooth')}
                      hint={t('WebIde-Settings-Smooth-Hint')}
                      checked={editorPrefs.smoothScrolling}
                      onChange={(next) =>
                        updateEditorPrefs('smoothScrolling', next)
                      }
                    />
                    <SettingToggle
                      label={t('WebIde-Settings-Brackets')}
                      hint={t('WebIde-Settings-Brackets-Hint')}
                      checked={editorPrefs.bracketColor}
                      onChange={(next) =>
                        updateEditorPrefs('bracketColor', next)
                      }
                    />
                    <SettingToggle
                      label={t('WebIde-Settings-Line-Highlight')}
                      hint={t('WebIde-Settings-Line-Highlight-Hint')}
                      checked={editorPrefs.lineHighlight}
                      onChange={(next) =>
                        updateEditorPrefs('lineHighlight', next)
                      }
                    />
                    <SettingToggle
                      label={t('WebIde-Settings-Suggest')}
                      hint={t('WebIde-Settings-Suggest-Hint')}
                      checked={editorPrefs.autoSuggest}
                      onChange={(next) =>
                        updateEditorPrefs('autoSuggest', next)
                      }
                    />
                  </section>
                  <section className='nvmd-ide-settings-section'>
                    <h3 className='nvmd-ide-settings-heading'>
                      {t('WebIde-Settings-Workspace')}
                    </h3>
                    <SettingToggle
                      label={t('WebIde-Settings-AutoSave')}
                      hint={t('WebIde-Settings-AutoSave-Hint')}
                      checked={editorPrefs.autoSave}
                      onChange={(next) => updateEditorPrefs('autoSave', next)}
                    />
                    <SettingToggle
                      label={t('WebIde-Settings-FormatOnSave')}
                      hint={t('WebIde-Settings-FormatOnSave-Hint')}
                      checked={editorPrefs.formatOnSave}
                      onChange={(next) =>
                        updateEditorPrefs('formatOnSave', next)
                      }
                    />
                    <SettingToggle
                      label={t('WebIde-Settings-TabWrap')}
                      hint={t('WebIde-Settings-TabWrap-Hint')}
                      checked={editorPrefs.tabWrap}
                      onChange={(next) => updateEditorPrefs('tabWrap', next)}
                    />
                    <SettingToggle
                      label={t('WebIde-Settings-Breadcrumbs')}
                      hint={t('WebIde-Settings-Breadcrumbs-Hint')}
                      checked={editorPrefs.breadcrumbs}
                      onChange={(next) =>
                        updateEditorPrefs('breadcrumbs', next)
                      }
                    />
                    <SettingToggle
                      label={t('WebIde-Settings-FlowAnimation')}
                      hint={t('WebIde-Settings-FlowAnimation-Hint')}
                      checked={editorPrefs.flowAnimation}
                      onChange={(next) =>
                        updateEditorPrefs('flowAnimation', next)
                      }
                    />
                  </section>
                </div>
                <div className='nvmd-ide-settings-footer'>
                  <button
                    type='button'
                    className='nvmd-ide-settings-reset'
                    title={t('WebIde-Settings-Reset-Tip')}
                    disabled={isDefaultEditorPrefs(editorPrefs)}
                    onClick={resetEditorPrefs}
                  >
                    <RotateCcw aria-hidden='true' />
                    <span>{t('WebIde-Settings-Reset')}</span>
                  </button>
                </div>
              </div>
            ) : activity === 'plugins' ? (
              <div className='nvmd-ide-plugins'>
                <div className='nvmd-ide-plugins-head'>
                  <label className='nvmd-ide-plugins-search'>
                    <Search aria-hidden='true' />
                    <input
                      type='text'
                      value={pluginFilter}
                      placeholder={t('WebIde-Plugins-Search')}
                      aria-label={t('WebIde-Plugins-Search')}
                      onChange={(event) => setPluginFilter(event.target.value)}
                    />
                    {pluginFilter ? (
                      <button
                        type='button'
                        className='nvmd-ide-plugins-search-clear'
                        title={t('WebIde-Close')}
                        aria-label={t('WebIde-Close')}
                        onClick={() => setPluginFilter('')}
                      >
                        <X aria-hidden='true' />
                      </button>
                    ) : null}
                  </label>
                  <button
                    type='button'
                    className='nvmd-ide-icon-btn nvmd-ide-plugins-reset'
                    title={t('WebIde-Plugins-Reset')}
                    aria-label={t('WebIde-Plugins-Reset')}
                    disabled={isDefaultPluginPrefs(pluginPrefs)}
                    onClick={resetPluginPrefs}
                  >
                    <RotateCcw aria-hidden='true' />
                  </button>
                </div>
                <div className='nvmd-ide-settings-scroll nvmd-ide-plugins-scroll'>
                  <div className='nvmd-ide-plugin-list'>
                    {pluginEntries.map(({ id, label, hint }) => {
                      const enabled = pluginPrefs[id];
                      const Icon = PLUGIN_ICONS[id];
                      return (
                        <div
                          key={id}
                          className={cn(
                            'nvmd-ide-setting',
                            'nvmd-ide-plugin-card',
                            enabled && 'is-on',
                          )}
                          title={hint}
                        >
                          <span
                            className={cn('nvmd-ide-plugin-icon', `is-${id}`)}
                            aria-hidden='true'
                          >
                            <Icon />
                          </span>
                          <div className='nvmd-ide-plugin-main'>
                            <span className='nvmd-ide-setting-label nvmd-ide-plugin-name'>
                              {label}
                            </span>
                            <span className='nvmd-ide-plugin-desc'>{hint}</span>
                          </div>
                          <button
                            type='button'
                            role='switch'
                            aria-checked={enabled}
                            aria-label={label}
                            className={cn(
                              'nvmd-ide-switch',
                              enabled && 'is-on',
                            )}
                            onClick={() => updatePluginPref(id, !enabled)}
                          >
                            <span
                              className='nvmd-ide-switch-thumb'
                              aria-hidden='true'
                            />
                          </button>
                        </div>
                      );
                    })}
                    {!pluginEntries.length && (
                      <p className='nvmd-ide-plugins-empty'>
                        {t('WebIde-Plugins-Empty')}
                      </p>
                    )}
                  </div>
                  <p className='nvmd-ide-plugins-footnote'>
                    <span>
                      {enabledPluginCount}/{IDE_PLUGIN_IDS.length}
                    </span>{' '}
                    · {t('WebIde-Plugins-Note')}
                  </p>
                </div>
                {/* 自定义插件固定贴在面板底部，不随上方内置插件列表滚动 */}
                <div className='nvmd-ide-plugin-custom'>
                  <div className='nvmd-ide-plugin-custom-head'>
                    <span className='nvmd-ide-plugin-custom-title'>
                      <span>{t('WebIde-Plugins-Custom-Title')}</span>
                      <span className='nvmd-ide-plugin-dev'>
                        {t('WebIde-Plugins-Custom-Dev')}
                      </span>
                    </span>
                    <span className='nvmd-ide-plugin-custom-head-actions'>
                      <button
                        type='button'
                        className='nvmd-ide-plugin-custom-tpl'
                        title={t('WebIde-Plugins-Custom-Template')}
                        aria-label={t('WebIde-Plugins-Custom-Template')}
                        onClick={handleDownloadPluginTemplate}
                      >
                        <Download aria-hidden='true' />
                      </button>
                      <span className='nvmd-ide-plugin-badge'>
                        {t('WebIde-Plugins-Custom-Count', {
                          count: customPlugins.length,
                        })}
                      </span>
                    </span>
                  </div>
                  <button
                    type='button'
                    className='nvmd-ide-plugins-upload'
                    onClick={() => pluginUploadRef.current?.click()}
                  >
                    <span className='nvmd-ide-plugins-upload-icon'>
                      <Upload aria-hidden='true' />
                    </span>
                    <span className='nvmd-ide-plugins-upload-main'>
                      <span className='nvmd-ide-plugins-upload-title'>
                        {t('WebIde-Plugins-Upload')}
                      </span>
                      <span className='nvmd-ide-plugins-upload-hint'>
                        {t('WebIde-Plugins-Upload-Hint')}
                      </span>
                    </span>
                  </button>
                  <input
                    ref={pluginUploadRef}
                    type='file'
                    accept='.json,.nvmd-plugin,.code-snippets,application/json'
                    className='nvmd-ide-plugins-upload-input'
                    tabIndex={-1}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (!file) return;
                      void handleCustomPluginUpload(file);
                    }}
                  />
                  <p className='nvmd-ide-plugin-dev-note' role='note'>
                    <TriangleAlert aria-hidden='true' />
                    <span>{t('WebIde-Plugins-Custom-Dev-Note')}</span>
                  </p>
                  <button
                    type='button'
                    className='nvmd-ide-plugin-guide-open'
                    onClick={() => setPluginExampleOpen(true)}
                  >
                    <Info aria-hidden='true' />
                    <span>{t('WebIde-Plugins-Custom-Example-Open')}</span>
                    <ChevronRight aria-hidden='true' />
                  </button>
                  {customPluginConflicts.length ? (
                    <p
                      className='nvmd-ide-custom-conflict'
                      title={customPluginConflicts
                        .map(
                          (item) =>
                            `${item.prefix} · ${item.plugins
                              .map((plugin) => plugin.name)
                              .join(' / ')}`,
                        )
                        .join('\n')}
                    >
                      <TriangleAlert aria-hidden='true' />
                      <span>
                        {t('WebIde-Plugins-Custom-Conflict', {
                          count: customPluginConflicts.length,
                        })}
                      </span>
                    </p>
                  ) : null}
                  {customPlugins.length ? (
                    <div className='nvmd-ide-custom-list'>
                      {customPlugins.map((plugin) => (
                        <div
                          key={plugin.id}
                          className={cn(
                            'nvmd-ide-custom-item',
                            plugin.enabled && 'is-on',
                          )}
                          title={[
                            plugin.name,
                            plugin.version ? `v${plugin.version}` : '',
                            plugin.author,
                            plugin.description,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        >
                          <div className='nvmd-ide-custom-main'>
                            <span className='nvmd-ide-custom-name'>
                              {plugin.name}
                            </span>
                            <span className='nvmd-ide-custom-meta'>
                              {plugin.version
                                ? t('WebIde-Plugins-Custom-Meta-Version', {
                                    version: plugin.version,
                                    snippets: plugin.snippets.length,
                                    languages: plugin.languages.join(' · '),
                                  })
                                : t('WebIde-Plugins-Custom-Meta', {
                                    snippets: plugin.snippets.length,
                                    languages: plugin.languages.join(' · '),
                                  })}
                            </span>
                          </div>
                          <button
                            type='button'
                            role='switch'
                            aria-checked={plugin.enabled}
                            aria-label={plugin.name}
                            className={cn(
                              'nvmd-ide-switch',
                              plugin.enabled && 'is-on',
                            )}
                            onClick={() => toggleCustomPlugin(plugin.id)}
                          >
                            <span
                              className='nvmd-ide-switch-thumb'
                              aria-hidden='true'
                            />
                          </button>
                          <button
                            type='button'
                            className='nvmd-ide-custom-export'
                            title={t('WebIde-Plugins-Custom-Export')}
                            aria-label={t('WebIde-Plugins-Custom-Export')}
                            onClick={() => handleExportCustomPlugin(plugin)}
                          >
                            <Download aria-hidden='true' />
                          </button>
                          <button
                            type='button'
                            className='nvmd-ide-custom-remove'
                            title={t('WebIde-Plugins-Custom-Remove')}
                            aria-label={t('WebIde-Plugins-Custom-Remove')}
                            onClick={() => removeCustomPlugin(plugin.id)}
                          >
                            <Trash2 aria-hidden='true' />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className='nvmd-ide-custom-empty'>
                      {t('WebIde-Plugins-Custom-Empty')}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className='nvmd-ide-source'>
                <div className='nvmd-ide-source-head'>
                  <button
                    type='button'
                    className='nvmd-ide-source-branch'
                    title={t('WebIde-Git-Branch')}
                    aria-haspopup='menu'
                    disabled={!git.available || gitBusy}
                    onClick={openBranchMenu}
                  >
                    <GitBranch aria-hidden='true' />
                    <span>{git.available ? git.branch || 'HEAD' : '—'}</span>
                    <ChevronRight
                      className='nvmd-ide-caret is-open'
                      aria-hidden='true'
                    />
                  </button>
                  <div className='nvmd-ide-source-head-actions'>
                    <button
                      type='button'
                      className='nvmd-ide-icon-btn'
                      title={t('WebIde-Git-History')}
                      aria-label={t('WebIde-Git-History')}
                      disabled={!git.available}
                      onClick={() => void openHistory(null)}
                    >
                      <History aria-hidden='true' />
                    </button>
                    <button
                      type='button'
                      className='nvmd-ide-icon-btn'
                      title={t('WebIde-Git-Refresh')}
                      aria-label={t('WebIde-Git-Refresh')}
                      onClick={() => void refreshGit()}
                    >
                      <RefreshCw aria-hidden='true' />
                    </button>
                  </div>
                </div>
                {!git.available ? (
                  <p className='nvmd-ide-tree-note'>
                    {t('WebIde-Git-Unavailable')}
                  </p>
                ) : (
                  <>
                    <div className='nvmd-ide-git-toolbar'>
                      <span className='nvmd-ide-git-count'>
                        {t('WebIde-Git-Changes-Count', {
                          count: git.entries.length,
                        })}
                      </span>
                      <button
                        type='button'
                        className='nvmd-ide-icon-btn'
                        title={t('WebIde-Git-Pull')}
                        aria-label={t('WebIde-Git-Pull')}
                        disabled={gitBusy}
                        onClick={() => void runGitSync('pull')}
                      >
                        <ArrowDownToLine aria-hidden='true' />
                      </button>
                      <button
                        type='button'
                        className='nvmd-ide-icon-btn'
                        title={t('WebIde-Git-Push')}
                        aria-label={t('WebIde-Git-Push')}
                        disabled={gitBusy}
                        onClick={() => void runGitSync('push')}
                      >
                        <ArrowUpFromLine aria-hidden='true' />
                      </button>
                      <button
                        type='button'
                        className='nvmd-ide-icon-btn'
                        title={t('WebIde-Git-Rollback')}
                        aria-label={t('WebIde-Git-Rollback')}
                        disabled={gitBusy || gitSelectedPaths.length === 0}
                        onClick={() => void discardGitPaths(gitSelectedPaths)}
                      >
                        <RotateCcw aria-hidden='true' />
                      </button>
                    </div>
                    <div className='nvmd-ide-git-list'>
                      {git.entries.length === 0 ? (
                        <p className='nvmd-ide-tree-note'>
                          {t('WebIde-Git-No-Changes')}
                        </p>
                      ) : (
                        <>
                          <label className='nvmd-ide-git-all'>
                            <input
                              type='checkbox'
                              className='nvmd-ide-git-check'
                              checked={allGitSelected}
                              ref={(element) => {
                                if (element) {
                                  element.indeterminate = someGitSelected;
                                }
                              }}
                              onChange={toggleAllGitSelected}
                            />
                            <span>{t('WebIde-Git-Select-All')}</span>
                          </label>
                          <ul className='nvmd-ide-git-items'>
                            {git.entries.map((item) => (
                              <li
                                key={`${item.status}:${item.path}`}
                                className='nvmd-ide-git-item'
                              >
                                <div
                                  className='nvmd-ide-git-row'
                                  title={item.path}
                                >
                                  <input
                                    type='checkbox'
                                    className='nvmd-ide-git-check'
                                    checked={gitSelected.has(item.path)}
                                    aria-label={item.path}
                                    onChange={() =>
                                      toggleGitSelected(item.path)
                                    }
                                  />
                                  <span
                                    className={cn(
                                      'nvmd-ide-git-badge',
                                      `is-${item.status.toLowerCase()}`,
                                    )}
                                    title={t(gitStatusTitle(item.status))}
                                  >
                                    {item.status}
                                  </span>
                                  <button
                                    type='button'
                                    className='nvmd-ide-git-name'
                                    title={item.path}
                                    onClick={() => void openGitEntry(item)}
                                  >
                                    {baseName(item.path)}
                                  </button>
                                  <span className='nvmd-ide-source-rel'>
                                    {relativeTo(root, item.path)}
                                  </span>
                                  <div className='nvmd-ide-git-row-actions'>
                                    <button
                                      type='button'
                                      className='nvmd-ide-row-action'
                                      title={t('WebIde-Git-Diff')}
                                      aria-label={t('WebIde-Git-Diff')}
                                      onClick={() => void openGitDiff(item)}
                                    >
                                      <FileDiff aria-hidden='true' />
                                    </button>
                                    <button
                                      type='button'
                                      className='nvmd-ide-row-action'
                                      title={t('WebIde-Git-Show-History')}
                                      aria-label={t('WebIde-Git-Show-History')}
                                      onClick={() =>
                                        void openHistory(item.path)
                                      }
                                    >
                                      <History aria-hidden='true' />
                                    </button>
                                    <button
                                      type='button'
                                      className='nvmd-ide-row-action is-danger'
                                      title={t('WebIde-Git-Rollback-Action')}
                                      aria-label={t(
                                        'WebIde-Git-Rollback-Action',
                                      )}
                                      onClick={() =>
                                        void discardGitPaths([item.path])
                                      }
                                    >
                                      <Undo2 aria-hidden='true' />
                                    </button>
                                  </div>
                                </div>
                              </li>
                            ))}
                          </ul>
                        </>
                      )}
                    </div>
                    <div className='nvmd-ide-commit'>
                      <textarea
                        className='nvmd-ide-commit-msg'
                        value={commitMessage}
                        placeholder={t('WebIde-Git-Message-Placeholder')}
                        aria-label={t('WebIde-Git-Message-Placeholder')}
                        spellCheck={false}
                        rows={3}
                        disabled={gitBusy}
                        onChange={(event) =>
                          setCommitMessage(event.target.value)
                        }
                        onKeyDown={(event) => {
                          if (
                            (event.metaKey || event.ctrlKey) &&
                            event.key === 'Enter' &&
                            !event.nativeEvent.isComposing
                          ) {
                            event.preventDefault();
                            void runGitCommit(false);
                          }
                        }}
                      />
                      <div className='nvmd-ide-commit-actions'>
                        <button
                          type='button'
                          className='nvmd-ide-action is-primary'
                          disabled={gitBusy}
                          onClick={() => void runGitCommit(false)}
                        >
                          {t('WebIde-Git-Commit')}
                        </button>
                        <button
                          type='button'
                          className='nvmd-ide-action'
                          disabled={gitBusy}
                          onClick={() => void runGitCommit(true)}
                        >
                          {t('WebIde-Git-Commit-Push')}
                        </button>
                        <button
                          type='button'
                          className={cn(
                            'nvmd-ide-action',
                            amend && 'is-toggled',
                          )}
                          aria-pressed={amend}
                          disabled={gitBusy}
                          onClick={() => setAmend((value) => !value)}
                        >
                          {t('WebIde-Git-Amend')}
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </aside>
        <div
          className={cn('nvmd-ide-splitter', resizingSide && 'is-resizing')}
          role='separator'
          aria-orientation='vertical'
          aria-label={t('WebIde-Side-Resize')}
          aria-valuemin={SIDE_MIN_WIDTH}
          aria-valuenow={sideWidth}
          title={t('WebIde-Side-Resize')}
          onPointerDown={startSideResize}
        >
          <span className='nvmd-ide-splitter-grip' aria-hidden='true' />
        </div>

        <section className='nvmd-ide-main'>
          <div
            className={cn(
              'nvmd-ide-editors',
              splitPane &&
                (splitPane.direction === 'row' ? 'is-row' : 'is-column'),
            )}
          >
            <div className='nvmd-ide-group'>
              <div
                className={cn(
                  'nvmd-ide-tabbar',
                  editorPrefs.tabWrap && 'is-wrap',
                )}
                data-tauri-drag-region
              >
                <div
                  className='nvmd-ide-tabs'
                  role='tablist'
                  data-tauri-drag-region
                >
                  {tabs.map((tab) => {
                    const active = tab.path === activePath;
                    return (
                      <div
                        key={tab.path}
                        className={cn(
                          'nvmd-ide-tab',
                          active && 'is-active',
                          tab.external && 'is-external',
                          tabDrag?.path === tab.path && 'is-dragging',
                          tabDrag?.over === tab.path &&
                            (tabDrag.side === 'before'
                              ? 'is-drop-before'
                              : 'is-drop-after'),
                        )}
                        draggable
                        data-path={tab.path}
                        onContextMenu={(event) => openTabMenu(event, tab.path)}
                        onDragStart={(event) => startTabDrag(event, tab.path)}
                        onDragOver={(event) => dragTabOver(event, tab.path)}
                        onDrop={(event) => {
                          event.preventDefault();
                          const fromPath = tabDragRef.current?.path;
                          if (fromPath)
                            finishTabDrag(fromPath, tab.path, event.clientX);
                        }}
                        onDragEnd={(event) =>
                          finishTabDrag(
                            tab.path,
                            tabDragRef.current?.over ?? null,
                            event.clientX,
                          )
                        }
                      >
                        <button
                          type='button'
                          role='tab'
                          aria-selected={active}
                          className='nvmd-ide-tab-main'
                          title={
                            tab.external
                              ? `${
                                  virtualPathsRef.current.has(tab.path)
                                    ? t('WebIde-Temp-Browser-Tooltip')
                                    : t('WebIde-Temp-Tooltip')
                                } · ${tab.path}`
                              : tab.path
                          }
                          draggable={false}
                          onClick={() => setActivePath(tab.path)}
                        >
                          <FileTypeIcon name={tab.name} />
                          <span className='nvmd-ide-tab-name'>{tab.name}</span>
                          {tab.external && (
                            <span className='nvmd-ide-tab-external'>
                              {t('WebIde-Temp-Badge')}
                            </span>
                          )}
                          {tab.dirty && (
                            <span
                              className='nvmd-ide-tab-dot'
                              title={t('WebIde-Unsaved')}
                              aria-hidden='true'
                            />
                          )}
                        </button>
                        <button
                          type='button'
                          className='nvmd-ide-tab-close'
                          title={t('WebIde-Close-Tab')}
                          aria-label={t('WebIde-Close-Tab')}
                          draggable={false}
                          onClick={() => closeTab(tab.path)}
                        >
                          <X aria-hidden='true' />
                        </button>
                      </div>
                    );
                  })}
                </div>
                <div className='nvmd-ide-tabbar-actions' data-tauri-drag-region>
                  <IdeRunControl root={root} />
                  <button
                    type='button'
                    className='nvmd-ide-icon-btn'
                    title={`${t('WebIde-Cmd-Commands')} (${modKeyLabel}Shift+P)`}
                    aria-label={t('WebIde-Cmd-Commands')}
                    onClick={() => openPalette('commands')}
                  >
                    <Command aria-hidden='true' />
                  </button>
                  <button
                    type='button'
                    className='nvmd-ide-icon-btn'
                    title={t('WebIde-Cmd-Shortcuts')}
                    aria-label={t('WebIde-Cmd-Shortcuts')}
                    onClick={() => setShortcutHelp(true)}
                  >
                    <Keyboard aria-hidden='true' />
                  </button>
                  <button
                    type='button'
                    className='nvmd-ide-icon-btn nvmd-ide-manual-btn'
                    title={t('WebIde-Manual-Title')}
                    aria-label={t('WebIde-Manual-Title')}
                    onClick={openManual}
                  >
                    <BookOpen aria-hidden='true' />
                  </button>
                  {activeTab && previewable && (
                    <button
                      type='button'
                      className={cn(
                        'nvmd-ide-icon-btn',
                        previewOpen && 'is-active',
                      )}
                      title={
                        previewOpen
                          ? t('WebIde-Preview-Hide')
                          : t('WebIde-Preview-Show')
                      }
                      aria-label={t('WebIde-Preview')}
                      aria-pressed={previewOpen}
                      onClick={togglePreview}
                    >
                      <Eye aria-hidden='true' />
                    </button>
                  )}
                  {activeTab && !activeIsImage && (
                    <button
                      type='button'
                      className={cn(
                        'nvmd-ide-icon-btn',
                        outlineOpen && 'is-active',
                      )}
                      title={t('WebIde-Outline')}
                      aria-label={t('WebIde-Outline')}
                      aria-pressed={outlineOpen}
                      onClick={() => setOutlineOpen((value) => !value)}
                    >
                      <ListTree aria-hidden='true' />
                    </button>
                  )}
                  {appWindow && (
                    <div className='nvmd-ide-win-controls'>
                      <button
                        type='button'
                        className='nvmd-ide-win-btn is-min'
                        title={t('WebIde-Window-Minimize')}
                        aria-label={t('WebIde-Window-Minimize')}
                        onClick={() => void appWindow.minimize()}
                      >
                        <svg viewBox='0 0 12 12' aria-hidden='true'>
                          <path d='M3.1 6h5.8' />
                        </svg>
                      </button>
                      <button
                        type='button'
                        className='nvmd-ide-win-btn is-zoom'
                        title={
                          windowMaximized
                            ? t('WebIde-Window-Restore')
                            : t('WebIde-Window-Maximize')
                        }
                        aria-label={
                          windowMaximized
                            ? t('WebIde-Window-Restore')
                            : t('WebIde-Window-Maximize')
                        }
                        onClick={() => void appWindow.toggleMaximize()}
                      >
                        <svg viewBox='0 0 12 12' aria-hidden='true'>
                          {windowMaximized ? (
                            <path d='M9 3 6.5 5.5M6.5 3.4V5.5H8.6M3 9 5.5 6.5M5.5 8.6V6.5H3.4' />
                          ) : (
                            <path d='M6.3 5.7 9 3M6.9 3H9V5.1M5.7 6.3 3 9M5.1 9H3V6.9' />
                          )}
                        </svg>
                      </button>
                      <button
                        type='button'
                        className='nvmd-ide-win-btn is-close'
                        title={t('WebIde-Window-Close')}
                        aria-label={t('WebIde-Window-Close')}
                        onClick={() => void appWindow.close()}
                      >
                        <svg viewBox='0 0 12 12' aria-hidden='true'>
                          <path d='M3.4 3.4 8.6 8.6M8.6 3.4 3.4 8.6' />
                        </svg>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {editorPrefs.breadcrumbs && activeTab && (
                <nav
                  className='nvmd-ide-crumbs'
                  aria-label={t('WebIde-Breadcrumbs')}
                >
                  <span
                    className='nvmd-ide-crumb is-file'
                    title={activeTab.path}
                  >
                    {activeTab.name}
                  </span>
                  {crumbSymbols.map((symbol, index) => (
                    <span
                      key={`${symbol.line}-${symbol.name}-${index}`}
                      className='nvmd-ide-crumb'
                      title={`${symbol.name} · L${symbol.line}`}
                    >
                      <ChevronRight aria-hidden='true' />
                      <button
                        type='button'
                        onClick={() => jumpToLine(symbol.line)}
                      >
                        {symbol.name}
                      </button>
                    </span>
                  ))}
                </nav>
              )}

              <div className='nvmd-ide-work'>
                <div
                  className='nvmd-ide-stage'
                  onDragOver={(event) => {
                    const path = tabDragRef.current?.path;
                    if (!path) return;
                    const rect = event.currentTarget.getBoundingClientRect();
                    if (!rect.width || !rect.height) return;
                    const xRatio = (event.clientX - rect.left) / rect.width;
                    const yRatio = (event.clientY - rect.top) / rect.height;
                    if (xRatio < 0.22 || xRatio > 0.78 || yRatio > 0.78) {
                      event.preventDefault();
                      event.dataTransfer.dropEffect = 'move';
                    }
                  }}
                  onDrop={(event) => {
                    const path =
                      tabDragRef.current?.path ||
                      event.dataTransfer.getData('text/plain');
                    if (!path) return;
                    const rect = event.currentTarget.getBoundingClientRect();
                    if (!rect.width || !rect.height) return;
                    const xRatio = (event.clientX - rect.left) / rect.width;
                    const yRatio = (event.clientY - rect.top) / rect.height;
                    if (yRatio > 0.78) {
                      event.preventDefault();
                      splitActiveTab('column', false, path);
                    } else if (xRatio < 0.22 || xRatio > 0.78) {
                      event.preventDefault();
                      splitActiveTab('row', false, path);
                    }
                    tabDragRef.current = null;
                    setTabDrag(null);
                  }}
                >
                  <div ref={containerRef} className='nvmd-ide-editor' />
                  {activeTab && activeIsImage && (
                    <IdeImageView
                      key={activeTab.path}
                      path={activeTab.path}
                      name={activeTab.name}
                      src={externalImageSrcRef.current.get(activeTab.path)}
                    />
                  )}
                  {!activeTab && (
                    <div className='nvmd-ide-empty'>
                      <span className='nvmd-ide-empty-mark' aria-hidden='true'>
                        <Code2 />
                      </span>
                      <p>{t('WebIde-Empty')}</p>
                      <span>{t('WebIde-Empty-Hint')}</span>
                    </div>
                  )}
                  {outlineOpen && activeTab && !activeIsImage && (
                    <aside
                      className='nvmd-ide-outline'
                      aria-label={t('WebIde-Outline')}
                    >
                      <div className='nvmd-ide-outline-head'>
                        <span>{t('WebIde-Outline')}</span>
                        <button
                          type='button'
                          className='nvmd-ide-icon-btn'
                          title={t('WebIde-Close')}
                          aria-label={t('WebIde-Close')}
                          onClick={() => setOutlineOpen(false)}
                        >
                          <X aria-hidden='true' />
                        </button>
                      </div>
                      {outlineSymbols.length ? (
                        <div className='nvmd-ide-outline-list'>
                          {outlineSymbols.map((symbol, index) => (
                            <button
                              key={`${symbol.line}-${symbol.name}-${index}`}
                              type='button'
                              className='nvmd-ide-outline-item'
                              style={{
                                paddingLeft:
                                  10 + Math.min(symbol.depth, 4) * 10,
                              }}
                              title={`${symbol.name} · L${symbol.line}`}
                              onClick={() => jumpToLine(symbol.line)}
                            >
                              <span className='nvmd-ide-outline-kind'>
                                {outlineKindGlyph[symbol.kind] ?? '·'}
                              </span>
                              <span className='nvmd-ide-outline-name'>
                                {symbol.name}
                              </span>
                              <span className='nvmd-ide-outline-line'>
                                {symbol.line}
                              </span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className='nvmd-ide-outline-empty'>
                          {t('WebIde-Outline-Empty')}
                        </p>
                      )}
                    </aside>
                  )}
                </div>
                {previewOpen && activeTab && previewable && (
                  <aside
                    className='nvmd-ide-preview'
                    aria-label={t('WebIde-Preview')}
                  >
                    <div className='nvmd-ide-preview-head'>
                      <span>
                        {activeLanguage === 'markdown'
                          ? t('WebIde-Preview-Markdown')
                          : t('WebIde-Preview-Html')}
                      </span>
                      <button
                        type='button'
                        className='nvmd-ide-icon-btn'
                        title={t('WebIde-Close')}
                        aria-label={t('WebIde-Close')}
                        onClick={closePreview}
                      >
                        <X aria-hidden='true' />
                      </button>
                    </div>
                    <div className='nvmd-ide-preview-body'>
                      {activeLanguage === 'markdown' ? (
                        <>
                          {markdownHeadings.length > 0 && (
                            <nav
                              className='nvmd-ide-md-toc'
                              aria-label={t('WebIde-Markdown-Toc')}
                            >
                              {markdownHeadings.map((heading, index) => (
                                <button
                                  key={heading.id}
                                  type='button'
                                  className={cn(
                                    'nvmd-ide-md-toc-item',
                                    `is-h${heading.level}`,
                                    index === activeTocIndex && 'is-active',
                                  )}
                                  title={heading.text}
                                  onClick={() => scrollToMarkdownHeading(index)}
                                >
                                  {heading.text}
                                </button>
                              ))}
                            </nav>
                          )}
                          <div
                            ref={previewScrollRef}
                            className='nvmd-ide-preview-markdown'
                            onScroll={handlePreviewScroll}
                          >
                            <ReactMarkdown
                              remarkPlugins={[remarkGfm]}
                              rehypePlugins={[rehypeRaw]}
                              components={markdownComponents}
                            >
                              {activeText}
                            </ReactMarkdown>
                          </div>
                        </>
                      ) : (
                        <iframe
                          className='nvmd-ide-preview-frame'
                          title={t('WebIde-Preview-Html')}
                          sandbox='allow-scripts allow-modals allow-forms'
                          srcDoc={activeText}
                        />
                      )}
                    </div>
                  </aside>
                )}
              </div>
            </div>
            {splitPane && (
              <div className='nvmd-ide-group nvmd-ide-group--split'>
                <div className='nvmd-ide-tabbar' data-tauri-drag-region>
                  <div
                    className='nvmd-ide-tabs'
                    role='tablist'
                    data-tauri-drag-region
                  >
                    <div className='nvmd-ide-tab is-active'>
                      <button
                        type='button'
                        role='tab'
                        aria-selected
                        className='nvmd-ide-tab-main'
                        title={splitPane.path}
                      >
                        <FileTypeIcon name={splitPane.name} />
                        <span className='nvmd-ide-tab-name'>
                          {splitPane.name}
                        </span>
                        {splitPane.dirty && (
                          <span
                            className='nvmd-ide-tab-dot'
                            title={t('WebIde-Unsaved')}
                            aria-hidden='true'
                          />
                        )}
                      </button>
                      <button
                        type='button'
                        className='nvmd-ide-tab-close'
                        title={t('WebIde-Split-Close')}
                        aria-label={t('WebIde-Split-Close')}
                        onClick={closeSplitPane}
                      >
                        <X aria-hidden='true' />
                      </button>
                    </div>
                    <select
                      className='nvmd-ide-split-pick'
                      title={t('WebIde-Split-Pick')}
                      aria-label={t('WebIde-Split-Pick')}
                      value={splitPane.path}
                      onChange={(event) => switchSplitFile(event.target.value)}
                    >
                      {!tabs.some((tab) => tab.path === splitPane.path) && (
                        <option value={splitPane.path}>{splitPane.name}</option>
                      )}
                      {tabs
                        .filter((tab) => tab.language !== 'image')
                        .map((tab) => (
                          <option key={tab.path} value={tab.path}>
                            {tab.name}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
                <div className='nvmd-ide-stage'>
                  <div ref={splitContainerRef} className='nvmd-ide-editor' />
                </div>
              </div>
            )}
          </div>

          <footer className='nvmd-ide-status'>
            <button
              type='button'
              className={cn('nvmd-ide-status-btn', !collapsed && 'is-active')}
              title={t('WebIde-Terminal')}
              onClick={() => setCollapsed?.(!collapsed)}
            >
              <PanelBottom aria-hidden='true' />
              <span className='nvmd-ide-status-label'>
                {t('WebIde-Terminal')}
              </span>
            </button>
            {openProjectTerminal && (
              <button
                type='button'
                className='nvmd-ide-status-btn'
                title={t('WebIde-New-Terminal')}
                onClick={() =>
                  openProjectTerminal({
                    path: root,
                    name: baseName(root),
                    newTab: true,
                  })
                }
              >
                <SquareTerminal aria-hidden='true' />
                <span className='nvmd-ide-status-label'>
                  {t('WebIde-New-Terminal')}
                </span>
              </button>
            )}
            <span
              className='nvmd-ide-status-path'
              title={activeTab?.path ?? root}
            >
              {activeRelPath}
            </span>
            <span className='nvmd-ide-status-spacer' />
            {latestPreviewUrl && (
              <div className='nvmd-ide-status-ports'>
                <button
                  type='button'
                  className='nvmd-ide-status-btn nvmd-ide-status-preview'
                  title={t('WebIde-Preview-Url-Open', {
                    url: latestPreviewUrl.url,
                  })}
                  aria-label={t('WebIde-Preview-Url-Open', {
                    url: latestPreviewUrl.url,
                  })}
                  onClick={() => openPreviewUrl(latestPreviewUrl.url)}
                >
                  <Globe aria-hidden='true' />
                  <span>{latestPreviewUrl.host}</span>
                </button>
                <button
                  type='button'
                  className='nvmd-ide-status-ports-toggle'
                  title={t('WebIde-Ports-Panel')}
                  aria-label={t('WebIde-Ports-Panel')}
                  aria-expanded={portMenuOpen}
                  onClick={() => setPortMenuOpen((value) => !value)}
                >
                  <ChevronDown aria-hidden='true' />
                </button>
                {portMenuOpen && (
                  <div className='nvmd-ide-port-menu' role='menu'>
                    {previewUrls.map((item) => (
                      <div key={item.url} className='nvmd-ide-port-row'>
                        <button
                          type='button'
                          className='nvmd-ide-port-open'
                          title={item.url}
                          onClick={() => openPreviewUrl(item.url)}
                        >
                          <Globe aria-hidden='true' />
                          <span>{item.host}</span>
                        </button>
                        <button
                          type='button'
                          className='nvmd-ide-port-kill'
                          disabled={portBusy === item.host}
                          title={t('WebIde-Port-Kill')}
                          aria-label={t('WebIde-Port-Kill')}
                          onClick={() => void killPortProcess(item.host)}
                        >
                          <X aria-hidden='true' />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            <button
              type='button'
              className={cn(
                'nvmd-ide-status-btn nvmd-ide-status-problems',
                activity === 'problems' && 'is-active',
              )}
              title={t('WebIde-Problems-Summary', {
                errors: problemCounts.errors,
                warnings: problemCounts.warnings,
              })}
              aria-label={t('WebIde-Activity-Problems')}
              onClick={() => switchActivity('problems')}
            >
              <span
                className={cn(
                  'nvmd-ide-status-count',
                  problemCounts.errors > 0 ? 'is-error' : 'is-zero',
                )}
              >
                <CircleAlert aria-hidden='true' />
                <span>{problemCounts.errors}</span>
              </span>
              <span
                className={cn(
                  'nvmd-ide-status-count',
                  problemCounts.warnings > 0 ? 'is-warning' : 'is-zero',
                )}
              >
                <TriangleAlert aria-hidden='true' />
                <span>{problemCounts.warnings}</span>
              </span>
            </button>
            {activeTab?.dirty && (
              <span className='nvmd-ide-status-dirty'>
                {t('WebIde-Unsaved')}
              </span>
            )}
            {activeTab && (
              <span className='nvmd-ide-status-language'>
                {languageLabel(activeTab.language)}
              </span>
            )}
            {activeTab && !activeIsImage && (
              <span className='nvmd-ide-status-position'>
                {t('WebIde-Status-Position', {
                  line: cursor.line,
                  column: cursor.column,
                })}
              </span>
            )}
            <button
              type='button'
              className='nvmd-ide-status-btn nvmd-ide-status-btn--text'
              title={t('WebIde-Settings-Font-Size')}
              onClick={() => switchActivity('settings')}
            >
              {editorPrefs.fontSize}px
            </button>
            <span className='nvmd-ide-status-encoding'>UTF-8</span>
            <IdeUptime />
          </footer>
        </section>
      </div>

      {editorMenu && (
        <div
          className='nvmd-ide-menu nvmd-ide-menu--editor'
          role='menu'
          style={{ left: editorMenu.x, top: editorMenu.y }}
          onContextMenu={(event) => event.preventDefault()}
        >
          <MenuButton
            label={t('WebIde-Menu-ChangeAll')}
            icon={menuGlyph(Replace)}
            shortcut={`${modKeyLabel}F2`}
            onClick={() => runEditorContextAction('editor.action.changeAll')}
          />
          <MenuButton
            label={t('WebIde-Cmd-Format')}
            icon={menuGlyph(AlignLeft)}
            shortcut='Shift+Alt+F'
            onClick={() =>
              runEditorContextAction('editor.action.formatDocument')
            }
          />
          <div className='nvmd-ide-menu-sep' role='separator' />
          <MenuButton
            label={t('WebIde-Cmd-ToggleBookmark')}
            icon={menuGlyph(Bookmark)}
            shortcut='Alt+B'
            onClick={() => {
              const editor = editorMenu.editor;
              setEditorMenu(null);
              toggleBookmarkAtCursor(editor);
            }}
          />
          <MenuButton
            label={t('WebIde-Cmd-NextBookmark')}
            icon={menuGlyph(Bookmark)}
            onClick={() => {
              setEditorMenu(null);
              jumpBookmark(1);
            }}
          />
          <div className='nvmd-ide-menu-sep' role='separator' />
          <MenuButton
            label={t('Cut')}
            icon={menuGlyph(Scissors)}
            shortcut={`${modKeyLabel}X`}
            onClick={() =>
              runEditorContextAction('editor.action.clipboardCutAction')
            }
          />
          <MenuButton
            label={t('Copy')}
            icon={menuGlyph(Copy)}
            shortcut={`${modKeyLabel}C`}
            onClick={() =>
              runEditorContextAction('editor.action.clipboardCopyAction')
            }
          />
          <MenuButton
            label={t('Paste')}
            icon={menuGlyph(ClipboardPaste)}
            shortcut={`${modKeyLabel}V`}
            onClick={() =>
              runEditorContextAction('editor.action.clipboardPasteAction')
            }
          />
          <div className='nvmd-ide-menu-sep' role='separator' />
          <MenuButton
            label={t('WebIde-Menu-CommandPalette')}
            icon={menuGlyph(Command)}
            shortcut='F1'
            onClick={() => {
              setEditorMenu(null);
              openPalette('commands');
            }}
          />
        </div>
      )}

      {menu && (
        <div
          className={cn(
            'nvmd-ide-menu',
            menu.kind === 'new' && 'nvmd-ide-menu--list',
          )}
          role='menu'
          style={menuStyle}
          onContextMenu={(event) => event.preventDefault()}
        >
          {menu.kind === 'new' ? (
            <NewEntryMenuItems
              onPick={(template) => openNewPrompt(menuDir, template)}
            />
          ) : menu.kind === 'root' ? (
            <>
              <div
                className={cn('nvmd-ide-menu-group', submenuOpen && 'is-open')}
              >
                <MenuButton
                  label={t('WebIde-New')}
                  icon={menuGlyph(FilePlus)}
                  arrow
                  onClick={() => setSubmenuOpen(true)}
                />
                <div
                  className='nvmd-ide-menu nvmd-ide-menu-sub'
                  role='menu'
                  style={menuSubStyle}
                >
                  <NewEntryMenuItems
                    onPick={(template) => openNewPrompt(root, template)}
                  />
                </div>
              </div>
              <MenuButton
                label={t('WebIde-Paste')}
                icon={menuGlyph(ClipboardPaste)}
                disabled={!fileClipboard}
                onClick={() => void pasteInto(root)}
              />
              <div className='nvmd-ide-menu-sep' role='separator' />
              <MenuButton
                label={t('WebIde-Reveal-In-File-Manager')}
                icon={menuGlyph(FolderOpen)}
                onClick={() => void revealEntry(null)}
              />
              <MenuButton
                label={t('WebIde-Open-In-Terminal')}
                icon={menuGlyph(SquareTerminal)}
                onClick={() => void openTerminalAt(root)}
              />
              <div className='nvmd-ide-menu-sep' role='separator' />
              <MenuButton
                label={t('WebIde-Collapse-All')}
                icon={menuGlyph(ChevronsDownUp)}
                onClick={collapseAll}
              />
              <MenuButton
                label={t('WebIde-Reveal-Active')}
                icon={menuGlyph(LocateFixed)}
                disabled={!activeTab}
                onClick={() => void revealActive()}
              />
              <div className='nvmd-ide-menu-sep' role='separator' />
              <MenuButton
                label={t('WebIde-Sort-Name')}
                icon={glyphSpacer}
                checked={sortMode === 'name'}
                onClick={() => changeSortMode('name')}
              />
              <MenuButton
                label={t('WebIde-Sort-Time')}
                icon={glyphSpacer}
                checked={sortMode === 'time'}
                onClick={() => changeSortMode('time')}
              />
              <MenuButton
                label={t('WebIde-Show-Ignored')}
                icon={glyphSpacer}
                checked={showIgnored}
                onClick={toggleShowIgnored}
              />
            </>
          ) : menuMulti ? (
            <>
              <div className='nvmd-ide-menu-note'>
                {t('WebIde-Selected-Count', { count: selectedPaths.size })}
              </div>
              <MenuButton
                danger
                label={t('WebIde-Delete-Many', { count: selectedPaths.size })}
                icon={menuGlyph(Trash2)}
                onClick={() => void deleteEntries(multiTargets)}
              />
            </>
          ) : menuEntry ? (
            <>
              <div
                className={cn('nvmd-ide-menu-group', submenuOpen && 'is-open')}
              >
                <MenuButton
                  label={t('WebIde-New')}
                  icon={menuGlyph(FilePlus)}
                  arrow
                  onClick={() => setSubmenuOpen(true)}
                />
                <div
                  className='nvmd-ide-menu nvmd-ide-menu-sub'
                  role='menu'
                  style={menuSubStyle}
                >
                  <NewEntryMenuItems
                    onPick={(template) => openNewPrompt(menuDir, template)}
                  />
                </div>
              </div>
              <MenuButton
                label={t('WebIde-Paste')}
                icon={menuGlyph(ClipboardPaste)}
                disabled={!fileClipboard}
                onClick={() => void pasteInto(menuDir)}
              />
              <div className='nvmd-ide-menu-sep' role='separator' />
              <MenuButton
                label={t('WebIde-Rename')}
                icon={menuGlyph(Pencil)}
                onClick={() => startInlineRename(menuEntry)}
              />
              <MenuButton
                label={t('WebIde-Duplicate')}
                icon={menuGlyph(CopyPlus)}
                onClick={() => void duplicateEntry(menuEntry)}
              />
              <MenuButton
                label={t('WebIde-Copy-File')}
                icon={menuGlyph(Copy)}
                onClick={() => copyEntry(menuEntry)}
              />
              <div className='nvmd-ide-menu-sep' role='separator' />
              <MenuButton
                label={t('WebIde-Copy-Path')}
                icon={menuGlyph(Copy)}
                onClick={() =>
                  void copyText(menuEntry.path, t('WebIde-Copied-Path'))
                }
              />
              <MenuButton
                label={t('WebIde-Copy-Relative-Path')}
                icon={menuGlyph(Copy)}
                onClick={() =>
                  void copyText(
                    relativeTo(root, menuEntry.path),
                    t('WebIde-Copied-Path'),
                  )
                }
              />
              <MenuButton
                label={t('WebIde-Copy-File-Name')}
                icon={menuGlyph(Copy)}
                onClick={() =>
                  void copyText(menuEntry.name, t('WebIde-Copied-Path'))
                }
              />
              <div className='nvmd-ide-menu-sep' role='separator' />
              <MenuButton
                label={t('WebIde-Reveal-In-File-Manager')}
                icon={menuGlyph(FolderOpen)}
                onClick={() => void revealEntry(menuEntry)}
              />
              <MenuButton
                label={t('WebIde-Open-In-Terminal')}
                icon={menuGlyph(SquareTerminal)}
                onClick={() =>
                  void openTerminalAt(
                    menuEntry.isDir ? menuEntry.path : menuDir,
                  )
                }
              />
              <div className='nvmd-ide-menu-sep' role='separator' />
              <MenuButton
                label={t('WebIde-Properties')}
                icon={menuGlyph(Info)}
                onClick={() => void openProperties(menuEntry)}
              />
              <div className='nvmd-ide-menu-sep' role='separator' />
              <MenuButton
                danger
                label={t('WebIde-Delete')}
                icon={menuGlyph(Trash2)}
                onClick={() => void deleteEntries(deletionTargets(menuEntry))}
              />
            </>
          ) : null}
        </div>
      )}

      {tabMenu && (
        <div
          className='nvmd-ide-menu nvmd-ide-menu--tab'
          role='menu'
          style={tabMenuStyle}
          onContextMenu={(event) => event.preventDefault()}
        >
          <MenuButton
            label={t('WebIde-Close')}
            icon={menuGlyph(X)}
            shortcut={closeShortcut}
            onClick={() => {
              const path = tabMenu.path;
              setTabMenu(null);
              closeTab(path);
            }}
          />
          <MenuButton
            label={t('WebIde-Tab-Close-Others')}
            icon={menuGlyph(CopyMinus)}
            disabled={!tabMenuOthers.length}
            onClick={() => {
              const others = tabMenuOthers;
              setTabMenu(null);
              closeTabGroup(others);
            }}
          />
          <MenuButton
            label={t('WebIde-Tab-Close-All')}
            icon={menuGlyph(X)}
            onClick={() => {
              setTabMenu(null);
              closeTabGroup(tabs.map((tab) => tab.path));
            }}
          />
          <MenuButton
            label={t('WebIde-Tab-Close-Unmodified')}
            icon={menuGlyph(CopyMinus)}
            disabled={!tabMenuUnmodified.length}
            onClick={() => {
              const paths = tabMenuUnmodified;
              setTabMenu(null);
              closeTabGroup(paths);
            }}
          />
          <MenuButton
            label={t('WebIde-Tab-Close-Left')}
            icon={menuGlyph(X)}
            disabled={!tabMenuLeft.length}
            onClick={() => {
              const paths = tabMenuLeft;
              setTabMenu(null);
              closeTabGroup(paths);
            }}
          />
          <div className='nvmd-ide-menu-sep' role='separator' />
          <MenuButton
            label={t('WebIde-Tab-Copy-Reference')}
            icon={menuGlyph(Copy)}
            arrow
            onClick={() => {
              const path = tabMenu.path;
              setTabMenu(null);
              void copyTabPath(path);
            }}
          />
          <div className='nvmd-ide-menu-sep' role='separator' />
          <MenuButton
            label={t('WebIde-Tab-Split-Right')}
            icon={menuGlyph(Columns2)}
            onClick={() => {
              const path = tabMenu.path;
              setTabMenu(null);
              splitActiveTab('row', false, path);
            }}
          />
          <MenuButton
            label={t('WebIde-Tab-Split-Right-Move')}
            icon={menuGlyph(PanelRight)}
            onClick={() => {
              const path = tabMenu.path;
              setTabMenu(null);
              splitActiveTab('row', true, path);
            }}
          />
          <MenuButton
            label={t('WebIde-Tab-Split-Down')}
            icon={menuGlyph(Rows2)}
            onClick={() => {
              const path = tabMenu.path;
              setTabMenu(null);
              splitActiveTab('column', false, path);
            }}
          />
          <MenuButton
            label={t('WebIde-Tab-Split-Down-Move')}
            icon={menuGlyph(PanelBottom)}
            onClick={() => {
              const path = tabMenu.path;
              setTabMenu(null);
              splitActiveTab('column', true, path);
            }}
          />
        </div>
      )}

      {branchMenu && (
        <div
          className='nvmd-ide-menu nvmd-ide-branch-menu'
          role='menu'
          aria-label={t('WebIde-Git-Branches-Title')}
          style={{ left: branchMenu.x, top: branchMenu.y }}
          onContextMenu={(event) => event.preventDefault()}
        >
          <div className='nvmd-ide-menu-note'>
            {t('WebIde-Git-Branches-Title')}
          </div>
          {branchMenu.loading ? (
            <p className='nvmd-ide-branch-note'>{t('WebIde-Git-Loading')}</p>
          ) : branchMenu.error ? (
            <p className='nvmd-ide-branch-note is-error' role='alert'>
              {branchMenu.error}
            </p>
          ) : branchMenu.branches.length ? (
            branchMenu.branches.map((branch) => {
              const current = branch === git.branch;
              return (
                <button
                  key={branch}
                  type='button'
                  role='menuitemradio'
                  aria-checked={current}
                  className={cn('nvmd-ide-menu-item', current && 'is-active')}
                  onClick={() => void switchBranch(branch)}
                >
                  <GitBranch
                    className='nvmd-ide-menu-glyph'
                    aria-hidden='true'
                  />
                  <span className='nvmd-ide-menu-label'>{branch}</span>
                  {current && (
                    <Check className='nvmd-ide-menu-arrow' aria-hidden='true' />
                  )}
                </button>
              );
            })
          ) : (
            <p className='nvmd-ide-branch-note'>
              {t('WebIde-Git-History-Empty')}
            </p>
          )}
          <div className='nvmd-ide-menu-sep' role='separator' />
          <div className='nvmd-ide-branch-new'>
            <input
              className='nvmd-ide-branch-input'
              value={newBranchName}
              placeholder={t('WebIde-Git-Branch-New-Placeholder')}
              aria-label={t('WebIde-Git-Branch-New')}
              spellCheck={false}
              autoComplete='off'
              autoCapitalize='off'
              disabled={gitBusy}
              onChange={(event) => setNewBranchName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void createBranch();
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  event.stopPropagation();
                  setBranchMenu(null);
                }
              }}
            />
            <button
              type='button'
              className='nvmd-ide-action is-primary'
              disabled={gitBusy}
              onClick={() => void createBranch()}
            >
              {t('WebIde-Git-Branch-Create')}
            </button>
          </div>
        </div>
      )}

      {prompt && (
        <div
          className='nvmd-ide-modal'
          role='presentation'
          onPointerDown={(event) => {
            if (event.target === event.currentTarget && !busy) setPrompt(null);
          }}
        >
          <div
            className='nvmd-ide-dialog'
            role='dialog'
            aria-modal='true'
            aria-label={dialogTitle}
          >
            <p className='nvmd-ide-dialog-title'>{dialogTitle}</p>
            <p className='nvmd-ide-dialog-hint'>{t('WebIde-New-Hint')}</p>
            <label className='nvmd-ide-dialog-field'>
              <span>{t('WebIde-Name-Label')}</span>
              <input
                ref={promptInputRef}
                className='nvmd-ide-dialog-input'
                value={promptValue}
                spellCheck={false}
                autoComplete='off'
                autoCapitalize='off'
                disabled={busy}
                onChange={(event) => {
                  setPromptValue(event.target.value);
                  if (promptError) setPromptError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    if (!busy) setPrompt(null);
                  } else if (
                    event.key === 'Enter' &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    void submitPrompt();
                  }
                }}
              />
            </label>
            {promptError && (
              <p className='nvmd-ide-dialog-error' role='alert'>
                {promptError}
              </p>
            )}
            <div className='nvmd-ide-dialog-actions'>
              <button
                type='button'
                className='nvmd-ide-action'
                disabled={busy}
                onClick={() => setPrompt(null)}
              >
                {t('WebIde-Cancel')}
              </button>
              <button
                type='button'
                className='nvmd-ide-action is-primary'
                disabled={busy}
                onClick={() => void submitPrompt()}
              >
                {t('WebIde-OK')}
              </button>
            </div>
          </div>
        </div>
      )}

      {externalDialog && (
        <div className='nvmd-ide-modal' role='presentation'>
          <div
            className='nvmd-ide-dialog'
            role='dialog'
            aria-modal='true'
            aria-label={t('WebIde-External-Title')}
          >
            <p className='nvmd-ide-dialog-title'>
              {t('WebIde-External-Title')}
            </p>
            <p className='nvmd-ide-dialog-hint'>
              {t('WebIde-External-Hint', { name: externalDialog.name })}
            </p>
            <div className='nvmd-ide-dialog-actions'>
              <button
                type='button'
                className='nvmd-ide-action'
                onClick={() => void keepCurrentContent()}
              >
                {t('WebIde-External-Keep')}
              </button>
              <button
                type='button'
                className='nvmd-ide-action is-primary'
                autoFocus
                onClick={() => void overwriteFromDisk()}
              >
                {t('WebIde-External-Overwrite')}
              </button>
            </div>
          </div>
        </div>
      )}

      {propsDialog && (
        <div
          className='nvmd-ide-modal'
          role='presentation'
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) setPropsDialog(null);
          }}
        >
          <div
            className='nvmd-ide-dialog'
            role='dialog'
            aria-modal='true'
            aria-label={t('WebIde-Properties')}
          >
            <p className='nvmd-ide-dialog-title'>{t('WebIde-Properties')}</p>
            {propsDialog.loading && (
              <p className='nvmd-ide-dialog-hint'>{t('WebIde-Loading')}</p>
            )}
            {propsDialog.error && (
              <p className='nvmd-ide-dialog-error' role='alert'>
                {propsDialog.error}
              </p>
            )}
            {propStat && (
              <dl className='nvmd-ide-props'>
                <dt>{t('WebIde-Property-Name')}</dt>
                <dd>{propStat.name}</dd>
                <dt>{t('WebIde-Property-Path')}</dt>
                <dd className='is-mono'>{propStat.path}</dd>
                <dt>{t('WebIde-Property-Type')}</dt>
                <dd>
                  {t(propStat.isDir ? 'WebIde-Kind-Dir' : 'WebIde-Kind-File')}
                </dd>
                <dt>{t('WebIde-Property-Size')}</dt>
                <dd>{propStat.isDir ? '—' : formatFileSize(propStat.size)}</dd>
                <dt>{t('WebIde-Property-Modified')}</dt>
                <dd>
                  {propStat.mtime
                    ? new Date(propStat.mtime).toLocaleString()
                    : '—'}
                </dd>
              </dl>
            )}
            <div className='nvmd-ide-dialog-actions'>
              <button
                type='button'
                className='nvmd-ide-action is-primary'
                autoFocus
                onClick={() => setPropsDialog(null)}
              >
                {t('WebIde-Close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {renameDialog && (
        <div
          className='nvmd-ide-modal'
          role='presentation'
          onPointerDown={(event) => {
            if (event.target === event.currentTarget && !renameDialog.loading) {
              setRenameDialog(null);
            }
          }}
        >
          <div
            className='nvmd-ide-dialog nvmd-ide-dialog--rename'
            role='dialog'
            aria-modal='true'
            aria-label={t('WebIde-Rename-Title')}
          >
            <p className='nvmd-ide-dialog-title'>{t('WebIde-Rename-Title')}</p>
            <p className='nvmd-ide-dialog-hint'>
              {t('WebIde-Rename-Hint', { name: renameDialog.oldName })}
            </p>
            <input
              className='nvmd-ide-symbol-input'
              value={renameDialog.value}
              aria-label={t('WebIde-Rename-Title')}
              spellCheck={false}
              autoComplete='off'
              autoFocus
              disabled={renameDialog.loading}
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) =>
                setRenameDialog((previous) =>
                  previous
                    ? { ...previous, value: event.target.value, error: null }
                    : previous,
                )
              }
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setRenameDialog(null);
                  return;
                }
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void submitRenameSymbol(
                    renameDialog.oldName,
                    renameDialog.value,
                  );
                }
              }}
            />
            {renameDialog.error && (
              <p className='nvmd-ide-dialog-error' role='alert'>
                {renameDialog.error}
              </p>
            )}
            <div className='nvmd-ide-dialog-actions'>
              <button
                type='button'
                className='nvmd-ide-action'
                disabled={renameDialog.loading}
                onClick={() => setRenameDialog(null)}
              >
                {t('WebIde-Cancel')}
              </button>
              <button
                type='button'
                className='nvmd-ide-action is-primary'
                disabled={renameDialog.loading}
                onClick={() =>
                  void submitRenameSymbol(
                    renameDialog.oldName,
                    renameDialog.value,
                  )
                }
              >
                {t('WebIde-Rename-Confirm')}
              </button>
            </div>
          </div>
        </div>
      )}

      {referencesDialog && (
        <div
          className='nvmd-ide-modal'
          role='presentation'
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) {
              setReferencesDialog(null);
            }
          }}
        >
          <div
            className='nvmd-ide-dialog nvmd-ide-dialog--wide'
            role='dialog'
            aria-modal='true'
            aria-label={t('WebIde-References-Title', {
              name: referencesDialog.query,
            })}
          >
            <p className='nvmd-ide-dialog-title'>
              {t('WebIde-References-Title', { name: referencesDialog.query })}
            </p>
            {referencesDialog.loading ? (
              <p className='nvmd-ide-dialog-hint'>{t('WebIde-Loading')}</p>
            ) : referencesDialog.error ? (
              <p className='nvmd-ide-dialog-error' role='alert'>
                {referencesDialog.error}
              </p>
            ) : referencesDialog.items.length ? (
              <ul className='nvmd-ide-reference-list'>
                {referencesDialog.items.map((item, index) => (
                  <li key={`${item.path}:${item.line}:${item.column}:${index}`}>
                    <button
                      type='button'
                      className='nvmd-ide-reference-item'
                      onClick={() => {
                        setReferencesDialog(null);
                        void revealLocation(item.path, item.line, item.column);
                      }}
                    >
                      <span className='nvmd-ide-reference-loc'>
                        {relativeTo(root, item.path)}:{item.line}:{item.column}
                      </span>
                      <span className='nvmd-ide-reference-preview'>
                        {item.preview}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className='nvmd-ide-dialog-hint'>
                {t('WebIde-References-Empty')}
              </p>
            )}
            <div className='nvmd-ide-dialog-actions'>
              <button
                type='button'
                className='nvmd-ide-action is-primary'
                onClick={() => setReferencesDialog(null)}
              >
                {t('WebIde-Close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {conflictDialog && (
        <div
          className='nvmd-ide-modal'
          role='presentation'
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) setConflictDialog(null);
          }}
        >
          <div
            className='nvmd-ide-dialog nvmd-ide-dialog--wide'
            role='dialog'
            aria-modal='true'
            aria-label={t('WebIde-Conflict-Title', {
              name: conflictDialog.name,
            })}
          >
            <p className='nvmd-ide-dialog-title'>
              {t('WebIde-Conflict-Title', { name: conflictDialog.name })}
            </p>
            <p className='nvmd-ide-dialog-hint'>
              {t('WebIde-Conflict-Hint', {
                count: conflictDialog.blocks.length,
              })}
            </p>
            <div className='nvmd-ide-conflict-blocks'>
              {conflictDialog.blocks.map((block, index) => (
                <section
                  key={`${block.startLine}:${block.endLine}:${index}`}
                  className='nvmd-ide-conflict-block'
                >
                  <div className='nvmd-ide-conflict-block-head'>
                    <span>
                      {t('WebIde-Conflict-Block', {
                        index: index + 1,
                        line: block.startLine,
                      })}
                    </span>
                    <span className='nvmd-ide-diff-hunk-actions'>
                      <button
                        type='button'
                        className='nvmd-ide-chiplink'
                        onClick={() => applyConflictChoice(index, 'ours')}
                      >
                        {t('WebIde-Conflict-Use-Ours')}
                      </button>
                      <button
                        type='button'
                        className='nvmd-ide-chiplink'
                        onClick={() => applyConflictChoice(index, 'theirs')}
                      >
                        {t('WebIde-Conflict-Use-Theirs')}
                      </button>
                      <button
                        type='button'
                        className='nvmd-ide-chiplink'
                        onClick={() => applyConflictChoice(index, 'both')}
                      >
                        {t('WebIde-Conflict-Use-Both')}
                      </button>
                    </span>
                  </div>
                  <div className='nvmd-ide-conflict-sides'>
                    <pre className='nvmd-ide-conflict-side is-ours'>
                      <span>
                        {block.oursLabel || t('WebIde-Conflict-Ours')}
                      </span>
                      {block.ours}
                    </pre>
                    <pre className='nvmd-ide-conflict-side is-theirs'>
                      <span>
                        {block.theirsLabel || t('WebIde-Conflict-Theirs')}
                      </span>
                      {block.theirs}
                    </pre>
                  </div>
                </section>
              ))}
            </div>
            <div className='nvmd-ide-dialog-actions'>
              <button
                type='button'
                className='nvmd-ide-action'
                onClick={() => resolveAllConflictBlocks('ours')}
              >
                {t('WebIde-Conflict-All-Ours')}
              </button>
              <button
                type='button'
                className='nvmd-ide-action'
                onClick={() => resolveAllConflictBlocks('theirs')}
              >
                {t('WebIde-Conflict-All-Theirs')}
              </button>
              <button
                type='button'
                className='nvmd-ide-action is-primary'
                onClick={() => setConflictDialog(null)}
              >
                {t('WebIde-Close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {gitGraphDialog && (
        <div
          className='nvmd-ide-modal'
          role='presentation'
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) setGitGraphDialog(null);
          }}
        >
          <div
            className='nvmd-ide-dialog nvmd-ide-dialog--wide'
            role='dialog'
            aria-modal='true'
            aria-label={t('WebIde-Git-Graph')}
          >
            <p className='nvmd-ide-dialog-title'>{t('WebIde-Git-Graph')}</p>
            {gitGraphDialog.loading ? (
              <p className='nvmd-ide-dialog-hint'>{t('WebIde-Git-Loading')}</p>
            ) : gitGraphDialog.error ? (
              <p className='nvmd-ide-dialog-error' role='alert'>
                {gitGraphDialog.error}
              </p>
            ) : gitGraphDialog.commits.length ? (
              <div className='nvmd-ide-graph-body'>
                <svg
                  className='nvmd-ide-graph-svg'
                  width={Math.max(1, gitGraphLayout.lanes) * 16 + 8}
                  height={gitGraphLayout.nodes.length * 30}
                  aria-hidden='true'
                >
                  {gitGraphLayout.edges.map((edge, index) => {
                    const x1 = edge.fromLane * 16 + 10;
                    const y1 = edge.fromRow * 30 + 15;
                    const x2 = edge.toLane * 16 + 10;
                    const y2 =
                      Math.min(gitGraphDialog.commits.length, edge.toRow) * 30 +
                      15;
                    return (
                      <path
                        key={`${index}:${edge.fromRow}:${edge.toRow}`}
                        d={`M ${x1} ${y1} L ${x1} ${Math.max(y1, y2 - 8)} L ${x2} ${y2}`}
                        className='nvmd-ide-graph-edge'
                      />
                    );
                  })}
                  {gitGraphLayout.nodes.map((node) => (
                    <circle
                      key={node.commit.hash}
                      cx={node.lane * 16 + 10}
                      cy={node.row * 30 + 15}
                      r={4}
                      className={cn(
                        'nvmd-ide-graph-node',
                        node.row === 0 && 'is-head',
                      )}
                    />
                  ))}
                </svg>
                <ul className='nvmd-ide-graph-list'>
                  {gitGraphDialog.commits.map((commit) => (
                    <li key={commit.hash}>
                      <button
                        type='button'
                        className='nvmd-ide-graph-row'
                        onClick={() => {
                          setGitGraphDialog(null);
                          void openCommitDialog({
                            hash: commit.hash,
                            shortHash: commit.shortHash,
                            author: commit.author,
                            date: commit.date,
                            subject: commit.subject,
                          });
                        }}
                      >
                        <span className='nvmd-ide-graph-hash'>
                          {commit.shortHash}
                        </span>
                        {commit.refs.length > 0 && (
                          <span className='nvmd-ide-graph-refs'>
                            {commit.refs.map((ref) => (
                              <span key={ref} className='nvmd-ide-graph-ref'>
                                {ref}
                              </span>
                            ))}
                          </span>
                        )}
                        <span className='nvmd-ide-graph-subject'>
                          {commit.subject}
                        </span>
                        <span className='nvmd-ide-graph-meta'>
                          {commit.author} · {commit.date}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className='nvmd-ide-dialog-hint'>
                {t('WebIde-Git-Graph-Empty')}
              </p>
            )}
            <div className='nvmd-ide-dialog-actions'>
              <button
                type='button'
                className='nvmd-ide-action is-primary'
                onClick={() => setGitGraphDialog(null)}
              >
                {t('WebIde-Close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {palette && (
        <div
          className='nvmd-ide-modal nvmd-ide-modal--palette'
          role='presentation'
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) closePalette();
          }}
        >
          <div
            className='nvmd-ide-palette'
            role='dialog'
            aria-modal='true'
            aria-label={
              palette.mode === 'files'
                ? t('WebIde-Cmd-QuickOpen')
                : palette.mode === 'symbols'
                  ? t('WebIde-Cmd-GotoSymbol')
                  : t('WebIde-Cmd-Commands')
            }
          >
            <div className='nvmd-ide-palette-input-row'>
              {palette.mode === 'files' ? (
                <Search aria-hidden='true' />
              ) : palette.mode === 'symbols' ? (
                <Boxes aria-hidden='true' />
              ) : (
                <Command aria-hidden='true' />
              )}
              <input
                ref={paletteInputRef}
                className='nvmd-ide-palette-input'
                value={palette.query}
                placeholder={
                  palette.mode === 'files'
                    ? t('WebIde-Palette-Files-Placeholder')
                    : palette.mode === 'symbols'
                      ? t('WebIde-Palette-Symbols-Placeholder')
                      : t('WebIde-Palette-Commands-Placeholder')
                }
                aria-label={t('WebIde-Palette-Input')}
                spellCheck={false}
                autoComplete='off'
                onChange={(event) =>
                  setPalette((previous) =>
                    previous
                      ? { ...previous, query: event.target.value, index: 0 }
                      : previous,
                  )
                }
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    closePalette();
                    return;
                  }
                  if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    setPalette((previous) =>
                      previous
                        ? {
                            ...previous,
                            index: Math.min(
                              previous.index + 1,
                              Math.max(0, paletteItems.length - 1),
                            ),
                          }
                        : previous,
                    );
                    return;
                  }
                  if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    setPalette((previous) =>
                      previous
                        ? {
                            ...previous,
                            index: Math.max(
                              Math.min(previous.index, paletteItems.length) - 1,
                              0,
                            ),
                          }
                        : previous,
                    );
                    return;
                  }
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    paletteItems[paletteActiveIndex]?.run();
                  }
                }}
              />
              <kbd className='nvmd-ide-palette-esc'>Esc</kbd>
            </div>
            <ul className='nvmd-ide-palette-list' role='listbox'>
              {palette.mode === 'files' &&
              palette.query.trim() &&
              !quickFiles &&
              quickLoading ? (
                <li className='nvmd-ide-palette-empty'>
                  {t('WebIde-Palette-Loading')}
                </li>
              ) : paletteItems.length ? (
                paletteItems.map((item, index) => (
                  <li key={item.key}>
                    <button
                      type='button'
                      className={cn(
                        'nvmd-ide-palette-item',
                        index === paletteActiveIndex && 'is-active',
                      )}
                      onMouseEnter={() =>
                        setPalette((previous) =>
                          previous ? { ...previous, index } : previous,
                        )
                      }
                      onClick={() => item.run()}
                    >
                      <span className='nvmd-ide-palette-item-main'>
                        <span className='nvmd-ide-palette-item-title'>
                          {item.title}
                        </span>
                        {item.subtitle && (
                          <span className='nvmd-ide-palette-item-sub'>
                            {item.subtitle}
                          </span>
                        )}
                      </span>
                      {item.shortcut && (
                        <kbd className='nvmd-ide-palette-shortcut'>
                          {item.shortcut}
                        </kbd>
                      )}
                    </button>
                  </li>
                ))
              ) : (
                <li className='nvmd-ide-palette-empty'>
                  {palette.mode === 'files' && !palette.query.trim()
                    ? t('WebIde-Palette-Recent-Empty')
                    : palette.mode === 'symbols'
                      ? t('WebIde-Palette-Symbols-Empty')
                      : t('WebIde-Palette-Empty')}
                </li>
              )}
            </ul>
            <div className='nvmd-ide-palette-foot'>
              <span>{t('WebIde-Palette-Foot-Nav')}</span>
              <span>{t('WebIde-Palette-Foot-Run')}</span>
              <span>{t('WebIde-Palette-Foot-Close')}</span>
            </div>
          </div>
        </div>
      )}

      {manualOpen && <IdeManualDialog onClose={closeManual} />}

      {pluginExampleOpen && (
        <IdePluginExampleDialog
          onClose={closePluginExample}
          onDownloadTemplate={handleDownloadPluginTemplate}
        />
      )}

      {shortcutHelp && (
        <div
          className='nvmd-ide-modal'
          role='presentation'
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) setShortcutHelp(false);
          }}
        >
          <div
            className='nvmd-ide-dialog nvmd-ide-dialog--shortcuts'
            role='dialog'
            aria-modal='true'
            aria-label={t('WebIde-Cmd-Shortcuts')}
          >
            <p className='nvmd-ide-dialog-title'>{t('WebIde-Cmd-Shortcuts')}</p>
            <ul className='nvmd-ide-shortcuts'>
              {[
                [`${modKeyLabel}S`, t('WebIde-Cmd-Save')],
                [`${modKeyLabel}W`, t('WebIde-Close-Tab')],
                [`${modKeyLabel}P`, t('WebIde-Cmd-QuickOpen')],
                [`${modKeyLabel}Shift+P`, t('WebIde-Cmd-Commands')],
                [`${modKeyLabel}F`, t('WebIde-Cmd-Find')],
                [`${modKeyLabel}H`, t('WebIde-Cmd-Replace')],
                [`${modKeyLabel}G`, t('WebIde-Cmd-GotoLine')],
                ['Shift+Alt+F', t('WebIde-Cmd-Format')],
                ['F2', t('WebIde-Rename')],
                ['Esc', t('WebIde-Shortcut-Esc')],
              ].map(([keys, label]) => (
                <li key={keys} className='nvmd-ide-shortcut-row'>
                  <span>{label}</span>
                  <kbd>{keys}</kbd>
                </li>
              ))}
            </ul>
            <div className='nvmd-ide-dialog-actions'>
              <button
                type='button'
                className='nvmd-ide-action is-primary'
                autoFocus
                onClick={() => setShortcutHelp(false)}
              >
                {t('WebIde-Close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {commitDialog && (
        <div
          className='nvmd-ide-modal nvmd-ide-modal--commit'
          role='presentation'
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) setCommitDialog(null);
          }}
        >
          <div
            className='nvmd-ide-dialog nvmd-ide-dialog--commit'
            role='dialog'
            aria-modal='true'
            aria-label={t('WebIde-Git-Commit-Detail')}
          >
            <p className='nvmd-ide-dialog-title'>
              <span className='nvmd-ide-history-hash'>
                {commitDialog.hash.slice(0, 7)}
              </span>{' '}
              {commitDialog.subject}
            </p>
            <div className='nvmd-ide-commit-detail'>
              <div className='nvmd-ide-commit-files'>
                {commitDialog.loading ? (
                  <p className='nvmd-ide-dialog-hint'>
                    {t('WebIde-Git-Loading')}
                  </p>
                ) : commitDialog.error ? (
                  <p className='nvmd-ide-dialog-error' role='alert'>
                    {commitDialog.error}
                  </p>
                ) : commitDialog.files.length ? (
                  <ul className='nvmd-ide-commit-file-list'>
                    {commitDialog.files.map((file) => (
                      <li key={file.path}>
                        <button
                          type='button'
                          className={cn(
                            'nvmd-ide-commit-file',
                            commitDialog.activePath === file.path &&
                              'is-active',
                          )}
                          title={file.path}
                          onClick={() =>
                            void openCommitFileDiff(commitDialog.hash, file)
                          }
                        >
                          <span
                            className={cn(
                              'nvmd-ide-git-badge',
                              `is-${file.status.toLowerCase()}`,
                            )}
                          >
                            {file.status}
                          </span>
                          <span className='nvmd-ide-commit-file-rel'>
                            {file.rel}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className='nvmd-ide-dialog-hint'>
                    {t('WebIde-Git-Commit-Empty')}
                  </p>
                )}
              </div>
              <div className='nvmd-ide-commit-diff-wrap'>
                {commitDialog.diffError ? (
                  <p className='nvmd-ide-dialog-error' role='alert'>
                    {commitDialog.diffError}
                  </p>
                ) : !commitDialog.activePath ? (
                  <p className='nvmd-ide-dialog-hint'>
                    {t('WebIde-Git-Commit-Pick-File')}
                  </p>
                ) : commitDialog.diffLoading ? (
                  <p className='nvmd-ide-dialog-hint'>
                    {t('WebIde-Git-Loading')}
                  </p>
                ) : (
                  <div ref={commitDiffRef} className='nvmd-ide-commit-diff' />
                )}
              </div>
            </div>
            <div className='nvmd-ide-dialog-actions'>
              <button
                type='button'
                className='nvmd-ide-action is-primary'
                onClick={() => setCommitDialog(null)}
              >
                {t('WebIde-Close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {diffDialog && (
        <div
          className='nvmd-ide-modal'
          role='presentation'
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) setDiffDialog(null);
          }}
        >
          <div
            className='nvmd-ide-dialog nvmd-ide-dialog--wide'
            role='dialog'
            aria-modal='true'
            aria-label={t('WebIde-Git-Diff-Title', { name: diffDialog.name })}
          >
            <p className='nvmd-ide-dialog-title'>
              {t('WebIde-Git-Diff-Title', { name: diffDialog.name })}
            </p>
            {diffDialog.loading ? (
              <p className='nvmd-ide-dialog-hint'>{t('WebIde-Git-Loading')}</p>
            ) : diffDialog.error ? (
              <p className='nvmd-ide-dialog-error' role='alert'>
                {diffDialog.error}
              </p>
            ) : parsedDiff.hunks.length ? (
              <>
                <div className='nvmd-ide-diff-hunks'>
                  {parsedDiff.hunks.map((hunk) => (
                    <section key={hunk.index} className='nvmd-ide-diff-hunk'>
                      <div className='nvmd-ide-diff-hunk-head'>
                        <span className='nvmd-ide-diff-hunk-range'>
                          {hunk.header}
                        </span>
                        <span className='nvmd-ide-diff-hunk-actions'>
                          <button
                            type='button'
                            className='nvmd-ide-chiplink'
                            disabled={hunkBusy}
                            onClick={() =>
                              void applyDiffHunk(hunk.index, 'stage')
                            }
                          >
                            {t('WebIde-Hunk-Stage')}
                          </button>
                          <button
                            type='button'
                            className='nvmd-ide-chiplink'
                            disabled={hunkBusy}
                            onClick={() =>
                              void applyDiffHunk(hunk.index, 'unstage')
                            }
                          >
                            {t('WebIde-Hunk-Unstage')}
                          </button>
                          <button
                            type='button'
                            className='nvmd-ide-chiplink is-danger'
                            disabled={hunkBusy}
                            onClick={() =>
                              void applyDiffHunk(hunk.index, 'discard')
                            }
                          >
                            {t('WebIde-Hunk-Discard')}
                          </button>
                        </span>
                      </div>
                      <pre className='nvmd-ide-diff' tabIndex={0}>
                        {hunk.lines.map((line, index) => (
                          <span
                            key={index}
                            className={cn(
                              'nvmd-ide-diff-line',
                              `is-${line.kind}`,
                            )}
                          >
                            {line.kind === 'add'
                              ? '+'
                              : line.kind === 'del'
                                ? '-'
                                : line.kind === 'meta'
                                  ? ''
                                  : ' '}
                            {line.text || ' '}
                          </span>
                        ))}
                      </pre>
                    </section>
                  ))}
                </div>
              </>
            ) : diffLines.length ? (
              <>
                <pre className='nvmd-ide-diff' tabIndex={0}>
                  {diffLines.slice(0, MAX_DIFF_LINES).map((line, index) => (
                    <span
                      key={index}
                      className={cn(
                        'nvmd-ide-diff-line',
                        `is-${diffLineKind(line)}`,
                      )}
                    >
                      {line || ' '}
                    </span>
                  ))}
                </pre>
                {diffTruncated && (
                  <p className='nvmd-ide-dialog-hint'>
                    {t('WebIde-Git-Diff-Truncated', { count: MAX_DIFF_LINES })}
                  </p>
                )}
              </>
            ) : (
              <p className='nvmd-ide-dialog-hint'>
                {t('WebIde-Git-Diff-Empty')}
              </p>
            )}
            <div className='nvmd-ide-dialog-actions'>
              <button
                type='button'
                className='nvmd-ide-action'
                disabled={gitByPath.get(diffDialog.path) === 'D'}
                onClick={() => {
                  const target = diffDialog;
                  setDiffDialog(null);
                  void openFile(
                    entryByPath.get(target.path) ?? {
                      name: target.name,
                      path: target.path,
                      isDir: false,
                      mtime: 0,
                    },
                  );
                }}
              >
                {t('WebIde-Git-Open-File')}
              </button>
              <button
                type='button'
                className='nvmd-ide-action is-primary'
                autoFocus
                onClick={() => setDiffDialog(null)}
              >
                {t('WebIde-Close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {historyDialog && (
        <div
          className='nvmd-ide-modal'
          role='presentation'
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) setHistoryDialog(null);
          }}
        >
          <div
            className='nvmd-ide-dialog nvmd-ide-dialog--wide'
            role='dialog'
            aria-modal='true'
            aria-label={
              historyDialog.path
                ? t('WebIde-Git-History-Title', { name: historyDialog.name })
                : t('WebIde-Git-History')
            }
          >
            <p className='nvmd-ide-dialog-title'>
              {historyDialog.path
                ? t('WebIde-Git-History-Title', { name: historyDialog.name })
                : t('WebIde-Git-History')}
            </p>
            <div className='nvmd-ide-history-search'>
              <div className='nvmd-ide-filter'>
                <Search aria-hidden='true' />
                <input
                  className='nvmd-ide-filter-input'
                  value={historyQuery}
                  placeholder={
                    historyFileScope
                      ? t('WebIde-Git-History-Search-File')
                      : t('WebIde-Git-History-Search')
                  }
                  spellCheck={false}
                  autoComplete='off'
                  autoFocus
                  onChange={(event) => setHistoryQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Escape') return;
                    event.preventDefault();
                    event.stopPropagation();
                    if (historyQuery) setHistoryQuery('');
                    else setHistoryDialog(null);
                  }}
                />
                {historyQuery && (
                  <button
                    type='button'
                    className='nvmd-ide-filter-clear'
                    title={t('WebIde-Close')}
                    aria-label={t('WebIde-Close')}
                    onClick={() => setHistoryQuery('')}
                  >
                    <X aria-hidden='true' />
                  </button>
                )}
              </div>
              {historyDialog.path === null && (
                <div className='nvmd-ide-history-scope'>
                  <button
                    type='button'
                    className={cn(
                      'nvmd-ide-history-scope-btn',
                      historyScope === 'message' && 'is-active',
                    )}
                    aria-pressed={historyScope === 'message'}
                    onClick={() => {
                      setHistoryScope('message');
                      setHistoryFileResult(null);
                    }}
                  >
                    {t('WebIde-Git-History-Scope-Message')}
                  </button>
                  <button
                    type='button'
                    className={cn(
                      'nvmd-ide-history-scope-btn',
                      historyScope === 'file' && 'is-active',
                    )}
                    aria-pressed={historyScope === 'file'}
                    onClick={() => setHistoryScope('file')}
                  >
                    {t('WebIde-Git-History-Scope-File')}
                  </button>
                </div>
              )}
            </div>
            <div className='nvmd-ide-history-list'>
              {historyLoading ? (
                <p className='nvmd-ide-dialog-hint'>
                  {t('WebIde-Git-Loading')}
                </p>
              ) : historyDialog.error ? (
                <p className='nvmd-ide-dialog-error' role='alert'>
                  {historyDialog.error}
                </p>
              ) : historyShown.length ? (
                <ul className='nvmd-ide-history'>
                  {historyShown.map((commit) => (
                    <li
                      key={commit.hash}
                      className='nvmd-ide-history-item is-clickable'
                      title={`${commit.hash} · ${t('WebIde-Git-View-Commit')}`}
                      role='button'
                      tabIndex={0}
                      onClick={() => void openCommitDialog(commit)}
                      onKeyDown={(event) => {
                        if (event.key !== 'Enter' && event.key !== ' ') return;
                        event.preventDefault();
                        void openCommitDialog(commit);
                      }}
                    >
                      <div className='nvmd-ide-history-top'>
                        <GitCommitHorizontal aria-hidden='true' />
                        <span className='nvmd-ide-history-hash'>
                          {commit.shortHash}
                        </span>
                        <span className='nvmd-ide-history-subject'>
                          {commit.subject}
                        </span>
                      </div>
                      <div className='nvmd-ide-history-meta'>
                        <span className='nvmd-ide-history-author'>
                          {commit.author}
                        </span>
                        <span>{commit.date}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className='nvmd-ide-dialog-hint'>
                  {historyQuery.trim()
                    ? t('WebIde-Git-History-Filter-Empty')
                    : t('WebIde-Git-History-Empty')}
                </p>
              )}
            </div>
            <div className='nvmd-ide-dialog-actions'>
              <button
                type='button'
                className='nvmd-ide-action is-primary'
                onClick={() => setHistoryDialog(null)}
              >
                {t('WebIde-Close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {commitCheck && (
        <div
          className='nvmd-ide-modal'
          role='presentation'
          onPointerDown={(event) => {
            if (event.target === event.currentTarget && !gitBusy) {
              setCommitCheck(null);
            }
          }}
        >
          <div
            className='nvmd-ide-dialog nvmd-ide-dialog--conflict'
            role='dialog'
            aria-modal='true'
            aria-label={t('WebIde-Git-Check-Title')}
          >
            <p className='nvmd-ide-dialog-title'>
              {t('WebIde-Git-Check-Title')}
            </p>
            <p className='nvmd-ide-dialog-hint'>
              {t('WebIde-Git-Check-Summary', {
                branch: commitCheck.check.branch || 'HEAD',
                upstream: commitCheck.check.upstream ?? '—',
                ahead: commitCheck.check.ahead,
                behind: commitCheck.check.behind,
                local: commitCheck.check.localChanged,
                remote: commitCheck.check.remoteChanged,
              })}
            </p>
            {commitCheck.check.upstream && !commitCheck.check.fetched && (
              <p className='nvmd-ide-conflict-warn' role='alert'>
                <WifiOff aria-hidden='true' />
                <span>
                  {t('WebIde-Git-Check-Offline', {
                    error: commitCheck.check.error ?? '—',
                  })}
                </span>
              </p>
            )}
            {commitCheck.check.conflicts.length > 0 && (
              <>
                <p className='nvmd-ide-conflict-heading'>
                  <CloudDownload aria-hidden='true' />
                  <span>
                    {t('WebIde-Git-Check-Conflicts', {
                      count: commitCheck.check.conflicts.length,
                    })}
                  </span>
                </p>
                <ul className='nvmd-ide-conflict-list'>
                  {commitCheck.check.conflicts.map((file) => (
                    <li
                      key={file.path}
                      className='nvmd-ide-conflict-item'
                      title={file.path}
                    >
                      <span
                        className={cn(
                          'nvmd-ide-git-badge',
                          `is-${file.status.toLowerCase()}`,
                        )}
                      >
                        {file.status}
                      </span>
                      <span className='nvmd-ide-conflict-rel'>{file.rel}</span>
                      <span className='nvmd-ide-conflict-status'>
                        {t(gitStatusTitle(file.status))}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {commitCheck.check.conflicts.length === 0 &&
              commitCheck.check.behind > 0 && (
                <p className='nvmd-ide-dialog-hint'>
                  {t('WebIde-Git-Check-Behind', {
                    count: commitCheck.check.behind,
                  })}
                </p>
              )}
            <div className='nvmd-ide-dialog-actions'>
              <button
                type='button'
                className='nvmd-ide-action'
                disabled={gitBusy}
                onClick={() => setCommitCheck(null)}
              >
                {t('WebIde-Cancel')}
              </button>
              {commitCheck.check.behind > 0 && (
                <button
                  type='button'
                  className='nvmd-ide-action'
                  disabled={gitBusy}
                  onClick={() => {
                    setCommitCheck(null);
                    void runGitSync('pull');
                  }}
                >
                  {t('WebIde-Git-Check-Pull')}
                </button>
              )}
              <button
                type='button'
                className='nvmd-ide-action is-primary'
                autoFocus
                disabled={gitBusy}
                onClick={() => {
                  const push = commitCheck.push;
                  setCommitCheck(null);
                  void performGitCommit(push);
                }}
              >
                {commitCheck.push
                  ? t('WebIde-Git-Check-Anyway-Push')
                  : t('WebIde-Git-Check-Anyway')}
              </button>
            </div>
          </div>
        </div>
      )}

      {iconTip && (
        <div
          className={cn('nvmd-ide-tooltip', iconTip.below && 'is-below')}
          role='tooltip'
          style={{ left: iconTip.left, top: iconTip.top }}
        >
          {iconTip.text}
        </div>
      )}
    </div>
  );
}
