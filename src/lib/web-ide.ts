/**
 * 网页版 IDE 的纯函数工具：路径拆分、语言识别、文件图标标签。
 * 不碰 monaco / DOM，方便单测，也让组件只负责界面与状态。
 */

/** 文件图标色调：样式表里按 data-tone 上色 */
export type FileTone =
  | 'ts'
  | 'js'
  | 'vue'
  | 'json'
  | 'css'
  | 'html'
  | 'md'
  | 'img'
  | 'config'
  | 'text';

export type FileBadge = {
  /** 图标里的短标签，最多 3~4 个大写字母 */
  label: string;
  tone: FileTone;
};

/** 取路径最后一段（同时兼容 / 与 \，忽略末尾分隔符） */
export function baseName(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, '');
  const index = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  return index >= 0 ? trimmed.slice(index + 1) : trimmed;
}

/** 按目录自身风格拼子路径：Windows 盘符路径用 \，其余用 / */
export function joinPath(dir: string, name: string): string {
  const separator = dir.includes('\\') && !dir.includes('/') ? '\\' : '/';
  const trimmed = dir.replace(/[\\/]+$/, '');
  if (!trimmed) return `${separator}${name}`;
  return `${trimmed}${separator}${name}`;
}

/** 扩展名（小写、不带点）；没有扩展名或点开头的隐藏文件返回空串 */
export function extensionOf(path: string): string {
  const name = baseName(path);
  const index = name.lastIndexOf('.');
  if (index <= 0 || index === name.length - 1) return '';
  return name.slice(index + 1).toLowerCase();
}

/** 相对根目录展示用的路径（分隔符统一成 /），不在根目录下时原样返回 */
export function relativeTo(root: string, path: string): string {
  const normalizedRoot = root.replace(/[\\/]+$/, '');
  if (!path.startsWith(normalizedRoot)) return path;
  const rest = path.slice(normalizedRoot.length).replace(/^[\\/]+/, '');
  return rest ? rest.replace(/\\/g, '/') : baseName(path);
}

const LANGUAGE_BY_EXT: Record<string, string> = {
  ts: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  tsx: 'typescriptreact',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascriptreact',
  json: 'json',
  jsonc: 'json',
  json5: 'json',
  css: 'css',
  scss: 'scss',
  less: 'less',
  html: 'html',
  htm: 'html',
  vue: 'vue',
  md: 'markdown',
  mdx: 'markdown',
  markdown: 'markdown',
  svg: 'xml',
  xml: 'xml',
  yml: 'yaml',
  yaml: 'yaml',
  toml: 'ini',
  ini: 'ini',
  conf: 'ini',
  env: 'ini',
  properties: 'ini',
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell',
  py: 'python',
  rs: 'rust',
  go: 'go',
  java: 'java',
  kt: 'kotlin',
  c: 'cpp',
  h: 'cpp',
  cc: 'cpp',
  cpp: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  php: 'php',
  rb: 'ruby',
  lua: 'lua',
  sql: 'sql',
  graphql: 'graphql',
  gql: 'graphql',
  dockerfile: 'dockerfile',
  powershell: 'powershell',
  ps1: 'powershell',
  bat: 'bat',
  cmd: 'bat',
  txt: 'plaintext',
  log: 'plaintext',
};

const LANGUAGE_BY_NAME: Record<string, string> = {
  dockerfile: 'dockerfile',
  makefile: 'plaintext',
  '.env': 'ini',
  '.env.local': 'ini',
  '.gitignore': 'plaintext',
  '.npmrc': 'ini',
  '.editorconfig': 'ini',
  '.prettierrc': 'json',
  '.babelrc': 'json',
  'tsconfig.json': 'json',
};

/** 按文件名 / 扩展名给出 Monaco 语言 id，未知类型退回纯文本 */
export function languageForPath(path: string): string {
  const name = baseName(path).toLowerCase();
  const byName = LANGUAGE_BY_NAME[name];
  if (byName) return byName;
  const ext = extensionOf(path);
  return LANGUAGE_BY_EXT[ext] ?? 'plaintext';
}

const BADGE_BY_EXT: Record<string, FileBadge> = {
  ts: { label: 'TS', tone: 'ts' },
  mts: { label: 'TS', tone: 'ts' },
  cts: { label: 'TS', tone: 'ts' },
  tsx: { label: 'TS', tone: 'ts' },
  js: { label: 'JS', tone: 'js' },
  mjs: { label: 'JS', tone: 'js' },
  cjs: { label: 'JS', tone: 'js' },
  jsx: { label: 'JS', tone: 'js' },
  vue: { label: 'VUE', tone: 'vue' },
  json: { label: '{}', tone: 'json' },
  jsonc: { label: '{}', tone: 'json' },
  json5: { label: '{}', tone: 'json' },
  css: { label: 'CSS', tone: 'css' },
  scss: { label: 'CSS', tone: 'css' },
  less: { label: 'CSS', tone: 'css' },
  html: { label: '<>', tone: 'html' },
  htm: { label: '<>', tone: 'html' },
  xml: { label: '<>', tone: 'html' },
  svg: { label: '<>', tone: 'img' },
  md: { label: 'MD', tone: 'md' },
  mdx: { label: 'MD', tone: 'md' },
  markdown: { label: 'MD', tone: 'md' },
  png: { label: 'IMG', tone: 'img' },
  jpg: { label: 'IMG', tone: 'img' },
  jpeg: { label: 'IMG', tone: 'img' },
  gif: { label: 'IMG', tone: 'img' },
  webp: { label: 'IMG', tone: 'img' },
  ico: { label: 'IMG', tone: 'img' },
  yml: { label: 'CFG', tone: 'config' },
  yaml: { label: 'CFG', tone: 'config' },
  toml: { label: 'CFG', tone: 'config' },
  ini: { label: 'CFG', tone: 'config' },
  conf: { label: 'CFG', tone: 'config' },
  env: { label: 'CFG', tone: 'config' },
  lock: { label: 'CFG', tone: 'config' },
  sh: { label: 'SH', tone: 'text' },
  bash: { label: 'SH', tone: 'text' },
  zsh: { label: 'SH', tone: 'text' },
  py: { label: 'PY', tone: 'text' },
  rs: { label: 'RS', tone: 'text' },
  go: { label: 'GO', tone: 'text' },
  java: { label: 'JV', tone: 'text' },
  sql: { label: 'SQL', tone: 'text' },
  txt: { label: 'TXT', tone: 'text' },
  log: { label: 'LOG', tone: 'text' },
};

const CONFIG_NAMES = new Set([
  'dockerfile',
  'makefile',
  '.gitignore',
  '.gitattributes',
  '.npmrc',
  '.env',
  '.env.local',
  '.editorconfig',
  'license',
  'readme',
]);

/** 文件树 / 标签页用的小图标标签与色调 */
export function fileBadge(path: string): FileBadge {
  const name = baseName(path).toLowerCase();
  if (CONFIG_NAMES.has(name)) {
    if (name === 'readme') return { label: 'MD', tone: 'md' };
    if (name === 'license') return { label: 'TXT', tone: 'text' };
    return { label: 'CFG', tone: 'config' };
  }
  // 其余点开头的隐藏文件（.prettierrc / .nvmrc …）一律按配置文件用灰色标记
  if (name.startsWith('.')) return { label: 'CFG', tone: 'config' };
  const ext = extensionOf(path);
  return BADGE_BY_EXT[ext] ?? { label: 'TXT', tone: 'text' };
}

/** 终端停靠区展开时占用的高度：工具栏 40 + 正文高度（项目内贴底，无底部留边） */
export function dockOverlayInset(collapsed: boolean, termHeight: number) {
  return collapsed ? 0 : 40 + Math.max(0, termHeight);
}

/** 项目展示名：别名（可写中文名）优先，其次项目名，最后兜底目录名 */
export function projectLabel(project: {
  name?: string | null;
  alias?: string | null;
  path: string;
}): string {
  return (project.alias || project.name || '').trim() || baseName(project.path);
}

/** 网页 IDE 的路由地址：/项目名（中文直接进路径并做 URL 编码） */
export function idePathFor(label: string): string {
  return `/${encodeURIComponent(label.trim())}`;
}

/**
 * 每个项目固定的 IDE 页面名（窗口 / 标签页 target）：
 * 同一项目再次打开时浏览器和桌面端都会聚焦已打开的页面，而不是再开一个。
 * 只用 Tauri 窗口 label 允许的字符（字母数字与 -）。
 */
/** 最多同时打开的独立开发窗口数，超出时提示先关一个 */
export const MAX_IDE_WINDOWS = 2;

export function webIdeWindowLabel(label: string): string {
  let hash = 2166136261;
  for (const ch of label.trim()) {
    const code = ch.codePointAt(0) ?? 0;
    hash = Math.imul(hash ^ code, 16777619);
  }
  return `web-ide-${(hash >>> 0).toString(36)}`;
}

/** 解析路由参数 / 地址栏片段里的百分号编码，坏编码原样返回不抛错 */
export function decodeProjectParam(raw: string | undefined | null): string {
  if (!raw) return '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** 地址栏 pathname 解码成可比对的展示路径（统一去掉尾部斜杠） */
export function decodePathname(pathname: string): string {
  const decoded = decodeProjectParam(pathname);
  if (decoded.length > 1 && decoded.endsWith('/')) {
    return decoded.replace(/\/+$/, '');
  }
  return decoded;
}

/** 标签页里的短语言名（状态栏展示用） */
export function languageLabel(language: string): string {
  switch (language) {
    case 'typescript':
      return 'TypeScript';
    case 'typescriptreact':
      return 'TypeScript JSX';
    case 'javascript':
      return 'JavaScript';
    case 'javascriptreact':
      return 'JavaScript JSX';
    case 'plaintext':
      return 'Plain Text';
    case 'vue':
      return 'Vue';
    default:
      return language.charAt(0).toUpperCase() + language.slice(1);
  }
}
