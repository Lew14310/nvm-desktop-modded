/**
 * 终端输出里的本地服务地址探测：
 * 项目脚本输出 Vite / Next / webpack 等启动日志时提取 http://localhost:端口，
 * 开发工具状态栏据此提供「在浏览器打开」入口。
 *
 * 只保留本地回环地址（localhost / 127.0.0.1 / 0.0.0.0 / [::1]），
 * 并按项目路径维护最近检测到的地址，避免多个开发窗口互相串。
 */

export type IdePreviewUrl = {
  /** 可点击打开的完整地址 */
  url: string;
  /** 状态栏展示用：host:port */
  host: string;
};

const EMPTY: readonly IdePreviewUrl[] = [];
const MAX_URLS = 4;
const TAIL_LIMIT = 600;

const urlsByProject = new Map<string, readonly IdePreviewUrl[]>();
const tailByProject = new Map<string, string>();
const listeners = new Set<() => void>();

// oxlint-disable-next-line eslint/no-control-regex
const ANSI_OSC = /\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g;
// oxlint-disable-next-line eslint/no-control-regex
const ANSI_CSI = /\u001b\[[0-?]*[ -/]*[@-~]/g;
// oxlint-disable-next-line eslint/no-control-regex
const ANSI_SHORT = /\u001b[@-_]/g;

/** 去掉终端颜色 / 光标控制序列，保留纯文本 */
export function stripTerminalAnsi(text: string): string {
  return text
    .replace(ANSI_OSC, '')
    .replace(ANSI_CSI, '')
    .replace(ANSI_SHORT, '');
}

/** 从一段（可含 ANSI 的）终端输出里提取本地服务地址，按出现顺序去重 */
export function findLocalPreviewUrls(text: string): IdePreviewUrl[] {
  const clean = stripTerminalAnsi(text);
  const pattern =
    /(?<![A-Za-z0-9_.-])(https?:\/\/)?(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]):(\d{2,5})(\/[^\s"'`<>]*)?/gi;
  const found: IdePreviewUrl[] = [];
  const seen = new Set<string>();
  for (const match of clean.matchAll(pattern)) {
    const scheme = (match[1] ?? 'http://').toLowerCase();
    let host = match[2]!;
    const port = Number.parseInt(match[3]!, 10);
    if (!Number.isFinite(port) || port < 1024 || port > 65535) continue;
    if (host === '0.0.0.0') host = 'localhost';
    const rawPath = (match[4] ?? '').replace(/[.,;:!?)\]}'"]+$/, '');
    const path = rawPath === '/' ? '' : rawPath;
    const url = `${scheme}${host}:${port}${path}`;
    if (seen.has(url)) continue;
    seen.add(url);
    const displayHost =
      host === '[::1]' ? `localhost:${port}` : `${host}:${port}`;
    found.push({ url, host: displayHost });
  }
  return found;
}

function sameList(
  a: readonly IdePreviewUrl[],
  b: readonly IdePreviewUrl[],
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index]!.url !== b[index]!.url || a[index]!.host !== b[index]!.host) {
      return false;
    }
  }
  return true;
}

/** 终端新输出到达时调用：保留尾部文本处理跨 chunk 的 URL，合并到项目地址列表 */
export function recordTerminalPreviewOutput(
  projectPath: string,
  chunk: string,
): void {
  if (!projectPath || !chunk) return;
  const combined =
    (tailByProject.get(projectPath) ?? '') + stripTerminalAnsi(chunk);
  const tail =
    combined.length > TAIL_LIMIT ? combined.slice(-TAIL_LIMIT) : combined;
  tailByProject.set(projectPath, tail);
  const found = findLocalPreviewUrls(tail);
  if (!found.length) return;
  const previous = urlsByProject.get(projectPath) ?? EMPTY;
  const merged = [...previous];
  for (const item of found) {
    const index = merged.findIndex((entry) => entry.url === item.url);
    if (index >= 0) merged.splice(index, 1);
    merged.push(item);
  }
  const next = merged.slice(-MAX_URLS);
  if (sameList(previous, next)) return;
  urlsByProject.set(projectPath, next);
  for (const listener of listeners) listener();
}

export function getIdePreviewUrls(
  projectPath: string,
): readonly IdePreviewUrl[] {
  return urlsByProject.get(projectPath) ?? EMPTY;
}

export function subscribeIdePreviewUrls(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function clearIdePreviewUrls(projectPath: string): void {
  const hadUrls = urlsByProject.delete(projectPath);
  tailByProject.delete(projectPath);
  if (hadUrls) {
    for (const listener of listeners) listener();
  }
}
