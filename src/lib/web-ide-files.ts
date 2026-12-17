/**
 * 网页版 IDE 左侧文件树的新建 / 重命名 / 删除：纯数据与纯函数，方便单测。
 * 新建菜单的条目顺序对齐 JetBrains「新建」子菜单（临时文件、目录、Vue 组件 …）。
 */

export type NewEntryKind = 'file' | 'dir';

export type NewEntryTemplate = {
  /** 稳定的 key，也用于 React key */
  key: string;
  /** 多语言标签 */
  labelKey: string;
  kind: NewEntryKind;
  /** 对话框里预填的默认名称（可带子目录，如 `.devcontainer/devcontainer.json`） */
  defaultName: string;
  /** 新建文件时写入的初始内容 */
  content: string;
};

const VUE_COMPONENT = `<template>
  <div class="component">
  </div>
</template>

<script setup>
</script>

<style scoped>
.component {
}
</style>
`;

const HTML_PAGE = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Document</title>
  </head>
  <body>
  </body>
</html>
`;

const TSCONFIG = `{
  "compilerOptions": {
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "jsx": "preserve",
    "skipLibCheck": true,
    "esModuleInterop": true,
    "allowSyntheticDefaultImports": true,
    "noEmit": true
  },
  "include": ["src/**/*.ts", "src/**/*.tsx", "src/**/*.vue"]
}
`;

const PACKAGE_JSON = `{
  "name": "my-app",
  "version": "1.0.0",
  "private": true
}
`;

const DOCKERFILE = `FROM node:22-alpine
WORKDIR /app
COPY . .
RUN npm install
CMD ["npm", "run", "dev"]
`;

const DEVCONTAINER = `{
  "name": "Dev Container",
  "image": "mcr.microsoft.com/devcontainers/javascript-node:22"
}
`;

const HTTP_REQUEST = `### 请求示例
GET https://example.com/api
Accept: application/json
`;

const OPENAPI = `openapi: 3.0.3
info:
  title: API
  version: 1.0.0
servers:
  - url: https://api.example.com
paths: {}
`;

const EDITORCONFIG = `root = true

[*]
charset = utf-8
indent_style = space
indent_size = 2
end_of_line = lf
insert_final_newline = true
trim_trailing_whitespace = true
`;

const DATA_SOURCE = `{
  "name": "data-source",
  "url": "",
  "driver": "",
  "user": ""
}
`;

/** 「新建…」子菜单的完整条目（顺序与 JetBrains 新建菜单一致） */
export const NEW_ENTRY_TEMPLATES: NewEntryTemplate[] = [
  {
    key: 'scratch',
    labelKey: 'WebIde-New-Scratch',
    kind: 'file',
    defaultName: 'scratch.txt',
    content: '',
  },
  {
    key: 'folder',
    labelKey: 'WebIde-New-Folder',
    kind: 'dir',
    defaultName: 'new-folder',
    content: '',
  },
  {
    key: 'vue',
    labelKey: 'WebIde-New-Vue',
    kind: 'file',
    defaultName: 'NewComponent.vue',
    content: VUE_COMPONENT,
  },
  {
    key: 'javascript',
    labelKey: 'WebIde-New-JavaScript',
    kind: 'file',
    defaultName: 'new-file.js',
    content: '',
  },
  {
    key: 'typescript',
    labelKey: 'WebIde-New-TypeScript',
    kind: 'file',
    defaultName: 'new-file.ts',
    content: '',
  },
  {
    key: 'tsconfig',
    labelKey: 'WebIde-New-Tsconfig',
    kind: 'file',
    defaultName: 'tsconfig.json',
    content: TSCONFIG,
  },
  {
    key: 'html',
    labelKey: 'WebIde-New-Html',
    kind: 'file',
    defaultName: 'index.html',
    content: HTML_PAGE,
  },
  {
    key: 'stylesheet',
    labelKey: 'WebIde-New-Stylesheet',
    kind: 'file',
    defaultName: 'style.css',
    content: '',
  },
  {
    key: 'package-json',
    labelKey: 'WebIde-New-PackageJson',
    kind: 'file',
    defaultName: 'package.json',
    content: PACKAGE_JSON,
  },
  {
    key: 'dockerfile',
    labelKey: 'WebIde-New-Dockerfile',
    kind: 'file',
    defaultName: 'Dockerfile',
    content: DOCKERFILE,
  },
  {
    key: 'devcontainer',
    labelKey: 'WebIde-New-DevContainer',
    kind: 'file',
    defaultName: '.devcontainer/devcontainer.json',
    content: DEVCONTAINER,
  },
  {
    key: 'http',
    labelKey: 'WebIde-New-Http',
    kind: 'file',
    defaultName: 'request.http',
    content: HTTP_REQUEST,
  },
  {
    key: 'openapi',
    labelKey: 'WebIde-New-OpenApi',
    kind: 'file',
    defaultName: 'openapi.yaml',
    content: OPENAPI,
  },
  {
    key: 'editorconfig',
    labelKey: 'WebIde-New-EditorConfig',
    kind: 'file',
    defaultName: '.editorconfig',
    content: EDITORCONFIG,
  },
  {
    key: 'datasource',
    labelKey: 'WebIde-New-DataSource',
    kind: 'file',
    defaultName: 'data-source.json',
    content: DATA_SOURCE,
  },
];

/** 目录悬停「新建文件」按钮用的空白模板（不进「新建…」子菜单，那里已有临时文件） */
export const BLANK_FILE_TEMPLATE: NewEntryTemplate = {
  key: 'blank',
  labelKey: 'WebIde-New-File',
  kind: 'file',
  defaultName: 'new-file.txt',
  content: '',
};

export type EntryNameError = 'empty' | 'illegal' | 'traversal';

const ILLEGAL_NAME = /[<>:"|?*]/;

function hasControlChar(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    if (value.charCodeAt(index) < 0x20) return true;
  }
  return false;
}

/**
 * 校验新建 / 重命名输入的名称：允许带 `/` 建子目录，不允许空、非法字符、
 * `.` / `..` 段、绝对路径或盘符、多余斜杠。
 * 返回 null 表示合法，否则返回错误码（由界面翻译成文案）。
 */
export function validateEntryName(raw: string): EntryNameError | null {
  const value = raw.trim();
  if (!value) return 'empty';
  if (ILLEGAL_NAME.test(value) || hasControlChar(value)) return 'illegal';
  const normalized = value.replace(/\\/g, '/');
  if (normalized.startsWith('/')) return 'traversal';
  const parts = normalized.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..')) {
    return 'traversal';
  }
  return null;
}

/** 父目录：'/a/b.txt' -> '/a'；'C:\\a\\b.txt' -> 'C:\\a'；顶层 '/a' -> '/' */
export function parentDir(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, '');
  const index = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  if (index < 0) return '';
  if (index === 0) return trimmed.charAt(0);
  if (index === 2 && trimmed.charAt(1) === ':') return trimmed.slice(0, 3);
  return trimmed.slice(0, index);
}

/** path 是否等于 base 或在 base 里面（按路径分隔符判断，避免 app 命中 app2） */
export function isSameOrInside(path: string, base: string): boolean {
  if (path === base) return true;
  if (!path.startsWith(base)) return false;
  const next = path.charAt(base.length);
  return next === '/' || next === '\\';
}

/** 重命名 / 移动目录后，把目录内旧路径换成新路径；不在其内的路径原样返回 */
export function remapPathAfterRename(
  path: string,
  from: string,
  to: string,
): string {
  if (path === from) return to;
  if (!path.startsWith(from)) return path;
  const next = path.charAt(from.length);
  if (next !== '/' && next !== '\\') return path;
  return to + path.slice(from.length);
}

function entryName(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, '');
  const index = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  return index >= 0 ? trimmed.slice(index + 1) : trimmed;
}

export type SortMode = 'name' | 'time';

/** 文件树排序：目录永远在前；'name' 按名字（不区分大小写），'time' 按修改时间新的在前 */
export function sortIdeEntries<
  T extends { name: string; isDir: boolean; mtime: number },
>(entries: T[], mode: SortMode = 'name'): T[] {
  return [...entries].sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    if (mode === 'time' && a.mtime !== b.mtime) return b.mtime - a.mtime;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });
}

/** 「创建副本」的默认名：App.vue -> App copy.vue，.gitignore -> .gitignore copy，src -> src copy */
export function duplicateName(name: string): string {
  const dot = name.lastIndexOf('.');
  const hasExtension = dot > 0 && dot < name.length - 1;
  if (!hasExtension) return `${name} copy`;
  return `${name.slice(0, dot)} copy${name.slice(dot)}`;
}

/**
 * root 之下、要把 path 显示出来需要展开的目录（自上而下，不含 root 本身）。
 * 传文件路径得到它到 root 之间的所有父目录；传目录路径不含它自己。
 */
export function ancestorsUnderRoot(root: string, path: string): string[] {
  const dirs: string[] = [];
  let cursor = parentDir(path);
  for (let guard = 0; guard < 512; guard += 1) {
    if (!cursor || cursor === root) break;
    if (!isSameOrInside(cursor, root)) break;
    const parent = parentDir(cursor);
    if (!parent || parent === cursor) break;
    dirs.unshift(cursor);
    cursor = parent;
  }
  return dirs;
}

/** 重命名 / 移动后把树里所有键和条目的路径换成新路径（用 name/path 变化表示移动） */
export function remapTreeAfterRename<
  T extends { path: string; name: string; isDir: boolean; mtime: number },
>(
  tree: Record<string, T[]>,
  from: string,
  to: string,
  mode: SortMode = 'name',
): Record<string, T[]> {
  const next: Record<string, T[]> = {};
  for (const [dir, entries] of Object.entries(tree)) {
    const newDir = remapPathAfterRename(dir, from, to);
    const mapped = entries.map((entry) => {
      const newPath = remapPathAfterRename(entry.path, from, to);
      if (newPath === entry.path) return entry;
      return { ...entry, path: newPath, name: entryName(newPath) };
    });
    next[newDir] = sortIdeEntries(mapped, mode);
  }
  return next;
}

/** 删除条目 / 目录后把树里落在它内部的键（含自身）都去掉 */
export function removeTreeUnder<T>(
  tree: Record<string, T[]>,
  base: string,
): Record<string, T[]> {
  const next: Record<string, T[]> = {};
  for (const [dir, entries] of Object.entries(tree)) {
    if (!isSameOrInside(dir, base)) next[dir] = entries;
  }
  return next;
}

/** 按树上实际显示的顺序拍平可见条目（供 Shift 连选与上下定位用） */
export function flattenVisibleEntries<
  T extends { path: string; isDir: boolean },
>(
  rootEntries: T[] | undefined,
  tree: Record<string, T[]>,
  expanded: Set<string>,
): T[] {
  const out: T[] = [];
  const walk = (entries: T[] | undefined) => {
    if (!entries) return;
    for (const entry of entries) {
      out.push(entry);
      if (entry.isDir && expanded.has(entry.path)) {
        walk(tree[entry.path]);
      }
    }
  };
  walk(rootEntries);
  return out;
}

/** 在已加载的树里按绝对路径找条目 */
export function findEntryByPath<T extends { path: string }>(
  tree: Record<string, T[]>,
  path: string,
): T | null {
  for (const entries of Object.values(tree)) {
    const found = entries.find((entry) => entry.path === path);
    if (found) return found;
  }
  return null;
}

/** 文件大小展示：B / KB / MB / GB / TB，小于 10 时保留一位小数其余取整 */
export function formatFileSize(size: number): string {
  if (!Number.isFinite(size) || size <= 0) return '0 B';
  if (size < 1024) return `${Math.round(size)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = size / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const rounded = value < 10 ? Math.round(value * 10) / 10 : Math.round(value);
  return `${rounded} ${units[unit]}`;
}

/** 树行拖拽用：判断能否把 source 拖进 targetDir（不能拖进自己 / 自己内部，也不能原地放） */
export function canMoveEntryToDir(
  path: string,
  isDir: boolean,
  targetDir: string,
): boolean {
  if (isDir && isSameOrInside(targetDir, path)) return false;
  return parentDir(path) !== targetDir;
}
