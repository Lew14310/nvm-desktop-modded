/**
 * Web IDE 功能手册：按左侧活动栏 / 编辑 / 重构 / 分栏 / Git / 运行 / 外观 / 快捷键分类整理，
 * 供右上角手册弹窗展示与搜索；随语言切换提供简体中文 / 英文 / 波兰文三份内容。
 */

export type IdeManualLocale = 'zh' | 'en' | 'pl';

export type IdeManualSectionId =
  | 'start'
  | 'editing'
  | 'navigation'
  | 'layout'
  | 'git'
  | 'run'
  | 'appearance'
  | 'shortcuts';

export interface IdeManualItem {
  title: string;
  desc?: string;
  /** 快捷键或操作键（展示为 kbd） */
  keys?: string;
}

export interface IdeManualGroup {
  title: string;
  items: IdeManualItem[];
}

export interface IdeManualSection {
  id: IdeManualSectionId;
  title: string;
  summary: string;
  groups: IdeManualGroup[];
}

/** 归一化当前语言：zh-CN / zh / en / pl，其它回退中文 */
export function normalizeIdeManualLocale(
  locale: string | null | undefined,
): IdeManualLocale {
  const value = (locale ?? '').trim().toLowerCase();
  if (value.startsWith('pl')) return 'pl';
  if (value.startsWith('zh')) return 'zh';
  if (value.startsWith('en')) return 'en';
  return 'zh';
}

const ZH_SECTIONS: IdeManualSection[] = [
  {
    id: 'start',
    title: '快速上手',
    summary: '先认识界面布局与三个最常用入口，几秒钟就能开始编辑。',
    groups: [
      {
        title: '界面布局',
        items: [
          {
            title: '左侧活动栏',
            desc: '左侧竖条从上到下为项目、问题、待办、书签、代码提交、搜索与插件，底部是设置；侧栏宽度可拖拽调整。',
          },
          {
            title: '标签栏与编辑器',
            desc: '单击文件树或快速打开的文件会在标签栏打开；支持多标签编辑、拖拽排序、右键菜单与未保存圆点提示。',
          },
          {
            title: '拖入外部文件',
            desc: '把系统文件拖进窗口即可自动识别语言并打开；标签带「外部」标记，不进入项目会话，修改后保存会直接写回源文件。',
          },
          {
            title: '右上角工具',
            desc: '运行控制、命令面板、键盘快捷键、功能手册、预览与大纲按钮都集中在这里，桌面端还包含窗口最小化 / 最大化 / 关闭。',
          },
          {
            title: '底部状态栏',
            desc: '提供终端开关、新建终端、任务面板、当前文件路径、端口预览 / 结束进程、问题计数、光标位置、字号与编码信息。',
          },
        ],
      },
      {
        title: '常用入口',
        items: [
          {
            title: '快速打开文件',
            keys: '⌘/Ctrl+P',
            desc: '按文件名模糊匹配项目内文件，回车直接打开。',
          },
          {
            title: '命令面板',
            keys: '⌘/Ctrl+Shift+P / F1',
            desc: '搜索并执行全部内置命令，例如提交图谱、项目任务、分栏等。',
          },
          {
            title: '功能手册',
            desc: '点击右上角的书本按钮随时打开本手册，可按关键字实时搜索全部功能。',
          },
        ],
      },
    ],
  },
  {
    id: 'editing',
    title: '编辑与智能提示',
    summary: '从保存、格式化到补全与 Quick Fix，覆盖日常编码闭环。',
    groups: [
      {
        title: '编辑基础',
        items: [
          {
            title: '保存与自动保存',
            keys: '⌘/Ctrl+S',
            desc: '保存当前文件；设置中可开启自动保存、保存时格式化，命令面板支持全部保存。',
          },
          {
            title: '查找、替换与跳转行',
            keys: '⌘/Ctrl+F / H / G',
            desc: '在编辑器内查找、替换或按行号快速跳转。',
          },
          {
            title: '文档格式化',
            keys: 'Shift+Alt+F',
            desc: '调用格式化能力整理当前文件，受「保存时格式化」设置控制。',
          },
          {
            title: '外部修改保护',
            desc: '文件被外部工具改动后会自动检测：编辑器无改动时直接同步磁盘内容，有未保存改动时弹窗选择覆盖或按当前保存。',
          },
        ],
      },
      {
        title: '智能提示与诊断',
        items: [
          {
            title: '代码补全与片段',
            desc: '支持 JS/TS、Vue、React 语法补全；Element Plus、Ant Design Vue、Vant 的组件标签、属性与事件提示；以及 Emmet、Tailwind、路径导入与自动闭合标签。',
          },
          {
            title: 'Quick Fix',
            keys: 'Ctrl+.',
            desc: '在光标处触发快速修复：一键删除未使用的 import、根据导出补全缺失 import、接受拼写修正建议。',
          },
          {
            title: '问题与诊断',
            desc: '打开项目后自动审查 js / jsx / tsx / ts / vue / html 前端文件，规则错误与警告在编辑器内容区显示波浪线并汇总到「问题」面板（未打开文件也会列出，点击可打开并跳转）；同时汇总 TypeScript、Vue、Error Lens 诊断，面板右上角可手动重新审查。',
          },
          {
            title: '行内装饰与 Blame',
            desc: 'Better Comments 注释着色、缩进彩虹、Git Blame 在当前行尾内联显示作者 / 时间 / 提交摘要，悬停可看完整信息。',
          },
          {
            title: '颜色装饰与取色器',
            desc: 'CSS / LESS / SCSS / JS / TS / Vue 等文件里的十六进制、rgb()、hsl() 颜色值行内显示色块；点击或悬停色块打开取色器，可直接拖动取色并替换颜色文本。',
          },
          {
            title: '待办面板（TODO / FIXME）',
            desc: '左侧「待办」面板扫描项目中 TODO、FIXME、HACK、NOTE、XXX 标记，按文件分组显示行号与说明；点击条目跳到对应位置，顶部按钮可重新扫描。',
          },
          {
            title: '书签',
            keys: 'Alt+B',
            desc: '在光标行添加或移除书签；在「书签」面板查看全部，或用命令面板跳到上 / 下一个书签。',
          },
        ],
      },
    ],
  },
  {
    id: 'navigation',
    title: '搜索、导航与重构',
    summary: '快速定位文件、符号与引用，并在需要时安全重构。',
    groups: [
      {
        title: '搜索与导航',
        items: [
          {
            title: '快速打开文件',
            keys: '⌘/Ctrl+P',
            desc: '按文件名查找并打开项目文件。',
          },
          {
            title: '全局符号搜索',
            keys: '⌘/Ctrl+T',
            desc: '跨文件搜索函数、组件、类、接口等符号，结果带类型、相对路径和行号，回车跳转。',
          },
          {
            title: '全局搜索与替换',
            desc: '左侧「搜索」面板按文件分组列出匹配内容；支持「Aa」区分大小写与「ab」全词匹配开关（替换同样按所选口径执行），可逐条替换或全部替换为输入的新文本。',
          },
          {
            title: '大纲与面包屑',
            desc: '右上角大纲按钮展示当前文件符号结构；顶部面包屑显示光标所在的函数、类或章节层级。',
          },
        ],
      },
      {
        title: '重构',
        items: [
          {
            title: '重命名符号',
            keys: 'F2',
            desc: '修改符号名并跨文件替换：跳过注释与字符串，正确处理模板字符串中的表达式；已打开文件直接更新编辑模型，其他文件写回磁盘。',
          },
          {
            title: '查找引用',
            keys: 'Shift+F12',
            desc: '列出当前符号在项目中的所有引用及代码预览，点击结果跳转到对应文件和行列。',
          },
        ],
      },
    ],
  },
  {
    id: 'layout',
    title: '分栏、终端与窗口',
    summary: '多标签、分栏、终端与端口管理都在编辑器周围。',
    groups: [
      {
        title: '标签与分栏',
        items: [
          {
            title: '多标签管理',
            desc: '标签栏支持拖拽排序、⌘/Ctrl+W 关闭当前标签；右键菜单可关闭其他 / 全部 / 左侧 / 未修改标签，也可复制路径引用。',
          },
          {
            title: '拆分编辑器',
            desc: '通过标签右键菜单可将编辑器向右或向下拆分，并可选择是否把当前标签移入新窗格；也可以直接拖拽标签到编辑区左右或底部边缘触发分栏。',
          },
          {
            title: '拆分窗格独立切换',
            desc: '拆分窗格头部的下拉框可以从已打开标签中独立切换文件；如果原文件只存在于该窗格，会自动放回主标签栏避免丢失。',
          },
        ],
      },
      {
        title: '终端与端口',
        items: [
          {
            title: '同项目多终端',
            desc: '状态栏「终端」展开停靠终端，「新建终端」可给同一项目继续开标签（名称带 #2、#3 序号），支持在多个终端间切换和分别关闭。',
          },
          {
            title: '终端能力',
            desc: '支持输出搜索与上 / 下一个匹配、停止当前进程、重启、复制输出、清屏、命令建议与本地地址快捷打开。',
          },
          {
            title: '端口面板',
            desc: '检测到本地服务地址时状态栏显示最新地址；点击下拉箭头可查看全部端口地址，一键打开或结束占用该端口的进程。',
          },
        ],
      },
    ],
  },
  {
    id: 'git',
    title: 'Git 版本控制',
    summary: '从查看改动到提交、历史图谱与冲突解决，全部在 IDE 内完成。',
    groups: [
      {
        title: '提交与同步',
        items: [
          {
            title: '代码提交面板',
            desc: '左侧「代码提交」显示当前分支与改动文件，可勾选或全选文件、填写提交信息后提交，支持提交并推送以及 Amend 追加提交。',
          },
          {
            title: '拉取、推送与回滚',
            desc: '面板工具栏提供拉取、推送、回滚与刷新；点击当前分支可查看分支列表并新建或切换分支，推送前会检查远端状态与冲突。',
          },
          {
            title: '文件级操作',
            desc: '每个改动文件支持查看差异、显示文件历史记录，以及只回滚该文件的改动。',
          },
        ],
      },
      {
        title: '差异与历史',
        items: [
          {
            title: '区块级暂存与放弃',
            desc: 'diff 弹窗按 hunk 分块显示，每块都可单独「暂存此块」「取消暂存」或「放弃此块」，无需整文件操作。',
          },
          {
            title: '提交历史与详情',
            desc: '历史记录支持按提交信息或文件搜索；点开某次提交可查看变更文件清单与并排差异。',
          },
          {
            title: '提交图谱',
            desc: '从命令面板执行「提交图谱」查看分支合并泳道与提交节点，点击任意提交进入该提交的文件变更与差异。',
          },
          {
            title: '合并冲突面板',
            desc: '打开带冲突标记的文件后执行「解决合并冲突」，逐块采用当前、传入或保留双方内容，也可一键全部采用某一侧。',
          },
        ],
      },
    ],
  },
  {
    id: 'run',
    title: '运行、任务与预览',
    summary: '运行脚本、查看任务状态，并实时预览 Markdown、HTML 与图片。',
    groups: [
      {
        title: '运行与任务',
        items: [
          {
            title: '运行控制',
            desc: '标签栏右侧的运行按钮读取 package.json scripts，可启动、停止或重启脚本；自动识别 npm、pnpm、yarn 与 bun。',
          },
          {
            title: '项目任务面板',
            desc: '状态栏「任务」或命令面板「项目脚本任务」打开任务列表，一键运行 / 停止脚本，并显示运行状态、退出码与耗时。',
          },
          {
            title: 'HTML 与地址预览',
            desc: '可预览的 HTML 文件可在右上角打开实时预览；检测到的本地服务地址可在状态栏直接打开。',
          },
        ],
      },
      {
        title: '预览增强',
        items: [
          {
            title: 'Markdown 预览',
            desc: '打开 .md 自动展开预览：支持 GFM、内嵌 HTML 与本地图片；代码块右上角可一键复制；侧边目录点击跳转并随滚动高亮；编辑器与预览按比例双向同步滚动。',
          },
          {
            title: '图片预览',
            desc: '打开图片文件显示独立预览，支持放大、缩小、适应窗口与 1:1 实际尺寸；按住拖动可平移，滚轮以光标为中心缩放，双击在适应窗口与 1:1 之间切换。',
          },
        ],
      },
    ],
  },
  {
    id: 'appearance',
    title: '界面、插件与设置',
    summary: '用插件与设置把工作区调成顺手的样子。',
    groups: [
      {
        title: '插件',
        items: [
          {
            title: '插件面板',
            desc: '左侧「插件」列出 18 项内置能力开关并支持搜索与重置：代码片段、Emmet、Tailwind、Vue、Element Plus、Ant Design Vue、Vant、React、ESLint、格式化、Error Lens、Better Comments、缩进彩虹、路径补全、自动闭合标签、GitLens、导入补全与 LSP。',
          },
          {
            title: '自定义插件（开发中）',
            desc: '自定义插件功能仍在开发中，当前仅开放片段补全。插件面板底部可上传 Schema v2 JSON、.nvmd-plugin 或 VS Code .code-snippets：languages 声明生效语言，contributes.snippets.items 里每条 prefix 输入时触发、body 为展开内容（$1 / $2 为光标占位），面板内提供示例说明、模板下载、单插件导出、前缀冲突提示以及启停 / 移除。',
          },
        ],
      },
      {
        title: '个性化与外观',
        items: [
          {
            title: '设置面板',
            desc: '左侧底部齿轮打开设置，可调整字体大小、行高、Tab 宽度、连字、自动换行、迷你地图、粘性滚动、平滑滚动、括号高亮、当前行高亮、智能建议、自动保存、保存时格式化、标签换行、面包屑与流光动画，并可一键重置。',
          },
          {
            title: '主题与记忆',
            desc: '浅色 / 深色主题跟随系统切换；侧栏宽度、文件树排序与忽略目录显示、打开的标签和编辑器设置会自动保存在本地。',
          },
          {
            title: '桌面端与浏览器预览',
            desc: '桌面端提供原生窗口、终端与文件系统能力；同一界面也可在浏览器预览中运行，通过本地中间件读写真机文件。',
          },
        ],
      },
    ],
  },
  {
    id: 'shortcuts',
    title: '快捷键速查',
    summary: '最常用快捷键速查，更多命令可在命令面板中搜索。',
    groups: [
      {
        title: '文件与标签',
        items: [
          { title: '保存当前文件', keys: '⌘/Ctrl+S' },
          { title: '关闭当前标签', keys: '⌘/Ctrl+W' },
          { title: '快速打开文件', keys: '⌘/Ctrl+P' },
        ],
      },
      {
        title: '面板与导航',
        items: [
          { title: '命令面板', keys: '⌘/Ctrl+Shift+P / F1' },
          {
            title: '关闭弹层 / 取消选中',
            keys: 'Esc',
            desc: '关闭当前弹窗、命令面板或菜单。',
          },
          {
            title: '切换书签',
            keys: 'Alt+B',
            desc: '在当前行添加或移除书签。',
          },
          { title: '编辑器查找', keys: '⌘/Ctrl+F' },
          { title: '查找并替换', keys: '⌘/Ctrl+H' },
          { title: '跳转到行', keys: '⌘/Ctrl+G' },
        ],
      },
      {
        title: '编辑与重构',
        items: [
          { title: '全局符号搜索', keys: '⌘/Ctrl+T' },
          { title: '重命名符号', keys: 'F2' },
          { title: '查找引用', keys: 'Shift+F12' },
          { title: 'Quick Fix', keys: 'Ctrl+.' },
          { title: '格式化文档', keys: 'Shift+Alt+F' },
        ],
      },
    ],
  },
];

const EN_SECTIONS: IdeManualSection[] = [
  {
    id: 'start',
    title: 'Getting Started',
    summary:
      'Meet the layout and three everyday entry points so you can start editing in seconds.',
    groups: [
      {
        title: 'Workspace layout',
        items: [
          {
            title: 'Left activity rail',
            desc: 'The vertical rail holds Project, Problems, Todos, Bookmarks, Source Control, Search and Plugins, with Settings pinned at the bottom. Drag the divider to resize the sidebar.',
          },
          {
            title: 'Tabs and editor',
            desc: 'Click a file in the explorer or quick open to load it in a tab. Multiple tabs support drag reordering, context menus and an unsaved dot.',
          },
          {
            title: 'Drop external files',
            desc: 'Drag a file from the OS into the window to auto-detect its language and open it; it gets an External badge, stays out of the project session, and saving writes directly back to the source file.',
          },
          {
            title: 'Top-right tools',
            desc: 'Run control, Command Palette, Keyboard Shortcuts, Feature Manual, Preview and Outline live here; the desktop window buttons share this corner.',
          },
          {
            title: 'Status bar',
            desc: 'Toggle terminal, new terminal, task panel, current path, port preview / process kill, problem counts, cursor position, font size and encoding.',
          },
        ],
      },
      {
        title: 'Everyday entry points',
        items: [
          {
            title: 'Quick Open',
            keys: '⌘/Ctrl+P',
            desc: 'Fuzzy match project files by name and press Enter to open.',
          },
          {
            title: 'Command Palette',
            keys: '⌘/Ctrl+Shift+P / F1',
            desc: 'Search and run every built-in command, such as commit graph, project tasks or split editor.',
          },
          {
            title: 'Feature Manual',
            desc: 'Click the book button at the top-right to reopen this manual and search all features live.',
          },
        ],
      },
    ],
  },
  {
    id: 'editing',
    title: 'Editing & Intelligence',
    summary: 'Save, format, complete and quick-fix — the full coding loop.',
    groups: [
      {
        title: 'Editing basics',
        items: [
          {
            title: 'Save & auto save',
            keys: '⌘/Ctrl+S',
            desc: 'Save the current file. Enable Auto Save and Format on Save in Settings; Save All is available from the Command Palette.',
          },
          {
            title: 'Find, replace & go to line',
            keys: '⌘/Ctrl+F / H / G',
            desc: 'Find, replace or jump to a line inside the editor.',
          },
          {
            title: 'Format document',
            keys: 'Shift+Alt+F',
            desc: 'Format the current file; also controlled by the Format on Save setting.',
          },
          {
            title: 'External change guard',
            desc: 'When another tool changes an open file, the IDE detects it: clean editors sync automatically, dirty editors ask whether to overwrite with disk or save the current buffer.',
          },
        ],
      },
      {
        title: 'Intelligence & diagnostics',
        items: [
          {
            title: 'Completions & snippets',
            desc: 'JS/TS, Vue and React syntax completion; component tags, props and events for Element Plus, Ant Design Vue and Vant; plus Emmet, Tailwind, path imports and auto close tag.',
          },
          {
            title: 'Quick Fix',
            keys: 'Ctrl+.',
            desc: 'Run Quick Fix at the cursor: remove unused imports, add missing imports from project exports and accept spelling suggestions.',
          },
          {
            title: 'Problems & diagnostics',
            desc: 'Opening a project auto-reviews js / jsx / tsx / ts / vue / html files: rule errors and warnings appear as squiggles in the editor and are grouped in the Problems panel (unopened files included; click to open and jump), alongside TypeScript, Vue and Error Lens diagnostics. Use the refresh button in the panel header to re-review.',
          },
          {
            title: 'Inline decorators & Blame',
            desc: 'Better Comments coloring, indent rainbow, and Git Blame inline at line end showing author, time and subject with a hover card.',
          },
          {
            title: 'Color decorators & picker',
            desc: 'Hex, rgb() and hsl() color values in CSS / LESS / SCSS / JS / TS / Vue render inline swatches; click or hover a swatch to open the picker and replace the color text directly.',
          },
          {
            title: 'Todos panel (TODO / FIXME)',
            desc: 'The Todos panel scans the project for TODO, FIXME, HACK, NOTE and XXX markers and groups them by file with line numbers and notes; click an item to jump there, or rescan from the header button.',
          },
          {
            title: 'Bookmarks',
            keys: 'Alt+B',
            desc: 'Toggle a bookmark on the current line, browse all bookmarks in the Bookmarks panel, or jump between them from the Command Palette.',
          },
        ],
      },
    ],
  },
  {
    id: 'navigation',
    title: 'Search, Navigation & Refactoring',
    summary:
      'Jump to files, symbols and references, then refactor safely across the project.',
    groups: [
      {
        title: 'Search & navigation',
        items: [
          {
            title: 'Quick Open',
            keys: '⌘/Ctrl+P',
            desc: 'Find and open project files by file name.',
          },
          {
            title: 'Workspace symbol search',
            keys: '⌘/Ctrl+T',
            desc: 'Search functions, components, classes and interfaces across files; results show kind, relative path and line, Enter reveals them.',
          },
          {
            title: 'Global search & replace',
            desc: 'The Search panel groups matches by file and supports the Aa (match case) and ab (whole word) toggles, which also apply to replacement; replace one hit or all hits with the new text.',
          },
          {
            title: 'Outline & breadcrumbs',
            desc: 'The Outline button shows the current file structure; breadcrumbs show the enclosing function, class or section.',
          },
        ],
      },
      {
        title: 'Refactoring',
        items: [
          {
            title: 'Rename symbol',
            keys: 'F2',
            desc: 'Rename a symbol across files while skipping comments and strings and handling template expressions; open files update in place, other files are written to disk.',
          },
          {
            title: 'Find references',
            keys: 'Shift+F12',
            desc: 'List every reference in the project with a code preview; click a result to reveal the file, line and column.',
          },
        ],
      },
    ],
  },
  {
    id: 'layout',
    title: 'Tabs, Splits, Terminal & Ports',
    summary:
      'Arrange multiple tabs, split panes, terminals and local ports around the editor.',
    groups: [
      {
        title: 'Tabs & splits',
        items: [
          {
            title: 'Tab management',
            desc: 'Drag to reorder, close the active tab with ⌘/Ctrl+W, or use the context menu to close others, all, unmodified or left tabs, and copy a path reference.',
          },
          {
            title: 'Split editor',
            desc: 'Use the tab context menu to split right or down and optionally move the tab into the new pane; dragging a tab onto the left, right or bottom edge of the editor also creates a split.',
          },
          {
            title: 'Switch split file',
            desc: 'The dropdown in the split pane header switches that pane to any open tab independently; if the previous file lived only in the pane it returns to the main tab bar.',
          },
        ],
      },
      {
        title: 'Terminal & ports',
        items: [
          {
            title: 'Multiple terminals per project',
            desc: 'Toggle the docked terminal from the status bar; New Terminal opens extra tabs for the same project with #2, #3 suffixes, each switchable and closable.',
          },
          {
            title: 'Terminal tools',
            desc: 'Search output and jump between matches, stop the running process, restart, copy output, clear the screen, use command suggestions and open local URLs.',
          },
          {
            title: 'Ports panel',
            desc: 'When a local server URL is detected the latest address appears in the status bar; the dropdown lists every port so you can open it or kill the process listening on it.',
          },
        ],
      },
    ],
  },
  {
    id: 'git',
    title: 'Git Version Control',
    summary:
      'Review, stage, commit, inspect history and resolve conflicts without leaving the IDE.',
    groups: [
      {
        title: 'Commit & sync',
        items: [
          {
            title: 'Source Control panel',
            desc: 'Shows the current branch and changed files; select files or all, write a message and commit, commit & push, or amend the last commit.',
          },
          {
            title: 'Pull, push & rollback',
            desc: 'The toolbar offers pull, push, rollback and refresh; click the branch name to list, create or switch branches; push checks remote status and conflicts first.',
          },
          {
            title: 'Per-file actions',
            desc: 'Each changed file can open a diff, show its history, or roll back only that file.',
          },
        ],
      },
      {
        title: 'Diffs & history',
        items: [
          {
            title: 'Hunk-level stage & discard',
            desc: 'The diff dialog lists changes as hunks; stage, unstage or discard each hunk separately instead of the whole file.',
          },
          {
            title: 'History & commit detail',
            desc: 'Search history by message or file; open a commit to see changed files and a side-by-side diff.',
          },
          {
            title: 'Commit graph',
            desc: 'Run Commit Graph from the Command Palette to see branch lanes and commit nodes; click a node to open its files and diff.',
          },
          {
            title: 'Merge conflict panel',
            desc: 'Open a file with conflict markers and run Resolve Conflicts to pick ours, theirs or both per block, or resolve all blocks to one side.',
          },
        ],
      },
    ],
  },
  {
    id: 'run',
    title: 'Run, Tasks & Preview',
    summary:
      'Run scripts, track task results and preview Markdown, HTML and images in real time.',
    groups: [
      {
        title: 'Run & tasks',
        items: [
          {
            title: 'Run control',
            desc: 'The run button in the tab bar reads package.json scripts and can start, stop or restart them; npm, pnpm, yarn and bun are detected automatically.',
          },
          {
            title: 'Project tasks panel',
            desc: 'Open Tasks from the status bar or Command Palette to list scripts, run or stop one, and see running state, exit code and duration.',
          },
          {
            title: 'HTML & URL preview',
            desc: 'Previewable HTML files open a live preview from the top-right button; detected local server URLs open straight from the status bar.',
          },
        ],
      },
      {
        title: 'Preview enhancements',
        items: [
          {
            title: 'Markdown preview',
            desc: 'Opening a .md file expands the preview automatically with GFM, inline HTML and local images; code blocks copy in one click; the side TOC jumps and highlights on scroll; editor and preview scroll in sync by ratio.',
          },
          {
            title: 'Image preview',
            desc: 'Image files open in a dedicated preview with zoom in, zoom out, fit and 1:1 actual size; drag to pan, scroll the wheel to zoom around the cursor, and double-click to toggle fit / 1:1.',
          },
        ],
      },
    ],
  },
  {
    id: 'appearance',
    title: 'Appearance, Plugins & Settings',
    summary: 'Tune plugins and settings until the workspace feels right.',
    groups: [
      {
        title: 'Plugins',
        items: [
          {
            title: 'Plugin panel',
            desc: 'The Plugins panel lists 18 built-in capability switches with search and reset: Snippets, Emmet, Tailwind, Vue, Element Plus, Ant Design Vue, Vant, React, ESLint, Format, Error Lens, Better Comments, Indent Rainbow, Path IntelliSense, Auto Tag, GitLens, Import Completion and LSP.',
          },
          {
            title: 'Custom plugins (in development)',
            desc: 'Custom plugins are still in development and currently only support snippet completion. Upload Schema v2 JSON, .nvmd-plugin or VS Code .code-snippets from the bottom of the Plugins panel: languages declares where it applies, each prefix in contributes.snippets.items triggers on typing and body expands with $1 / $2 cursor stops. The panel includes an example guide, template download, single-plugin export, prefix conflict hints and enable/remove controls.',
          },
        ],
      },
      {
        title: 'Personalization',
        items: [
          {
            title: 'Settings panel',
            desc: 'Open Settings from the gear at the bottom; tune font size, line height, tab size, ligatures, word wrap, minimap, sticky scroll, smooth scrolling, bracket highlighting, current line highlight, suggestions, auto save, format on save, tab wrapping, breadcrumbs and flow animation, and reset them in one click.',
          },
          {
            title: 'Theme & memory',
            desc: 'Light and dark themes follow the system; sidebar width, explorer sorting and ignored-directory visibility, open tabs and editor settings are remembered locally.',
          },
          {
            title: 'Desktop & browser preview',
            desc: 'The desktop app provides native windows, terminal and filesystem access; the same UI also runs in browser preview through the local dev middleware.',
          },
        ],
      },
    ],
  },
  {
    id: 'shortcuts',
    title: 'Shortcut Cheat Sheet',
    summary:
      'The most-used shortcuts; search the Command Palette for everything else.',
    groups: [
      {
        title: 'Files & tabs',
        items: [
          { title: 'Save current file', keys: '⌘/Ctrl+S' },
          { title: 'Close current tab', keys: '⌘/Ctrl+W' },
          { title: 'Quick Open', keys: '⌘/Ctrl+P' },
        ],
      },
      {
        title: 'Panels & navigation',
        items: [
          { title: 'Command Palette', keys: '⌘/Ctrl+Shift+P / F1' },
          {
            title: 'Close popup / cancel selection',
            keys: 'Esc',
            desc: 'Close the active dialog, palette or menu.',
          },
          {
            title: 'Toggle bookmark',
            keys: 'Alt+B',
            desc: 'Add or remove a bookmark on the current line.',
          },
          { title: 'Editor find', keys: '⌘/Ctrl+F' },
          { title: 'Find & replace', keys: '⌘/Ctrl+H' },
          { title: 'Go to line', keys: '⌘/Ctrl+G' },
        ],
      },
      {
        title: 'Editing & refactoring',
        items: [
          { title: 'Workspace symbol search', keys: '⌘/Ctrl+T' },
          { title: 'Rename symbol', keys: 'F2' },
          { title: 'Find references', keys: 'Shift+F12' },
          { title: 'Quick Fix', keys: 'Ctrl+.' },
          { title: 'Format document', keys: 'Shift+Alt+F' },
        ],
      },
    ],
  },
];

const PL_SECTIONS: IdeManualSection[] = [
  {
    id: 'start',
    title: 'Szybki start',
    summary:
      'Poznaj układ interfejsu i trzy najważniejsze wejścia, aby od razu zacząć edycję.',
    groups: [
      {
        title: 'Układ interfejsu',
        items: [
          {
            title: 'Lewy pasek aktywności',
            desc: 'Pionowy pasek zawiera Projekt, Problemy, Zadania, Zakładki, Kontrolę wersji, Wyszukiwanie i Wtyczki, a na dole Ustawienia. Szerokość panelu można zmieniać przeciąganiem.',
          },
          {
            title: 'Karty i edytor',
            desc: 'Kliknięcie pliku w drzewie lub szybkim otwieraniu otwiera go w karcie. Wiele kart obsługuje zmianę kolejności, menu kontekstowe i kropkę niezapisanych zmian.',
          },
          {
            title: 'Upuszczanie plików zewnętrznych',
            desc: 'Przeciągnij plik z systemu do okna, aby automatycznie rozpoznać język i otworzyć go. Otrzymuje oznaczenie „Zewn.”, nie trafia do sesji projektu, a zapis trafia bezpośrednio do pliku źródłowego.',
          },
          {
            title: 'Narzędzia w prawym górnym rogu',
            desc: 'Sterowanie uruchamianiem, paleta poleceń, skróty klawiszowe, podręcznik funkcji, podgląd i konspekt. Na wersji desktopowej znajdują się tu też przyciski okna.',
          },
          {
            title: 'Pasek stanu',
            desc: 'Przełącznik terminala, nowy terminal, panel zadań, ścieżka pliku, podgląd portu / zakończenie procesu, liczniki problemów, pozycja kursora, rozmiar czcionki i kodowanie.',
          },
        ],
      },
      {
        title: 'Najważniejsze wejścia',
        items: [
          {
            title: 'Szybkie otwieranie pliku',
            keys: '⌘/Ctrl+P',
            desc: 'Wyszukiwanie plików projektu po nazwie i otwarcie Enterem.',
          },
          {
            title: 'Paleta poleceń',
            keys: '⌘/Ctrl+Shift+P / F1',
            desc: 'Wyszukaj i uruchom dowolne wbudowane polecenie, np. graf commitów, zadania projektu lub podział edytora.',
          },
          {
            title: 'Podręcznik funkcji',
            desc: 'Kliknij przycisk książki w prawym górnym rogu, aby otworzyć ten podręcznik i wyszukać funkcje na żywo.',
          },
        ],
      },
    ],
  },
  {
    id: 'editing',
    title: 'Edycja i inteligentne podpowiedzi',
    summary:
      'Zapisywanie, formatowanie, podpowiedzi i Quick Fix w jednym miejscu.',
    groups: [
      {
        title: 'Podstawy edycji',
        items: [
          {
            title: 'Zapis i autozapis',
            keys: '⌘/Ctrl+S',
            desc: 'Zapisuje bieżący plik. W ustawieniach włączysz autozapis i formatowanie przy zapisie; Zapisz wszystko jest w palecie poleceń.',
          },
          {
            title: 'Znajdź, zamień i idź do linii',
            keys: '⌘/Ctrl+F / H / G',
            desc: 'Wyszukiwanie, zamiana lub przejście do linii w edytorze.',
          },
          {
            title: 'Formatowanie dokumentu',
            keys: 'Shift+Alt+F',
            desc: 'Formatuje bieżący plik; zależy też od ustawienia formatowania przy zapisie.',
          },
          {
            title: 'Ochrona przed zmianami zewnętrznymi',
            desc: 'Po zmianie pliku przez inne narzędzie IDE to wykrywa: czysty edytor synchronizuje się automatycznie, a przy niezapisanych zmianach pojawia się pytanie o nadpisanie lub zapis bieżącej treści.',
          },
        ],
      },
      {
        title: 'Podpowiedzi i diagnostyka',
        items: [
          {
            title: 'Podpowiedzi i snippety',
            desc: 'Uzupełnianie JS/TS, Vue i React; tagi, atrybuty i zdarzenia Element Plus, Ant Design Vue i Vant; Emmet, Tailwind, ścieżki importu i automatyczne domykanie tagów.',
          },
          {
            title: 'Quick Fix',
            keys: 'Ctrl+.',
            desc: 'Szybka naprawa w miejscu kursora: usuń nieużywane importy, dodaj brakujące importy z eksportów projektu i zaakceptuj podpowiedź pisowni.',
          },
          {
            title: 'Problemy i diagnostyka',
            desc: 'Po otwarciu projektu automatycznie przeglądane są pliki js / jsx / tsx / ts / vue / html: błędy i ostrzeżenia reguł pojawiają się jako falowane podkreślenia w edytorze i są zbierane w panelu Problemy (także dla nieotwartych plików — kliknięcie otwiera plik i przenosi do wiersza), obok diagnostyki TypeScript, Vue i Error Lens. Przycisk odświeżania w nagłówku panelu uruchamia przegląd ponownie.',
          },
          {
            title: 'Dekoracje w linii i Blame',
            desc: 'Kolorowanie Better Comments, tęcza wcięć i Git Blame na końcu linii z autorem, czasem i opisem commita po najechaniu.',
          },
          {
            title: 'Dekoracje kolorów i próbnik',
            desc: 'Wartości kolorów hex, rgb() i hsl() w plikach CSS / LESS / SCSS / JS / TS / Vue pokazują próbki kolorów w linii; kliknięcie lub najechanie otwiera próbnik, który pozwala wybrać kolor i zastąpić tekst.',
          },
          {
            title: 'Panel zadań (TODO / FIXME)',
            desc: 'Panel Zadania skanuje projekt pod kątem znaczników TODO, FIXME, HACK, NOTE i XXX i grupuje je według plików z numerem linii i opisem; kliknięcie przenosi do miejsca, a przycisk w nagłówku skanuje ponownie.',
          },
          {
            title: 'Zakładki',
            keys: 'Alt+B',
            desc: 'Dodaj lub usuń zakładkę w bieżącej linii, przeglądaj wszystkie w panelu Zakładki lub przechodź między nimi z palety poleceń.',
          },
        ],
      },
    ],
  },
  {
    id: 'navigation',
    title: 'Wyszukiwanie, nawigacja i refaktoryzacja',
    summary:
      'Skacz do plików, symboli i odwołań oraz bezpiecznie refaktoryzuj cały projekt.',
    groups: [
      {
        title: 'Wyszukiwanie i nawigacja',
        items: [
          {
            title: 'Szybkie otwieranie pliku',
            keys: '⌘/Ctrl+P',
            desc: 'Znajdź i otwórz plik projektu po nazwie.',
          },
          {
            title: 'Wyszukiwanie symboli w projekcie',
            keys: '⌘/Ctrl+T',
            desc: 'Szukaj funkcji, komponentów, klas i interfejsów w plikach; wyniki pokazują typ, ścieżkę i linię, Enter przenosi do symbolu.',
          },
          {
            title: 'Wyszukiwanie i zamiana globalna',
            desc: 'Panel Wyszukiwanie grupuje trafienia według plików i obsługuje przełączniki Aa (wielkość liter) oraz ab (całe słowa), które działają też przy zamianie; pozwala zastąpić pojedyncze lub wszystkie trafienia nowym tekstem.',
          },
          {
            title: 'Konspekt i nawigacja okruszkowa',
            desc: 'Przycisk Konspekt pokazuje strukturę bieżącego pliku, a okruszki funkcję, klasę lub sekcję, w której jest kursor.',
          },
        ],
      },
      {
        title: 'Refaktoryzacja',
        items: [
          {
            title: 'Zmień nazwę symbolu',
            keys: 'F2',
            desc: 'Zmiana nazwy w plikach z pominięciem komentarzy i łańcuchów oraz z obsługą wyrażeń w szablonach; otwarte pliki aktualizują model, pozostałe są zapisywane na dysku.',
          },
          {
            title: 'Znajdź odwołania',
            keys: 'Shift+F12',
            desc: 'Lista wszystkich odwołań w projekcie z podglądem kodu; kliknięcie przenosi do pliku, linii i kolumny.',
          },
        ],
      },
    ],
  },
  {
    id: 'layout',
    title: 'Karty, podział, terminal i porty',
    summary:
      'Wiele kart, dzielone panele, terminale i lokalne porty wokół edytora.',
    groups: [
      {
        title: 'Karty i podział',
        items: [
          {
            title: 'Zarządzanie kartami',
            desc: 'Przeciąganie zmienia kolejność, ⌘/Ctrl+W zamyka aktywną kartę; menu kontekstowe zamyka inne, wszystkie, niezmienione lub karty po lewej oraz kopiuje ścieżkę.',
          },
          {
            title: 'Podział edytora',
            desc: 'W menu kontekstowym karty podziel edytor w prawo lub w dół, opcjonalnie przenosząc kartę do nowego panelu. Przeciągnięcie karty na lewą, prawą lub dolną krawędź edytora również tworzy podział.',
          },
          {
            title: 'Przełączanie pliku w panelu',
            desc: 'Lista rozwijana w nagłówku dzielonego panelu przełącza go niezależnie na dowolną otwartą kartę; poprzedni plik wraca do głównych kart, jeśli istniał tylko w panelu.',
          },
        ],
      },
      {
        title: 'Terminal i porty',
        items: [
          {
            title: 'Wiele terminali dla projektu',
            desc: 'Pasek stanu przełącza dokowany terminal; Nowy terminal otwiera kolejne karty tego samego projektu z numerami #2, #3, każdą można przełączać i zamykać osobno.',
          },
          {
            title: 'Możliwości terminala',
            desc: 'Wyszukiwanie wyjścia i skakanie między trafieniami, zatrzymanie procesu, restart, kopiowanie, czyszczenie ekranu, podpowiedzi poleceń i otwieranie lokalnych adresów.',
          },
          {
            title: 'Panel portów',
            desc: 'Po wykryciu lokalnego adresu najnowszy pojawia się na pasku stanu; lista rozwijana pokazuje wszystkie porty, pozwala je otworzyć lub zakończyć proces nasłuchujący na porcie.',
          },
        ],
      },
    ],
  },
  {
    id: 'git',
    title: 'Kontrola wersji Git',
    summary:
      'Przeglądaj zmiany, etapuj, commituj, oglądaj historię i rozwiązuj konflikty bez opuszczania IDE.',
    groups: [
      {
        title: 'Commit i synchronizacja',
        items: [
          {
            title: 'Panel kontroli wersji',
            desc: 'Pokazuje bieżącą gałąź i zmienione pliki; wybierz pliki lub wszystkie, wpisz wiadomość i commituj, commituj i wypchnij albo popraw ostatni commit (Amend).',
          },
          {
            title: 'Pull, push i wycofanie',
            desc: 'Pasek narzędzi oferuje pull, push, wycofanie i odświeżenie; kliknięcie gałęzi pokazuje listę, tworzenie i przełączanie gałęzi, a push sprawdza zdalny stan i konflikty.',
          },
          {
            title: 'Operacje na plikach',
            desc: 'Dla każdego zmienionego pliku można otworzyć diff, historię pliku lub wycofać tylko jego zmiany.',
          },
        ],
      },
      {
        title: 'Diffy i historia',
        items: [
          {
            title: 'Etapowanie i odrzucanie bloków',
            desc: 'Okno diff pokazuje zmiany jako hunki; każdy blok można osobno dodać do indeksu, usunąć z indeksu lub odrzucić, bez operowania całym plikiem.',
          },
          {
            title: 'Historia i szczegóły commita',
            desc: 'Historię można filtrować po wiadomości lub pliku; po otwarciu commita widać listę zmienionych plików i diff obok siebie.',
          },
          {
            title: 'Graf commitów',
            desc: 'Uruchom Graf commitów z palety poleceń, aby zobaczyć ścieżki gałęzi i węzły commitów; kliknięcie węzła otwiera pliki i diff.',
          },
          {
            title: 'Panel konfliktów scalania',
            desc: 'Otwórz plik ze znacznikami konfliktu i uruchom Rozwiąż konflikty, aby dla każdego bloku wybrać naszą, ich lub obie wersje, albo rozwiązać wszystko na jedną stronę.',
          },
        ],
      },
    ],
  },
  {
    id: 'run',
    title: 'Uruchamianie, zadania i podgląd',
    summary:
      'Uruchamiaj skrypty, śledź zadania i podglądaj Markdown, HTML oraz obrazy na żywo.',
    groups: [
      {
        title: 'Uruchamianie i zadania',
        items: [
          {
            title: 'Sterowanie uruchamianiem',
            desc: 'Przycisk w pasku kart czyta skrypty package.json i pozwala je uruchomić, zatrzymać lub zrestartować; npm, pnpm, yarn i bun są wykrywane automatycznie.',
          },
          {
            title: 'Panel zadań projektu',
            desc: 'Otwórz Zadania z paska stanu lub palety poleceń, aby zobaczyć listę skryptów, uruchomić lub zatrzymać skrypt oraz sprawdzić stan, kod wyjścia i czas.',
          },
          {
            title: 'Podgląd HTML i adresów',
            desc: 'Pliki HTML z podglądem otwierają podgląd na żywo z prawego górnego przycisku; wykryte adresy lokalne otwierasz bezpośrednio z paska stanu.',
          },
        ],
      },
      {
        title: 'Rozszerzenia podglądu',
        items: [
          {
            title: 'Podgląd Markdown',
            desc: 'Plik .md automatycznie otwiera podgląd z GFM, wbudowanym HTML i lokalnymi obrazami; blok kodu kopiuje się jednym kliknięciem; spis treści skacze i podświetla się przy przewijaniu; edytor i podgląd przewijają się synchronicznie.',
          },
          {
            title: 'Podgląd obrazów',
            desc: 'Pliki obrazów otwierają osobny podgląd z powiększaniem, pomniejszaniem, dopasowaniem do okna i rozmiarem 1:1; przeciąganie przesuwa obraz, kółko myszy zmienia zoom wokół kursora, a podwójne kliknięcie przełącza dopasowanie / 1:1.',
          },
        ],
      },
    ],
  },
  {
    id: 'appearance',
    title: 'Wygląd, wtyczki i ustawienia',
    summary: 'Dostosuj wtyczki i ustawienia, aby praca była wygodna.',
    groups: [
      {
        title: 'Wtyczki',
        items: [
          {
            title: 'Panel wtyczek',
            desc: 'Panel Wtyczki zawiera 18 wbudowanych przełączników z wyszukiwaniem i resetowaniem: Snippety, Emmet, Tailwind, Vue, Element Plus, Ant Design Vue, Vant, React, ESLint, Formatowanie, Error Lens, Better Comments, Tęcza wcięć, Path IntelliSense, Auto Tag, GitLens, Uzupełnianie importów i LSP.',
          },
          {
            title: 'Własne wtyczki (w trakcie rozwoju)',
            desc: 'Własne wtyczki są wciąż w trakcie rozwoju i obecnie obsługują tylko fragmenty kodu. Na dole panelu wtyczek można przesłać JSON Schema v2, .nvmd-plugin lub VS Code .code-snippets: languages określa języki, każdy prefix w contributes.snippets.items uruchamia się po wpisaniu, a body to wstawiany tekst ($1 / $2 to pozycje kursora). Panel zawiera przykład, szablon do pobrania, eksport, ostrzeżenia o konfliktach prefiksów oraz włączanie i usuwanie.',
          },
        ],
      },
      {
        title: 'Personalizacja',
        items: [
          {
            title: 'Panel ustawień',
            desc: 'Otwarte zębatką na dole; ustaw rozmiar czcionki, wysokość linii, szerokość tabulatora, ligatury, zawijanie wierszy, minimapę, przyklejone przewijanie, płynne przewijanie, podświetlanie nawiasów i bieżącej linii, podpowiedzi, autozapis, formatowanie przy zapisie, zawijanie kart, okruszki i animację przepływu oraz zresetuj wszystko jednym kliknięciem.',
          },
          {
            title: 'Motyw i zapamiętywanie',
            desc: 'Jasny i ciemny motyw podąża za systemem; szerokość panelu, sortowanie drzewa i widoczność ignorowanych katalogów, otwarte karty oraz ustawienia edytora są zapamiętywane lokalnie.',
          },
          {
            title: 'Desktop i podgląd w przeglądarce',
            desc: 'Aplikacja desktopowa daje natywne okna, terminal i dostęp do plików; ten sam interfejs działa też w podglądzie przeglądarkowym przez lokalne oprogramowanie pośredniczące.',
          },
        ],
      },
    ],
  },
  {
    id: 'shortcuts',
    title: 'Ściągawka skrótów',
    summary:
      'Najczęstsze skróty; pozostałe polecenia znajdziesz w palecie poleceń.',
    groups: [
      {
        title: 'Pliki i karty',
        items: [
          { title: 'Zapisz bieżący plik', keys: '⌘/Ctrl+S' },
          { title: 'Zamknij bieżącą kartę', keys: '⌘/Ctrl+W' },
          { title: 'Szybkie otwieranie pliku', keys: '⌘/Ctrl+P' },
        ],
      },
      {
        title: 'Panele i nawigacja',
        items: [
          { title: 'Paleta poleceń', keys: '⌘/Ctrl+Shift+P / F1' },
          {
            title: 'Zamknij okno / anuluj wybór',
            keys: 'Esc',
            desc: 'Zamyka bieżące okno, paletę lub menu.',
          },
          {
            title: 'Przełącz zakładkę',
            keys: 'Alt+B',
            desc: 'Dodaje lub usuwa zakładkę w bieżącej linii.',
          },
          { title: 'Wyszukaj w edytorze', keys: '⌘/Ctrl+F' },
          { title: 'Znajdź i zamień', keys: '⌘/Ctrl+H' },
          { title: 'Idź do linii', keys: '⌘/Ctrl+G' },
        ],
      },
      {
        title: 'Edycja i refaktoryzacja',
        items: [
          { title: 'Wyszukiwanie symboli', keys: '⌘/Ctrl+T' },
          { title: 'Zmień nazwę symbolu', keys: 'F2' },
          { title: 'Znajdź odwołania', keys: 'Shift+F12' },
          { title: 'Quick Fix', keys: 'Ctrl+.' },
          { title: 'Formatuj dokument', keys: 'Shift+Alt+F' },
        ],
      },
    ],
  },
];

const MANUAL_BY_LOCALE: Record<IdeManualLocale, IdeManualSection[]> = {
  zh: ZH_SECTIONS,
  en: EN_SECTIONS,
  pl: PL_SECTIONS,
};

export function getIdeManualSections(
  locale?: string | null,
): IdeManualSection[] {
  return MANUAL_BY_LOCALE[normalizeIdeManualLocale(locale)];
}

/** 按关键字过滤手册：每个词都需命中标题、说明或快捷键；命中章节 / 分组标题则保留整组 */
export function filterIdeManualSections(
  sections: readonly IdeManualSection[],
  rawQuery: string,
): IdeManualSection[] {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return sections as IdeManualSection[];
  const tokens = query.split(/\s+/).filter(Boolean);
  const matches = (text: string | undefined) => {
    if (!text) return false;
    const lower = text.toLowerCase();
    return tokens.every((token) => lower.includes(token));
  };
  const out: IdeManualSection[] = [];
  for (const section of sections) {
    if (matches(section.title) || matches(section.summary)) {
      out.push(section);
      continue;
    }
    const groups: IdeManualGroup[] = [];
    for (const group of section.groups) {
      if (matches(group.title)) {
        groups.push(group);
        continue;
      }
      const items = group.items.filter(
        (item) =>
          matches(item.title) || matches(item.desc) || matches(item.keys),
      );
      if (items.length) groups.push({ ...group, items });
    }
    if (groups.length) out.push({ ...section, groups });
  }
  return out;
}

/** 统计过滤后的功能条目数（用于搜索空态） */
export function countIdeManualItems(
  sections: readonly IdeManualSection[],
): number {
  let total = 0;
  for (const section of sections) {
    for (const group of section.groups) total += group.items.length;
  }
  return total;
}
