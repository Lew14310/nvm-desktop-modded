import {
  BookMarked,
  BookOpen,
  Coffee,
  FolderGit2,
  ClipboardList,
  Gamepad2,
  NotebookPen,
  Radar,
  Settings,
  Star,
  Terminal,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

/**
 * 一级导航的内置清单。
 *
 * 顺序、显隐、默认页都可以在「设置 → 菜单」里改，但那三样只存键名，
 * 文案和图标的唯一来源仍在这里——所以这个文件被首页和设置页同时引用。
 */
export type NavKey =
  | 'bookmark'
  | 'node'
  | 'jdk'
  | 'cloudProject'
  | 'memo'
  | 'clipboard'
  | 'tools'
  | 'commands'
  | 'netlog'
  | 'novel'
  | 'game'
  | 'setting'
  | 'env-vars';

export type NavItem = {
  key: NavKey;
  /** i18n key；`literal` 为真时直接当文案用（NODE / JDK 这类不翻译） */
  label: string;
  literal?: boolean;
  icon: LucideIcon;
  /** 有 path 的项是路由页，没有的是动作项（如 Windows 环境变量） */
  path?: string;
};

export const NAV_ITEMS: NavItem[] = [
  { key: 'bookmark', label: 'bookmark', icon: Star, path: '/bookmarks' },
  {
    key: 'node',
    label: 'NODE',
    literal: true,
    icon: Terminal,
    path: '/versions',
  },
  { key: 'jdk', label: 'JDK', literal: true, icon: Coffee, path: '/jdk' },
  {
    key: 'cloudProject',
    label: 'cloudProject',
    icon: FolderGit2,
    path: '/cloud-project',
  },
  { key: 'memo', label: 'memo', icon: NotebookPen, path: '/memos' },
  {
    key: 'clipboard',
    label: 'clipboard',
    icon: ClipboardList,
    path: '/clipboard',
  },
  { key: 'tools', label: 'Tools', icon: Wrench, path: '/tools' },
  {
    key: 'commands',
    label: 'commands',
    icon: BookMarked,
    path: '/commands',
  },
  { key: 'netlog', label: 'netlog', icon: Radar, path: '/netlog' },
  { key: 'novel', label: 'novel', icon: BookOpen, path: '/novels' },
  { key: 'game', label: 'game', icon: Gamepad2, path: '/game' },
  // 设置底下是二级菜单（设置 / 主题 / 提示 / 配置），见 setting-tabs.tsx。
  // 「版本与更新」已经并入设置页（UpdatePanel 就在 setting.tsx 里），不再单独占一栏。
  { key: 'setting', label: 'Setting', icon: Settings, path: '/setting' },
];
