/**
 * 轻量 ESLint：不依赖 Node / 项目 eslint 安装，内置一组常用规则，
 * 输入停顿后扫描当前文件并写入 Monaco markers（波浪线 + 悬停提示）。
 * 覆盖：no-console / no-debugger / no-var / prefer-const / eqeqeq / no-unused-vars（仅 import）。
 */
import * as monaco from 'monaco-editor';

import { vueBlockRanges } from './vue-sfc-context';

const OWNER = 'eslint';
const LANGUAGES = new Set([
  'javascript',
  'typescript',
  'javascriptreact',
  'typescriptreact',
  'vue',
]);
const DEBOUNCE_MS = 450;

type RuleHit = {
  rule: string;
  message: string;
  severity: 'warning' | 'error';
  index: number;
  length: number;
};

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

export function collectHits(masked: string, template = ''): RuleHit[] {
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
 * 提取所有顶层 `<template>` 区块内容。
 * 不能用 `/<\/template>/` 非贪婪匹配：模板里常见的嵌套 `<template v-if>` / `<template #default>`
 * 会让匹配提前结束，后面的组件标签被漏掉，从而误报 no-unused-vars。
 */
export function extractTemplateBlocks(source: string): string[] {
  const blocks: string[] = [];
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
    blocks.push(source.slice(contentStart, contentEnd));
    const closeEnd = source.indexOf('>', contentEnd + '</template'.length);
    index = closeEnd < 0 ? source.length : closeEnd + 1;
  }
  return blocks;
}

/**
 * Vue 模板内容（去掉 HTML 注释）：<script setup> 里 import 的组件只在模板使用，
 * 未使用检查需要把模板也算进去，否则会误报 no-unused-vars。
 */
function templateForModel(model: monaco.editor.ITextModel): string {
  if (model.getLanguageId() !== 'vue') return '';
  const source = model.getValue().replace(/<!--[\s\S]*?-->/g, ' ');
  return extractTemplateBlocks(source).join('\n');
}

function maskForModel(model: monaco.editor.ITextModel): string {
  const source = model.getValue();
  if (model.getLanguageId() !== 'vue') return maskCode(source);
  // vue 只检查 <script> 里的内容，模板与样式抹白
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

function lintModel(model: monaco.editor.ITextModel) {
  const masked = maskForModel(model);
  const hits = collectHits(masked, templateForModel(model));
  const markers: monaco.editor.IMarkerData[] = hits.map((hit) => {
    const start = model.getPositionAt(hit.index);
    const end = model.getPositionAt(hit.index + Math.max(1, hit.length));
    return {
      severity:
        hit.severity === 'error'
          ? monaco.MarkerSeverity.Error
          : monaco.MarkerSeverity.Warning,
      message: hit.message,
      source: 'eslint',
      code: hit.rule,
      startLineNumber: start.lineNumber,
      startColumn: start.column,
      endLineNumber: end.lineNumber,
      endColumn: end.column,
    };
  });
  monaco.editor.setModelMarkers(model, OWNER, markers);
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();
const modelSubs = new Map<string, { dispose(): void }[]>();
let createModelSub: { dispose(): void } | null = null;

function clearModel(model: monaco.editor.ITextModel) {
  const key = model.uri.toString();
  const timer = timers.get(key);
  if (timer) clearTimeout(timer);
  timers.delete(key);
  const subs = modelSubs.get(key);
  if (subs) {
    for (const sub of subs) sub.dispose();
    modelSubs.delete(key);
  }
  if (!model.isDisposed()) monaco.editor.setModelMarkers(model, OWNER, []);
}

function attach(model: monaco.editor.ITextModel) {
  if (!LANGUAGES.has(model.getLanguageId())) return;
  const key = model.uri.toString();
  if (modelSubs.has(key)) return;
  const schedule = () => {
    const previous = timers.get(key);
    if (previous) clearTimeout(previous);
    timers.set(
      key,
      setTimeout(() => {
        timers.delete(key);
        if (!model.isDisposed()) lintModel(model);
      }, DEBOUNCE_MS),
    );
  };
  const sub = model.onDidChangeContent(schedule);
  const disposeSub = model.onWillDispose(() => clearModel(model));
  modelSubs.set(key, [sub, disposeSub]);
  schedule();
}

export function installIdeEslint() {
  if (createModelSub) return;
  createModelSub = monaco.editor.onDidCreateModel(attach);
  for (const model of monaco.editor.getModels()) attach(model);
}

export function uninstallIdeEslint() {
  createModelSub?.dispose();
  createModelSub = null;
  for (const model of monaco.editor.getModels()) clearModel(model);
  timers.clear();
  modelSubs.clear();
}
