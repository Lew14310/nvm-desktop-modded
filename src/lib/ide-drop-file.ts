/**
 * 外部文件拖入 IDE 的纯函数工具：语言自动识别、虚拟临时路径与大小限制。
 * 拖入的文件不写入项目，只在内存里临时呈现内容。
 */
import { baseName, languageForPath } from './web-ide';

/** 与后端 web_ide_read 的文本上限保持一致（2 MB） */
export const DROPPED_TEXT_LIMIT = 2 * 1024 * 1024;
/** 与后端 web_ide_read_asset 的图片上限保持一致（16 MB） */
export const DROPPED_IMAGE_LIMIT = 16 * 1024 * 1024;
/** 一次最多处理的拖入文件数量，避免大量文件同时建 model 卡住编辑器 */
export const MAX_DROPPED_FILES = 8;

const MIME_LANGUAGE: Record<string, string> = {
  'application/json': 'json',
  'application/ld+json': 'json',
  'application/x-ndjson': 'json',
  'text/html': 'html',
  'application/xhtml+xml': 'html',
  'text/css': 'css',
  'text/javascript': 'javascript',
  'application/javascript': 'javascript',
  'application/x-typescript': 'typescript',
  'text/typescript': 'typescript',
  'text/xml': 'xml',
  'application/xml': 'xml',
  'image/svg+xml': 'xml',
  'text/markdown': 'markdown',
  'text/x-markdown': 'markdown',
  'text/x-python': 'python',
  'application/x-python-code': 'python',
  'text/x-java-source': 'java',
  'text/x-c': 'cpp',
  'text/x-c++src': 'cpp',
  'text/x-rust': 'rust',
  'text/x-go': 'go',
  'text/x-shellscript': 'shell',
  'application/x-sh': 'shell',
  'application/x-yaml': 'yaml',
  'text/yaml': 'yaml',
  'text/x-sql': 'sql',
};

/** 浏览器拖入没有扩展名时，按 MIME 猜语言 */
export function languageFromMime(mime: string | undefined): string | null {
  if (!mime) return null;
  const normalized = mime.split(';')[0]?.trim().toLowerCase() ?? '';
  if (!normalized) return null;
  return MIME_LANGUAGE[normalized] ?? null;
}

/** 文本样例里出现 NUL 就当二进制，避免把乱码塞进编辑器 */
export function looksBinaryText(text: string): boolean {
  return text.slice(0, 8192).includes('\u0000');
}

/**
 * 按文件名扩展名 + 内容特征自动识别 Monaco 语言：
 * 扩展名 / 特殊文件名优先；无法判断时看 shebang、JSON / HTML / XML / Vue 结构，最后看 MIME。
 */
export function detectDroppedLanguage(
  name: string,
  content: string,
  mime?: string,
): string {
  const byPath = languageForPath(name);
  if (byPath !== 'plaintext') return byPath;

  const trimmed = content.replace(/^\uFEFF/, '').trimStart();
  const head = trimmed.slice(0, 4096);

  if (head.startsWith('#!')) {
    const firstLine = head.split(/\r?\n/, 1)[0] ?? '';
    if (/\b(?:node|deno|bun)\b/i.test(firstLine)) return 'javascript';
    if (/\bpython[0-9.]*\b/i.test(firstLine)) return 'python';
    if (/\b(?:ba|z|k)?sh\b/i.test(firstLine)) return 'shell';
    if (/\bruby\b/i.test(firstLine)) return 'ruby';
    if (/\bphp\b/i.test(firstLine)) return 'php';
  }

  if (head.startsWith('{') || head.startsWith('[')) {
    try {
      JSON.parse(content);
      return 'json';
    } catch {
      // 不是完整 JSON，继续往下猜
    }
  }
  if (/^<!doctype\s+html[\s>]/i.test(head) || /^<html[\s>]/i.test(head)) {
    return 'html';
  }
  if (/^<\?xml[\s?]/i.test(head)) return 'xml';
  if (/^<svg[\s>]/i.test(head)) return 'xml';
  if (
    /^<template[\s>]/i.test(head) &&
    /<script[\s>]|<style[\s>]/i.test(content.slice(0, 65536))
  ) {
    return 'vue';
  }

  return languageFromMime(mime) ?? 'plaintext';
}

/** 浏览器 File 拖入时没有真实磁盘路径：生成一个项目外的虚拟路径作为 model / 标签键 */
export function buildDroppedTempPath(name: string, token = '0'): string {
  const raw = baseName(name || '').trim() || 'dropped.txt';
  const sanitized = Array.from(raw, (ch) => {
    const code = ch.charCodeAt(0);
    return code < 32 || '\\/:*?"<>|'.includes(ch) ? '_' : ch;
  })
    .join('')
    .slice(0, 120);
  const safeName = sanitized || 'dropped.txt';
  const safeToken = token.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || '0';
  return `/nvmd-temp-drop/${safeToken}/${safeName}`;
}

/** 判断 DataTransfer 里是否带着外部文件（而不是 IDE 内部的标签 / 文件树拖动） */
export function dataTransferHasFiles(
  transfer: { types?: ArrayLike<string> | null } | null | undefined,
): boolean {
  if (!transfer?.types) return false;
  const types = Array.from(transfer.types);
  return types.includes('Files');
}
