/**
 * 项目代码自动审查：纯字符串规则引擎，不依赖 Monaco / DOM，便于单测与后台项目扫描。
 * 覆盖 js / jsx / ts / tsx / vue / html，输出带行列的标准诊断（error / warning）。
 * 已打开文件的诊断由 ide-eslint 适配器写入 Monaco markers；
 * 未打开文件由工作区扫描后进入「问题」面板。
 */
import { analyzeVueSfc, readTag, VOID_ELEMENTS } from './ide-vue-diagnostics';
import { vueBlockRanges } from './vue-sfc-context';

export type IdeReviewSeverity = 'error' | 'warning';

export type IdeReviewDiagnostic = {
  path: string;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  severity: IdeReviewSeverity;
  ruleId: string;
  message: string;
  source: string;
};

export type IdeReviewLanguage = 'js' | 'jsx' | 'ts' | 'tsx' | 'vue' | 'html';

export const IDE_REVIEW_SOURCE = 'review';

const EXTENSION_LANGUAGE: Record<string, IdeReviewLanguage> = {
  '.js': 'js',
  '.mjs': 'js',
  '.cjs': 'js',
  '.jsx': 'jsx',
  '.ts': 'ts',
  '.mts': 'ts',
  '.cts': 'ts',
  '.tsx': 'tsx',
  '.vue': 'vue',
  '.html': 'html',
  '.htm': 'html',
};

/** 按文件扩展名判断是否纳入自动审查及对应语言 */
export function reviewLanguageForPath(path: string): IdeReviewLanguage | null {
  const base = path.split(/[\\/]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return null;
  return EXTENSION_LANGUAGE[base.slice(dot).toLowerCase()] ?? null;
}

export function isReviewablePath(path: string): boolean {
  return reviewLanguageForPath(path) !== null;
}

/** 把注释与字符串内容抹成空格（保留长度与换行），避免规则误报字符串里的内容 */
export function maskCode(source: string): string {
  let out = '';
  let i = 0;
  const n = source.length;
  while (i < n) {
    const ch = source[i]!;
    const next = source[i + 1];
    if (ch === '/' && next === '/') {
      while (i < n && source[i] !== '\n') {
        out += ' ';
        i += 1;
      }
      continue;
    }
    if (ch === '/' && next === '*') {
      out += '  ';
      i += 2;
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) {
        out += source[i] === '\n' ? '\n' : ' ';
        i += 1;
      }
      if (i < n) {
        out += '  ';
        i += 2;
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      out += ' ';
      i += 1;
      while (i < n && source[i] !== quote) {
        if (source[i] === '\\' && i + 1 < n) {
          out += '  ';
          i += 2;
          continue;
        }
        if (source[i] === '\n' && quote !== '`') break;
        out += source[i] === '\n' ? '\n' : ' ';
        i += 1;
      }
      if (i < n && source[i] === quote) {
        out += ' ';
        i += 1;
      }
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function countIdentifier(masked: string, name: string): number {
  const pattern = new RegExp(`(?<![\\w$])${escapeRegExp(name)}(?![\\w$])`, 'g');
  return (masked.match(pattern) ?? []).length;
}

function toKebabCase(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .toLowerCase();
}

/** Vue 模板里组件可以写成 <ManagerHeader> 或 <manager-header> */
function countUsage(masked: string, template: string, name: string): number {
  let count = countIdentifier(masked, name);
  if (!template) return count;
  const kebab = toKebabCase(name);
  count += countIdentifier(template, name);
  if (kebab !== name) count += countIdentifier(template, kebab);
  return count;
}

export type RuleHit = {
  rule: string;
  message: string;
  severity: IdeReviewSeverity;
  index: number;
  length: number;
};

/** 脚本类规则（JS / TS / JSX / TSX / Vue script）：输入已抹掉字符串与注释的源码 */
export function collectHits(
  masked: string,
  template = '',
  jsx = false,
): RuleHit[] {
  const tpl = template.replace(/<!--[\s\S]*?-->/g, ' ');
  const hits: RuleHit[] = [];

  for (const match of masked.matchAll(/\bconsole\s*\.\s*\w+/g)) {
    hits.push({
      rule: 'no-console',
      message: 'Unexpected console statement. (no-console)',
      severity: 'warning',
      index: match.index ?? 0,
      length: match[0].length,
    });
  }

  for (const match of masked.matchAll(/\bdebugger\b/g)) {
    hits.push({
      rule: 'no-debugger',
      message: "Unexpected 'debugger' statement. (no-debugger)",
      severity: 'error',
      index: match.index ?? 0,
      length: match[0].length,
    });
  }

  for (const match of masked.matchAll(/\beval\s*\(/g)) {
    hits.push({
      rule: 'no-eval',
      message: 'eval can be harmful. (no-eval)',
      severity: 'error',
      index: match.index ?? 0,
      length: match[0].length,
    });
  }

  for (const match of masked.matchAll(/\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/g)) {
    hits.push({
      rule: 'no-empty',
      message: 'Empty catch block is not allowed. (no-empty)',
      severity: 'warning',
      index: match.index ?? 0,
      length: match[0].length,
    });
  }

  for (const match of masked.matchAll(/\bvar\s+([A-Za-z_$][\w$]*)/g)) {
    hits.push({
      rule: 'no-var',
      message: 'Unexpected var, use let or const instead. (no-var)',
      severity: 'warning',
      index: match.index ?? 0,
      length: 3,
    });
  }

  for (const match of masked.matchAll(/\blet\s+([A-Za-z_$][\w$]*)\s*=/g)) {
    const name = match[1]!;
    if (countIdentifier(masked, name) <= 1) {
      hits.push({
        rule: 'prefer-const',
        message: `'${name}' is never reassigned. Use 'const' instead. (prefer-const)`,
        severity: 'warning',
        index: match.index ?? 0,
        length: 3,
      });
    }
  }

  for (const match of masked.matchAll(
    /(?<![=!<>])==(?!=)|(?<![!<>])!=(?!=)/g,
  )) {
    const op = match[0];
    hits.push({
      rule: 'eqeqeq',
      message: `Expected '${op === '==' ? '===' : '!=='}' and instead saw '${op}'. (eqeqeq)`,
      severity: 'warning',
      index: match.index ?? 0,
      length: 2,
    });
  }

  // 未使用的 import 标识符：整份文件里只出现一次
  for (const match of masked.matchAll(
    /\bimport\s+(?:type\s+)?(?:([A-Za-z_$][\w$]*)\s*,?\s*)?(?:\{([^}]*)\})?\s*from\b/g,
  )) {
    const names: string[] = [];
    if (match[1]) names.push(match[1]);
    for (const part of (match[2] ?? '').split(',')) {
      const cleaned = part
        .replace(/\btype\s+/, '')
        .trim()
        .split(/\s+as\s+/)
        .pop();
      if (cleaned && /^[A-Za-z_$][\w$]*$/.test(cleaned)) names.push(cleaned);
    }
    for (const name of names) {
      if (countUsage(masked, tpl, name) <= 1) {
        const offsetInMatch = masked.indexOf(name, match.index);
        hits.push({
          rule: 'no-unused-vars',
          message: `'${name}' is defined but never used. (no-unused-vars)`,
          severity: 'warning',
          index: offsetInMatch >= 0 ? offsetInMatch : (match.index ?? 0),
          length: name.length,
        });
      }
    }
  }

  if (jsx) {
    for (const match of masked.matchAll(/\bdangerouslySetInnerHTML\b/g)) {
      hits.push({
        rule: 'no-danger',
        message:
          'Avoid injecting raw HTML via dangerouslySetInnerHTML. (no-danger)',
        severity: 'warning',
        index: match.index ?? 0,
        length: match[0].length,
      });
    }
  }

  return hits;
}

/** 找到 `<template ...>` 开标签结束的 `>`，跳过属性里的引号内容 */
function findTagEnd(source: string, from: number): number {
  let quote = '';
  for (let i = from; i < source.length; i += 1) {
    const ch = source[i];
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

function isTemplateTag(source: string, lower: string, index: number): boolean {
  if (index < 0 || !lower.startsWith('<template', index)) return false;
  const after = source[index + '<template'.length];
  return after === undefined || /[\s>]/.test(after);
}

/**
 * 提取所有顶层 `<template>` 区块内容（含嵌套 template 内部的标签）。
 * 不能用 `/<\/template>/` 非贪婪匹配：模板里常见的嵌套 `<template v-if>` / `<template #default>`
 * 会让匹配提前结束，后面的组件标签被漏掉，从而误报 no-unused-vars。
 */
export function extractTemplateRanges(
  source: string,
): { start: number; end: number }[] {
  const ranges: { start: number; end: number }[] = [];
  const lower = source.toLowerCase();
  let index = 0;
  while (index < source.length) {
    const open = lower.indexOf('<template', index);
    if (open < 0) break;
    if (!isTemplateTag(source, lower, open)) {
      index = open + '<template'.length;
      continue;
    }
    const openEnd = findTagEnd(source, open + '<template'.length);
    if (openEnd < 0) break;
    const contentStart = openEnd + 1;
    if (source[openEnd - 1] === '/') {
      index = contentStart;
      continue;
    }
    let depth = 1;
    let cursor = contentStart;
    let contentEnd = -1;
    while (cursor < source.length) {
      const nextOpen = lower.indexOf('<template', cursor);
      const nextClose = lower.indexOf('</template', cursor);
      if (nextClose < 0) break;
      if (
        nextOpen >= 0 &&
        nextOpen < nextClose &&
        isTemplateTag(source, lower, nextOpen)
      ) {
        const nestedEnd = findTagEnd(source, nextOpen + '<template'.length);
        if (nestedEnd < 0) break;
        if (source[nestedEnd - 1] !== '/') depth += 1;
        cursor = nestedEnd + 1;
        continue;
      }
      depth -= 1;
      if (depth === 0) {
        contentEnd = nextClose;
        break;
      }
      const closeEnd = source.indexOf('>', nextClose + '</template'.length);
      cursor = closeEnd < 0 ? source.length : closeEnd + 1;
    }
    if (contentEnd < 0) break;
    ranges.push({ start: contentStart, end: contentEnd });
    const closeEnd = source.indexOf('>', contentEnd + '</template'.length);
    index = closeEnd < 0 ? source.length : closeEnd + 1;
  }
  return ranges;
}

export function extractTemplateBlocks(source: string): string[] {
  return extractTemplateRanges(source).map((range) =>
    source.slice(range.start, range.end),
  );
}

/** vue 只检查 <script> 里的内容，模板与样式抹白，保持偏移不变 */
function maskVueScript(source: string): string {
  const ranges = vueBlockRanges(source).filter(
    (range) => range.block === 'script',
  );
  if (!ranges.length) return source.replace(/[^\n]/g, ' ');
  const chars: string[] = source
    .split('')
    .map((ch): string => (ch === '\n' ? '\n' : ' '));
  for (const range of ranges) {
    const masked = maskCode(source.slice(range.start, range.end));
    for (let i = 0; i < masked.length; i += 1) {
      chars[range.start + i] = masked[i]!;
    }
  }
  return chars.join('');
}

type RawDiagnostic = {
  offset: number;
  length: number;
  severity: IdeReviewSeverity;
  ruleId: string;
  message: string;
};

function attrOffset(match: RegExpExecArray, literal: string): number {
  const relative = match[0].indexOf(literal);
  return match.index + (relative >= 0 ? relative : 0);
}

function checkTargetBlank(
  tagText: string,
  base: number,
  hits: RawDiagnostic[],
  ruleId: string,
): void {
  const target = /(?:^|\s)target\s*=\s*["']_blank["']/i.exec(tagText);
  if (!target) return;
  const rel = /(?:^|\s)rel\s*=\s*["']([^"']*)["']/i.exec(tagText);
  if (rel && /\bnoopener\b/i.test(rel[1] ?? '')) return;
  hits.push({
    offset: base + attrOffset(target, 'target'),
    length: 6,
    severity: 'warning',
    ruleId,
    message:
      'External link with target="_blank" should use rel="noopener". (no-target-blank)',
  });
}

/** Vue 模板区块：v-html / v-for 缺 key / target=_blank 外链安全 */
function collectVueTemplateHits(source: string, hits: RawDiagnostic[]): void {
  for (const range of extractTemplateRanges(source)) {
    let i = range.start;
    while (i < range.end) {
      const ch = source[i];
      if (ch === '{' && source[i + 1] === '{') {
        const close = source.indexOf('}}', i + 2);
        if (close >= 0 && close < range.end) {
          i = close + 2;
          continue;
        }
      }
      if (ch === '<') {
        if (source.startsWith('<!--', i)) {
          const close = source.indexOf('-->', i + 4);
          if (close < 0 || close >= range.end) break;
          i = close + 3;
          continue;
        }
        const tag = readTag(source, i);
        if (tag && tag.end <= range.end) {
          if (tag.kind !== 'close') {
            const tagText = source.slice(i, tag.end);
            for (const match of tagText.matchAll(/(?:^|\s)v-html(?=\s*=)/g)) {
              hits.push({
                offset: i + attrOffset(match, 'v-html'),
                length: 6,
                severity: 'warning',
                ruleId: 'vue/no-v-html',
                message: "'v-html' may lead to XSS. (vue/no-v-html)",
              });
            }
            if (
              /(?:^|\s)v-for(?=\s*=)/.test(tagText) &&
              !/(?:^|\s)(?:v-bind:key|:key)\s*=/.test(tagText)
            ) {
              const vFor = /(?:^|\s)v-for(?=\s*=)/.exec(tagText);
              if (vFor) {
                hits.push({
                  offset: i + attrOffset(vFor, 'v-for'),
                  length: 5,
                  severity: 'warning',
                  ruleId: 'vue/require-v-for-key',
                  message:
                    "'v-for' requires a ':key' binding. (vue/require-v-for-key)",
                });
              }
            }
            checkTargetBlank(tagText, i, hits, 'vue/no-target-blank');
          }
          i = tag.end;
          continue;
        }
      }
      i += 1;
    }
  }
}

function checkHtmlAttributes(
  name: string,
  tagText: string,
  base: number,
  hits: RawDiagnostic[],
  ids: Map<string, number>,
): void {
  if (name === 'img' && !/(?:^|\s)alt\s*=/i.test(tagText)) {
    hits.push({
      offset: base + 1,
      length: name.length,
      severity: 'warning',
      ruleId: 'html/img-alt',
      message: '<img> 缺少 alt 属性 (html/img-alt)',
    });
  }
  for (const match of tagText.matchAll(
    /(?:^|\s)(href\s*=\s*(?:"[^"]*javascript:|'[^']*javascript:|javascript:))/gi,
  )) {
    hits.push({
      offset: base + attrOffset(match, 'href'),
      length: 4,
      severity: 'error',
      ruleId: 'html/script-url',
      message: '链接地址不能使用 javascript: 协议 (html/script-url)',
    });
  }
  for (const match of tagText.matchAll(/(?:^|\s)(on[a-z]+)(?=\s*=)/gi)) {
    const handler = match[1] ?? '';
    hits.push({
      offset: base + attrOffset(match, handler),
      length: handler.length,
      severity: 'warning',
      ruleId: 'html/inline-handler',
      message: `避免内联事件属性 ${handler}，请改由脚本绑定 (html/inline-handler)`,
    });
  }
  checkTargetBlank(tagText, base, hits, 'html/target-blank');
  for (const match of tagText.matchAll(/(?:^|\s)id\s*=\s*["']([^"']+)["']/gi)) {
    const id = match[1] ?? '';
    if (!id) continue;
    const offset = base + attrOffset(match, 'id');
    if (ids.has(id)) {
      hits.push({
        offset,
        length: 2,
        severity: 'warning',
        ruleId: 'html/duplicate-id',
        message: `重复的 id "${id}" (html/duplicate-id)`,
      });
    } else {
      ids.set(id, offset);
    }
  }
}

const RAW_TEXT_TAGS = new Set(['script', 'style', 'textarea', 'title']);

function collectHtmlDiagnostics(source: string, hits: RawDiagnostic[]): void {
  const stack: { name: string; offset: number; length: number }[] = [];
  const ids = new Map<string, number>();
  const n = source.length;
  let i = 0;
  while (i < n) {
    const ch = source[i];
    if (ch !== '<') {
      i += 1;
      continue;
    }
    if (source.startsWith('<!--', i)) {
      const close = source.indexOf('-->', i + 4);
      if (close < 0) {
        hits.push({
          offset: i,
          length: Math.min(4, n - i),
          severity: 'error',
          ruleId: 'html-tag',
          message: 'HTML 注释未闭合：缺少 --> (html-tag)',
        });
        break;
      }
      i = close + 3;
      continue;
    }
    if (source.startsWith('<!', i) || source.startsWith('<?', i)) {
      const close = source.indexOf('>', i + 2);
      if (close < 0) break;
      i = close + 1;
      continue;
    }
    const tag = readTag(source, i);
    if (!tag) {
      i += 1;
      continue;
    }
    if (tag.kind === 'close') {
      let match = stack.length - 1;
      while (match >= 0 && stack[match]!.name !== tag.name) match -= 1;
      if (match < 0) {
        hits.push({
          offset: i,
          length: tag.end - i,
          severity: 'error',
          ruleId: 'html-tag',
          message: `结束标签 </${tag.name}> 没有匹配的开始标签 (html-tag)`,
        });
      } else {
        for (let j = stack.length - 1; j > match; j -= 1) {
          const open = stack[j]!;
          hits.push({
            offset: open.offset,
            length: open.length,
            severity: 'error',
            ruleId: 'html-tag',
            message: `未闭合的标签 <${open.name}>：缺少 </${open.name}> (html-tag)`,
          });
        }
        stack.length = match;
      }
      i = tag.end;
      continue;
    }
    const tagText = source.slice(i, tag.end);
    checkHtmlAttributes(tag.name, tagText, i, hits, ids);
    if (tag.kind === 'open' && !VOID_ELEMENTS.has(tag.name)) {
      stack.push({ name: tag.name, offset: i, length: tag.end - i });
      if (RAW_TEXT_TAGS.has(tag.name)) {
        const lower = source.toLowerCase();
        const closeIdx = lower.indexOf(`</${tag.name}`, tag.end);
        if (closeIdx < 0) {
          hits.push({
            offset: i,
            length: tag.end - i,
            severity: 'error',
            ruleId: 'html-tag',
            message: `未闭合的标签 <${tag.name}>：缺少 </${tag.name}> (html-tag)`,
          });
          stack.pop();
          break;
        }
        i = closeIdx;
        continue;
      }
    }
    i = tag.end;
  }
  for (const open of stack) {
    hits.push({
      offset: open.offset,
      length: open.length,
      severity: 'error',
      ruleId: 'html-tag',
      message: `未闭合的标签 <${open.name}>：缺少 </${open.name}> (html-tag)`,
    });
  }
}

function collectRawDiagnostics(
  language: IdeReviewLanguage,
  source: string,
): RawDiagnostic[] {
  const hits: RawDiagnostic[] = [];
  const pushHit = (hit: RuleHit) => {
    hits.push({
      offset: hit.index,
      length: hit.length,
      severity: hit.severity,
      ruleId: hit.rule,
      message: hit.message,
    });
  };
  if (language === 'vue') {
    for (const issue of analyzeVueSfc(source)) {
      hits.push({
        offset: issue.offset,
        length: issue.length,
        severity: issue.severity,
        ruleId: issue.code,
        message: issue.message,
      });
    }
    const masked = maskVueScript(source);
    const template = extractTemplateBlocks(
      source.replace(/<!--[\s\S]*?-->/g, ' '),
    ).join('\n');
    for (const hit of collectHits(masked, template, false)) pushHit(hit);
    collectVueTemplateHits(source, hits);
    return hits;
  }
  if (language === 'html') {
    collectHtmlDiagnostics(source, hits);
    return hits;
  }
  const jsx = language === 'jsx' || language === 'tsx';
  for (const hit of collectHits(maskCode(source), '', jsx)) pushHit(hit);
  return hits;
}

function buildLineStarts(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '\n') starts.push(i + 1);
  }
  return starts;
}

function positionAt(
  starts: number[],
  offset: number,
): { line: number; column: number } {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if ((starts[mid] ?? 0) <= offset) low = mid;
    else high = mid - 1;
  }
  return { line: low + 1, column: offset - (starts[low] ?? 0) + 1 };
}

/** 审查单个文件内容，返回带行列的诊断列表（按位置排序） */
export function reviewSource(
  path: string,
  content: string,
): IdeReviewDiagnostic[] {
  const language = reviewLanguageForPath(path);
  if (!language) return [];
  const starts = buildLineStarts(content);
  const hits = collectRawDiagnostics(language, content);
  const seen = new Set<string>();
  const diagnostics: IdeReviewDiagnostic[] = [];
  for (const hit of hits) {
    const offset = Math.max(0, Math.min(content.length, hit.offset));
    const endOffset = Math.min(
      content.length,
      offset + Math.max(1, hit.length),
    );
    const start = positionAt(starts, offset);
    const end = positionAt(starts, endOffset);
    const key = `${offset}:${hit.ruleId}:${hit.severity}:${hit.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    diagnostics.push({
      path,
      line: start.line,
      column: start.column,
      endLine: end.line,
      endColumn: end.column,
      severity: hit.severity,
      ruleId: hit.ruleId,
      message: hit.message,
      source: IDE_REVIEW_SOURCE,
    });
  }
  diagnostics.sort(
    (a, b) =>
      a.line - b.line ||
      a.column - b.column ||
      a.ruleId.localeCompare(b.ruleId) ||
      a.message.localeCompare(b.message),
  );
  return diagnostics;
}
