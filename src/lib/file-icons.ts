/**
 * 网页 IDE 的文件 / 文件夹图标：来自 Modern Icon Theme（JetBrains 插件 28847），
 * 按 icon-theme.json 的规则（具体文件名 → 完整名 → 最长扩展名 → 默认图标）匹配。
 */
import { fileIconMap } from './file-icons-map';

// Vite 把每张 SVG 变成静态资源地址；eager 让查找是同步的
const iconModules = import.meta.glob('../assets/file-icons/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const iconUrls = new Map<string, string>();
for (const [modulePath, url] of Object.entries(iconModules)) {
  const name = modulePath.slice(modulePath.lastIndexOf('/') + 1);
  iconUrls.set(name.replace(/\.svg$/, ''), url);
}

function lookup(name: string | undefined): string | undefined {
  if (!name) return undefined;
  return iconUrls.get(name);
}

/** 按文件名（如 `App.tsx` / `types.d.ts` / `package.json`）取图标地址 */
export function fileIconUrl(fileName: string): string {
  const lower = fileName.toLowerCase();
  const extensions = fileIconMap.fileExtensions;
  let icon: string | undefined =
    fileIconMap.fileNames[lower] ?? extensions[lower];
  // 从长到短试后缀：types.d.ts 先命中 d.ts，再退回 ts
  for (
    let index = lower.indexOf('.');
    index >= 0 && !icon;
    index = lower.indexOf('.', index + 1)
  ) {
    icon = extensions[lower.slice(index + 1)];
  }
  return lookup(icon) ?? lookup(fileIconMap.file) ?? lookup('code') ?? '';
}

/** 按文件夹名取图标地址；展开态通用文件夹用 open 变体 */
export function folderIconUrl(folderName: string, open = false): string {
  const icon = fileIconMap.folderNames[folderName.toLowerCase()];
  if (open && (!icon || icon === fileIconMap.folder)) {
    return (
      lookup('folder-open') ??
      lookup(fileIconMap.folder) ??
      lookup('folder') ??
      ''
    );
  }
  return lookup(icon) ?? lookup(fileIconMap.folder) ?? lookup('folder') ?? '';
}
