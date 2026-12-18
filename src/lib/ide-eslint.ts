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

function countIdentifier(masked: string, name: string): number {
  const pattern = new RegExp(`\\b${name.replace(/\$/g, '\\$')}\\b`, 'g');
  return (masked.match(pattern) ?? []).length;
}

function collectHits(masked: string): RuleHit[] {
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
      if (countIdentifier(masked, name) <= 1) {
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
  const hits = collectHits(masked);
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
