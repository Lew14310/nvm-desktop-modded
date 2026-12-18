/**
 * Markdown 预览里的相对资源解析：README 中的 `./docs/xxx.png` 相对当前 md 文件所在目录，
 * 浏览器视图无法直接读取本地文件，需要先解析成磁盘绝对路径再转 data URL。
 */

/** 远程地址 / data URL / 页内锚点等不需要本地读取的 src */
export function isExternalMarkdownSrc(src: string): boolean {
  const value = src.trim();
  if (!value) return true;
  if (value.startsWith('#')) return true;
  // Windows 盘符路径 C:\ / C:/ 不是协议地址
  if (/^[a-zA-Z]:[\\/]/.test(value)) return false;
  return /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|\/\/)/.test(value);
}

/** 规范化本地路径：处理 `.` / `..`，统一用 / 分隔（Windows 盘符保留） */
export function normalizeLocalPath(path: string): string {
  const drive = /^([a-zA-Z]:)[\\/](.*)$/.exec(path);
  const prefix = drive ? `${drive[1]}/` : /^[\\/]/.test(path) ? '/' : '';
  const rest = drive ? drive[2]! : path.replace(/^[\\/]+/, '');
  const parts: string[] = [];
  for (const raw of rest.split(/[\\/]+/)) {
    if (!raw || raw === '.') continue;
    if (raw === '..') {
      const last = parts[parts.length - 1];
      if (last !== undefined && last !== '..') parts.pop();
      else if (!prefix) parts.push('..');
      continue;
    }
    parts.push(raw);
  }
  return prefix + parts.join('/');
}

function dirname(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, '');
  const index = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  if (index < 0) return '';
  if (index === 0) return '/';
  return trimmed.slice(0, index);
}

/**
 * 把 Markdown 中的图片 src 解析为磁盘绝对路径；远程地址 / data URL 返回 null。
 * - `./docs/a.jpg`、`../img/a.png` → 相对当前 md 文件所在目录
 * - `/docs/a.jpg` → 相对工作区根目录（root 为空时返回 null）
 * - `C:\...` → 原样规范化
 */
export function resolveMarkdownAssetPath(
  markdownPath: string,
  src: string,
  root = '',
): string | null {
  const value = src.trim();
  if (!value || isExternalMarkdownSrc(value)) return null;
  let clean = value.replace(/[?#].*$/, '');
  if (!clean) return null;
  try {
    clean = decodeURIComponent(clean);
  } catch {
    // 非法转义保留原样
  }
  if (/^[a-zA-Z]:[\\/]/.test(clean)) return normalizeLocalPath(clean);
  if (/^[\\/]/.test(clean)) {
    if (!root) return null;
    const joined = `${root.replace(/[\\/]+$/, '')}/${clean.replace(/^[\\/]+/, '')}`;
    return normalizeLocalPath(joined);
  }
  const base = dirname(markdownPath);
  if (!base) return null;
  return normalizeLocalPath(`${base}/${clean}`);
}
