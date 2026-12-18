/**
 * Vue SFC 结构检查：补齐 `.vue` 文件的语法级诊断。
 * 只做字符串扫描，不依赖 Monaco，输出偏移量由调用方映射成 markers。
 *
 * 覆盖：
 * - 顶层只允许 <template> / <script> / <style> 块（允许空白与注释），其它文本或标签报错
 * - <template> / <script> / <style> 缺少结束标签
 * - 多余的结束标签（如没有 <script> 却写了 </script>）
 * - 模板内 HTML / 组件标签未闭合、错配（忽略自闭合、void 元素、注释、mustache 表达式）
 */
export type VueDiagnostic = {
  offset: number;
  length: number;
  severity: 'error' | 'warning';
  message: string;
  code: string;
};

export const VOID_ELEMENTS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const BLOCK_TAGS = new Set(['template', 'script', 'style']);

export type ParsedTag = {
  kind: 'open' | 'close' | 'self';
  name: string;
  end: number;
};

/** 从 `<` 位置读取一个标签，跳过属性引号里的 `>`；读不到返回 null */
export function readTag(source: string, start: number): ParsedTag | null {
  if (source[start] !== '<') return null;
  let i = start + 1;
  let closing = false;
  if (source[i] === '/') {
    closing = true;
    i += 1;
  }
  const nameStart = i;
  if (!/[A-Za-z]/.test(source[i] ?? '')) return null;
  i += 1;
  while (i < source.length && /[\w:.-]/.test(source[i]!)) i += 1;
  const name = source.slice(nameStart, i).toLowerCase();
  if (!name) return null;
  if (closing) {
    while (i < source.length && /\s/.test(source[i]!)) i += 1;
    if (source[i] !== '>') return null;
    return { kind: 'close', name, end: i + 1 };
  }
  let quote = '';
  let lastNonSpace = '';
  while (i < source.length) {
    const ch = source[i]!;
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      lastNonSpace = ch;
    } else if (ch === '>') {
      return {
        kind: lastNonSpace === '/' ? 'self' : 'open',
        name,
        end: i + 1,
      };
    }
    if (!/\s/.test(ch)) lastNonSpace = ch;
    i += 1;
  }
  return null;
}

function skipComment(source: string, start: number): number | null {
  const end = source.indexOf('-->', start + 4);
  return end < 0 ? null : end + 3;
}

/** 查找与 `<template>` 匹配的结束标签，计入模板内部嵌套的 `<template>` */
function findTemplateClose(
  source: string,
  from: number,
): { start: number; end: number } | null {
  let depth = 1;
  let i = from;
  while (i < source.length) {
    const next = source.indexOf('<', i);
    if (next < 0) return null;
    if (source.startsWith('<!--', next)) {
      const after = skipComment(source, next);
      if (after === null) return null;
      i = after;
      continue;
    }
    const tag = readTag(source, next);
    if (tag) {
      if (tag.name === 'template') {
        if (tag.kind === 'open') {
          depth += 1;
        } else if (tag.kind === 'close') {
          depth -= 1;
          if (depth === 0) return { start: next, end: tag.end };
        }
      }
      i = tag.end;
      continue;
    }
    i = next + 1;
  }
  return null;
}

/** 查找 `<script>` / `<style>` 对应的结束标签 */
function findBlockClose(
  source: string,
  from: number,
  name: string,
): { start: number; end: number } | null {
  let i = from;
  while (i < source.length) {
    const next = source.indexOf('<', i);
    if (next < 0) return null;
    if (source.startsWith('<!--', next)) {
      const after = skipComment(source, next);
      if (after === null) return null;
      i = after;
      continue;
    }
    const tag = readTag(source, next);
    if (tag && tag.kind === 'close' && tag.name === name) {
      return { start: next, end: tag.end };
    }
    i = next + 1;
  }
  return null;
}

function trimSnippet(text: string): string {
  const single = text.trim().replace(/\s+/g, ' ');
  return single.length > 24 ? `${single.slice(0, 23)}…` : single;
}

/** 检查模板区块内部标签是否闭合 / 配平 */
function checkTemplateTags(
  source: string,
  start: number,
  end: number,
  issues: VueDiagnostic[],
) {
  const stack: { name: string; start: number; length: number }[] = [];
  let i = start;
  while (i < end) {
    const ch = source[i];
    if (ch === '{' && source[i + 1] === '{') {
      const close = source.indexOf('}}', i + 2);
      if (close >= 0 && close < end) {
        i = close + 2;
        continue;
      }
    }
    if (source.startsWith('<!--', i)) {
      const close = source.indexOf('-->', i + 4);
      if (close < 0 || close >= end) {
        issues.push({
          offset: i,
          length: Math.min(4, end - i),
          severity: 'error',
          message: 'HTML 注释未闭合：缺少 -->',
          code: 'vue-template',
        });
        break;
      }
      i = close + 3;
      continue;
    }
    if (ch === '<') {
      const tag = readTag(source, i);
      if (tag && tag.end <= end) {
        if (tag.kind === 'close') {
          let match = stack.length - 1;
          while (match >= 0 && stack[match]!.name !== tag.name) match -= 1;
          if (match < 0) {
            issues.push({
              offset: i,
              length: tag.end - i,
              severity: 'error',
              message: `结束标签 </${tag.name}> 没有匹配的开始标签`,
              code: 'vue-template',
            });
          } else {
            for (let j = stack.length - 1; j > match; j -= 1) {
              const open = stack[j]!;
              issues.push({
                offset: open.start,
                length: open.length,
                severity: 'error',
                message: `未闭合的标签 <${open.name}>：缺少 </${open.name}>`,
                code: 'vue-template',
              });
            }
            stack.length = match;
          }
        } else if (tag.kind === 'open' && !VOID_ELEMENTS.has(tag.name)) {
          stack.push({ name: tag.name, start: i, length: tag.end - i });
        }
        i = tag.end;
        continue;
      }
    }
    i += 1;
  }
  for (const open of stack) {
    issues.push({
      offset: open.start,
      length: open.length,
      severity: 'error',
      message: `未闭合的标签 <${open.name}>：缺少 </${open.name}>`,
      code: 'vue-template',
    });
  }
}

/** 未闭合的 <template> 之后，继续标出缺少开始标签的 </script> / </style> */
function scanUnclosedTail(
  source: string,
  from: number,
  issues: VueDiagnostic[],
) {
  const openCounts = new Map<string, number>();
  let i = from;
  while (i < source.length) {
    const next = source.indexOf('<', i);
    if (next < 0) break;
    if (source.startsWith('<!--', next)) {
      const after = skipComment(source, next);
      if (after === null) break;
      i = after;
      continue;
    }
    const tag = readTag(source, next);
    if (!tag) {
      i = next + 1;
      continue;
    }
    if (tag.kind === 'close') {
      if (tag.name === 'script' || tag.name === 'style') {
        const count = openCounts.get(tag.name) ?? 0;
        if (count > 0) {
          openCounts.set(tag.name, count - 1);
        } else {
          issues.push({
            offset: next,
            length: tag.end - next,
            severity: 'error',
            message: `无效的结束标签 </${tag.name}>：没有匹配的 <${tag.name}>`,
            code: 'vue-sfc',
          });
        }
      }
    } else if (tag.name === 'script' || tag.name === 'style') {
      openCounts.set(tag.name, (openCounts.get(tag.name) ?? 0) + 1);
    }
    i = tag.end;
  }
}

export function analyzeVueSfc(source: string): VueDiagnostic[] {
  const issues: VueDiagnostic[] = [];
  let i = 0;
  const n = source.length;
  while (i < n) {
    const ch = source[i]!;
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (source.startsWith('<!--', i)) {
      const after = skipComment(source, i);
      if (after === null) {
        issues.push({
          offset: i,
          length: Math.min(4, n - i),
          severity: 'error',
          message: 'HTML 注释未闭合：缺少 -->',
          code: 'vue-sfc',
        });
        break;
      }
      i = after;
      continue;
    }
    if (ch !== '<') {
      const newline = source.indexOf('\n', i);
      const end = newline < 0 ? n : newline;
      const snippet = trimSnippet(source.slice(i, end));
      issues.push({
        offset: i,
        length: Math.max(1, end - i),
        severity: 'error',
        message: `顶层内容不在 <template>、<script> 或 <style> 块内${snippet ? `：${snippet}` : ''}`,
        code: 'vue-sfc',
      });
      i = end;
      continue;
    }
    const tag = readTag(source, i);
    if (!tag) {
      const newline = source.indexOf('\n', i);
      const end = newline < 0 ? n : newline;
      const snippet = trimSnippet(source.slice(i, end));
      issues.push({
        offset: i,
        length: Math.max(1, end - i),
        severity: 'error',
        message: `无法解析的内容${snippet ? `：${snippet}` : ''}`,
        code: 'vue-sfc',
      });
      i = end;
      continue;
    }
    if (tag.kind === 'close') {
      issues.push({
        offset: i,
        length: tag.end - i,
        severity: 'error',
        message: `无效的结束标签 </${tag.name}>：没有匹配的开始标签`,
        code: 'vue-sfc',
      });
      i = tag.end;
      continue;
    }
    if (!BLOCK_TAGS.has(tag.name)) {
      issues.push({
        offset: i,
        length: tag.end - i,
        severity: 'error',
        message: `顶层只能包含 <template>、<script>、<style> 块，不能直接写 <${tag.name}>`,
        code: 'vue-sfc',
      });
      i = tag.end;
      continue;
    }
    if (tag.name === 'template') {
      if (tag.kind === 'self') {
        issues.push({
          offset: i,
          length: tag.end - i,
          severity: 'error',
          message: '<template> 不能自闭合：需要成对的 </template>',
          code: 'vue-sfc',
        });
        i = tag.end;
        continue;
      }
      const close = findTemplateClose(source, tag.end);
      if (!close) {
        issues.push({
          offset: i,
          length: tag.end - i,
          severity: 'error',
          message: '未闭合的 <template>：缺少 </template>',
          code: 'vue-sfc',
        });
        scanUnclosedTail(source, tag.end, issues);
        break;
      }
      checkTemplateTags(source, tag.end, close.start, issues);
      i = close.end;
      continue;
    }
    if (tag.kind === 'self') {
      issues.push({
        offset: i,
        length: tag.end - i,
        severity: 'error',
        message: `<${tag.name}> 不能自闭合`,
        code: 'vue-sfc',
      });
      i = tag.end;
      continue;
    }
    const close = findBlockClose(source, tag.end, tag.name);
    if (!close) {
      issues.push({
        offset: i,
        length: tag.end - i,
        severity: 'error',
        message: `未闭合的 <${tag.name}>：缺少 </${tag.name}>`,
        code: 'vue-sfc',
      });
      break;
    }
    i = close.end;
  }
  return issues;
}
