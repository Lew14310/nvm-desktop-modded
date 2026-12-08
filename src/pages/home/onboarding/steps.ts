import {
  BookOpen,
  Check,
  CheckCheck,
  CloudDownload,
  Coffee,
  Folder,
  FolderGit2,
  FolderTree,
  Keyboard,
  NotebookPen,
  Palette,
  Rocket,
  Settings2,
  Sparkles,
  Star,
  Terminal,
  Variable,
  Video,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

export type OnboardingStepId =
  | 'welcome'
  | 'bookmarks'
  | 'shell'
  | 'versions'
  | 'jdk'
  | 'projects'
  | 'cloud'
  | 'workspace'
  | 'theme'
  | 'shortcut'
  | 'setting'
  | 'ready';

export type OnboardingPoint = { icon: LucideIcon; label: string };

export type OnboardingStep = {
  id: OnboardingStepId;
  title: string;
  description: string;
  icon: LucideIcon;
  /** 有 path 的步骤会多一个「打开此页」，点了收起引导并直接跳过去 */
  path?: string;
  points?: OnboardingPoint[];
  codes?: string[];
  note?: string;
  link?: string;
};

const isWindows = OS_PLATFORM === 'win32';

/** 欢迎页一次性把一级导航里的模块列全。 */
export const overviewModules: {
  icon: LucideIcon;
  label: string;
  literal?: boolean;
}[] = [
  { icon: Star, label: 'bookmark' },
  { icon: Terminal, label: 'NODE', literal: true },
  { icon: Coffee, label: 'JDK', literal: true },
  { icon: FolderGit2, label: 'cloudProject' },
  { icon: NotebookPen, label: 'memo' },
  { icon: Wrench, label: 'Tools' },
  { icon: BookOpen, label: 'novel' },
  { icon: Settings2, label: 'Setting' },
];

export const onboardingSteps: OnboardingStep[] = [
  {
    id: 'welcome',
    title: 'Onboarding-Welcome-Title',
    description: 'Onboarding-Welcome-Description',
    icon: Rocket,
    note: 'Onboarding-Welcome-Note',
  },
  {
    id: 'bookmarks',
    title: 'Onboarding-Bookmarks-Title',
    description: 'Onboarding-Bookmarks-Description',
    icon: Star,
    path: '/bookmarks',
    points: [
      { icon: Star, label: 'Onboarding-Bookmarks-P1' },
      { icon: Folder, label: 'Onboarding-Bookmarks-P2' },
    ],
    note: 'Onboarding-Bookmarks-Note',
  },
  {
    id: 'shell',
    title: 'Onboarding-Shell-Title',
    description: 'Onboarding-Shell-Description',
    icon: Terminal,
    points: [
      {
        icon: Terminal,
        label: isWindows ? 'Onboarding-Shell-Windows' : 'Tip-Content',
      },
      { icon: CheckCheck, label: 'Onboarding-Shell-Help' },
    ],
    codes: [
      isWindows
        ? '%USERPROFILE%\\.nvmd\\bin'
        : 'export NVMD_DIR="$HOME/.nvmd"\nexport PATH="$NVMD_DIR/bin:$PATH"',
    ],
  },
  {
    id: 'versions',
    title: 'Onboarding-Versions-Title',
    description: 'Onboarding-Versions-Description',
    icon: CloudDownload,
    path: '/versions',
    points: [
      { icon: CloudDownload, label: 'Guide-Install-Description' },
      { icon: Check, label: 'Guide-Global' },
      { icon: Folder, label: 'Onboarding-Versions-P3' },
    ],
  },
  {
    id: 'jdk',
    title: 'Onboarding-Jdk-Title',
    description: 'Onboarding-Jdk-Description',
    icon: Coffee,
    path: '/jdk',
    points: [
      { icon: Coffee, label: 'Onboarding-Jdk-P1' },
      { icon: Check, label: 'Onboarding-Jdk-P2' },
    ],
  },
  {
    id: 'projects',
    title: 'Onboarding-Projects-Title',
    description: 'Onboarding-Projects-Description',
    icon: Folder,
    path: '/projects',
    points: [
      { icon: Folder, label: 'Guide-Project' },
      { icon: FolderTree, label: 'Onboarding-Projects-P2' },
      { icon: Folder, label: 'Guide-Resolution' },
    ],
    codes: ['nvmd use node_version --project'],
  },
  {
    id: 'cloud',
    title: 'Onboarding-Cloud-Title',
    description: 'Onboarding-Cloud-Description',
    icon: FolderGit2,
    path: '/cloud-project',
    points: [
      { icon: CloudDownload, label: 'Onboarding-Cloud-P1' },
      { icon: FolderGit2, label: 'Onboarding-Cloud-P2' },
    ],
  },
  {
    id: 'workspace',
    title: 'Onboarding-Workspace-Title',
    description: 'Onboarding-Workspace-Description',
    icon: NotebookPen,
    path: '/memos',
    points: [
      { icon: NotebookPen, label: 'Onboarding-Workspace-P1' },
      { icon: BookOpen, label: 'Onboarding-Workspace-P2' },
      { icon: Wrench, label: 'Onboarding-Workspace-P3' },
    ],
  },
  {
    id: 'theme',
    title: 'Onboarding-Theme-Title',
    description: 'Onboarding-Theme-Description',
    icon: Palette,
    path: '/theme',
    points: [
      { icon: Palette, label: 'Onboarding-Appearance-Help' },
      { icon: Video, label: 'Onboarding-Theme-P2' },
      { icon: Settings2, label: 'Onboarding-Theme-P3' },
    ],
    note: 'Onboarding-Theme-Note',
  },
  {
    id: 'shortcut',
    title: 'Onboarding-Shortcut-Title',
    description: 'Onboarding-Shortcut-Description',
    icon: Keyboard,
    path: '/setting',
    points: [
      { icon: Keyboard, label: 'Onboarding-Shortcut-P1' },
      { icon: Settings2, label: 'Onboarding-Shortcut-P2' },
      { icon: Sparkles, label: 'Onboarding-Shortcut-P3' },
    ],
    codes: ['Alt + Space'],
  },
  {
    id: 'setting',
    title: 'Onboarding-Setting-Title',
    description: 'Onboarding-Setting-Description',
    icon: Settings2,
    path: '/setting',
    points: [
      { icon: Settings2, label: 'Onboarding-Settings-Help' },
      { icon: CloudDownload, label: 'Onboarding-Setting-P2' },
      { icon: Folder, label: 'Onboarding-Directory-Note' },
      ...(isWindows ? [{ icon: Variable, label: 'Env-Vars' }] : []),
    ],
  },
  {
    id: 'ready',
    title: 'Onboarding-Ready-Title',
    description: 'Onboarding-Ready-Description',
    icon: CheckCheck,
    path: '/versions',
    points: [
      { icon: Terminal, label: 'Guide-Verify-Description' },
      { icon: Sparkles, label: 'Onboarding-Ready-P1' },
    ],
    codes: ['node --version', 'nvmd --help'],
    link: 'Guide-Issues',
  },
];
