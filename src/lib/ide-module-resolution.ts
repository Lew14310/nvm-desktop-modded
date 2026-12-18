/**
 * 项目模块解析补全：
 * 1) 读取 tsconfig.json / jsconfig.json（含 references / extends）的 baseUrl、paths 注入 Monaco TS worker，
 *    让 `@/utils/bridge` 这类路径别名可解析；
 * 2) 按需把 import 指向的工作区源码、node_modules 下的依赖类型（axios / vant / antd 子路径等）
 *    以真实磁盘路径写进 worker 虚拟文件系统，避免 `Cannot find module` 误报。
 * Windows 下 worker 里的项目文件是 `file:///c%3A/...`，依赖类型必须挂在 `<root>/node_modules` 下，
 * 挂到 `file:///node_modules` 是解析不到的。
 */
import * as monaco from 'monaco-editor';

import { webIdeRead } from '@/services/cmds';

import { resolveImportTarget } from './ide-import-links';
import { ensureDependencyTypes } from './ide-project-types';
import {
  applyIdeProjectCompilerOptions,
  type IdeProjectCompilerOptions,
} from './monaco-setup';
import { joinPath } from './web-ide';
import { getIdeWorkspaceRoot, ideModelPath } from './ide-workspace-context';

const MAX_PRELOAD_FILES = 260;
const MAX_PRELOAD_BYTES = 3 * 1024 * 1024;
const MAX_PRELOAD_FILE_CHARS = 600 * 1024;
const MAX_PRELOAD_DEPTH = 2;

const DEFAULT_ALIAS_PATHS: Record<string, string[]> = {
  '@/*': ['src/*'],
  '~/*': ['src/*'],
};

/** 去掉 JSONC 注释与尾随逗号（不破坏字符串内容） */
function stripJsonComments(text: string): string {
  let out = '';
  let i = 0;
  let inString = false;
  let quote = '';
  while (i < text.length) {
    const ch = text[i]!;
    const next = text[i + 1];
    if (inString) {
      if (ch === '\\') {
        out += ch + (next ?? '');
        i += 2;
        continue;
      }
      out += ch;
      if (ch === quote) inString = false;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inString = true;
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) {
        i += 1;
      }
      i = Math.min(text.length, i + 2);
      continue;
    }
    out += ch;
    i += 1;
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}

function parseJsonLoose(text: string): unknown {
  return JSON.parse(stripJsonComments(text.replace(/^\uFEFF/, '')));
}

function dirnameOf(file: string): string {
  const index = Math.max(file.lastIndexOf('/'), file.lastIndexOf('\\'));
  return index <= 0 ? file : file.slice(0, index);
}

type RawPaths = Record<string, string[]>;
type ConfigLayer = { baseUrl?: string; paths?: RawPaths };

function normalizePaths(value: unknown): RawPaths | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  const out: RawPaths = {};
  for (const [key, list] of Object.entries(value as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    const targets = list.filter(
      (item): item is string => typeof item === 'string' && item.length > 0,
    );
    if (targets.length) out[key] = targets;
  }
  return Object.keys(out).length ? out : undefined;
}

/** 读取一份 tsconfig / jsconfig（含相对路径 extends）里的 baseUrl / paths */
async function readConfigLayer(
  filePath: string,
  depth: number,
): Promise<ConfigLayer> {
  let text: string;
  try {
    text = await webIdeRead(filePath);
  } catch {
    return {};
  }
  if (typeof text !== 'string' || !text.trim()) return {};
  let json: unknown;
  try {
    json = parseJsonLoose(text);
  } catch {
    return {};
  }
  if (!json || typeof json !== 'object') return {};
  const record = json as {
    extends?: unknown;
    compilerOptions?: Record<string, unknown>;
  };
  const dir = dirnameOf(filePath);
  let layer: ConfigLayer = {};
  const ext = record.extends;
  if (
    depth < 2 &&
    typeof ext === 'string' &&
    (ext.startsWith('./') || ext.startsWith('../'))
  ) {
    const extPath = joinPath(dir, ext);
    const candidates = ext.endsWith('.json')
      ? [extPath]
      : [extPath, `${extPath}.json`];
    for (const candidate of candidates) {
      const base = await readConfigLayer(candidate, depth + 1);
      if (base.baseUrl || base.paths) {
        layer = { ...base };
        break;
      }
    }
  }
  const options = record.compilerOptions;
  if (options && typeof options === 'object') {
    const baseUrl =
      typeof options.baseUrl === 'string'
        ? monaco.Uri.file(joinPath(dir, options.baseUrl)).toString()
        : undefined;
    const paths = normalizePaths(options.paths);
    if (baseUrl) layer.baseUrl = baseUrl;
    if (paths) {
      layer.paths = paths;
      // 没写 baseUrl 时 TS 把 paths 相对配置文件目录解析
      if (!baseUrl && !layer.baseUrl)
        layer.baseUrl = monaco.Uri.file(dir).toString();
    }
  }
  return layer;
}

function configFileCandidates(root: string, ref: string): string[] {
  const base = joinPath(root, ref);
  if (ref.toLowerCase().endsWith('.json')) return [base];
  return [joinPath(base, 'tsconfig.json'), joinPath(base, 'jsconfig.json')];
}

async function readProjectCompilerOptions(
  root: string,
): Promise<IdeProjectCompilerOptions | null> {
  const rootUri = monaco.Uri.file(root).toString();
  for (const name of ['tsconfig.json', 'jsconfig.json']) {
    const file = joinPath(root, name);
    let text: string;
    try {
      text = await webIdeRead(file);
    } catch {
      continue;
    }
    if (typeof text !== 'string' || !text.trim()) continue;
    let json: unknown;
    try {
      json = parseJsonLoose(text);
    } catch {
      continue;
    }
    let layer = await readConfigLayer(file, 0);
    const references = (json as { references?: unknown })?.references;
    if (Array.isArray(references)) {
      for (const ref of references) {
        const rel = (ref as { path?: unknown })?.path;
        if (typeof rel !== 'string' || !rel.trim()) continue;
        for (const refFile of configFileCandidates(root, rel.trim())) {
          const refLayer = await readConfigLayer(refFile, 0);
          if (!layer.paths && refLayer.paths) layer.paths = refLayer.paths;
          if (!layer.baseUrl && refLayer.baseUrl)
            layer.baseUrl = refLayer.baseUrl;
          if (refLayer.paths || refLayer.baseUrl) break;
        }
      }
    }
    if (layer.paths) {
      return { baseUrl: layer.baseUrl ?? rootUri, paths: layer.paths };
    }
  }
  return null;
}

let configuredRoot = '';
let configRequest = 0;

/** 切换项目时把项目 tsconfig / jsconfig 的别名配置应用到 TS worker */
export async function loadIdeProjectCompilerOptions(
  root: string,
): Promise<void> {
  if (!root) return;
  const token = ++configRequest;
  if (configuredRoot !== root) {
    configuredRoot = root;
    preloadBytes = 0;
    preloadFiles = 0;
  }
  const options = await readProjectCompilerOptions(root);
  if (token !== configRequest || configuredRoot !== root) return;
  const rootUri = monaco.Uri.file(root).toString();
  if (options?.paths) {
    applyIdeProjectCompilerOptions({
      baseUrl: options.baseUrl ?? rootUri,
      paths: options.paths,
    });
    return;
  }
  applyIdeProjectCompilerOptions({
    baseUrl: rootUri,
    paths: DEFAULT_ALIAS_PATHS,
  });
}

// ---- import 说明符扫描 ----

const MODULE_SPECIFIER_PATTERN =
  /(?:\b(?:import|export)\b[^'"\n;]*?\bfrom\s*|\bimport\s*\(\s*|\bimport\s*|\brequire\s*\(\s*)(['"])([^'"\n]+)\1/g;

export function findModuleSpecifiers(text: string): string[] {
  const specs: string[] = [];
  for (const match of text.matchAll(MODULE_SPECIFIER_PATTERN)) {
    const spec = match[2];
    if (spec && !specs.includes(spec)) specs.push(spec);
  }
  return specs;
}

function isLocalSpecifier(spec: string): boolean {
  return (
    spec.startsWith('./') ||
    spec.startsWith('../') ||
    spec.startsWith('@/') ||
    spec.startsWith('~/')
  );
}

// ---- 虚拟文件注入 ----

const injectedVirtualFiles = new Set<string>();
let preloadBytes = 0;
let preloadFiles = 0;

function hasModelAt(virtualPath: string): boolean {
  try {
    return Boolean(monaco.editor.getModel(monaco.Uri.parse(virtualPath)));
  } catch {
    return false;
  }
}

function addWorkerExtraLib(content: string, virtualPath: string): boolean {
  if (!virtualPath || injectedVirtualFiles.has(virtualPath)) return false;
  // 已打开的文件是 model，worker 自己能读到最新内容，不用再挂一份可能过期的 extraLib
  if (hasModelAt(virtualPath)) return false;
  injectedVirtualFiles.add(virtualPath);
  const { typescriptDefaults, javascriptDefaults } = monaco.typescript;
  typescriptDefaults.addExtraLib(content, virtualPath);
  javascriptDefaults.addExtraLib(content, virtualPath);
  preloadFiles += 1;
  preloadBytes += content.length;
  return true;
}

// ---- 依赖包（axios / vant / antd/es/...）按需注入 ----

const bareEnsured = new Set<string>();
const bareSubpathTried = new Set<string>();

function parseBareSpecifier(
  spec: string,
): { name: string; subpath: string } | null {
  if (
    !spec ||
    spec.startsWith('.') ||
    spec.startsWith('/') ||
    spec.startsWith('node:') ||
    spec.startsWith('@/') ||
    spec.startsWith('~/')
  ) {
    return null;
  }
  const parts = spec.split('/');
  if (spec.startsWith('@')) {
    if (parts.length < 2 || !parts[0] || !parts[1]) return null;
    return {
      name: `${parts[0]}/${parts[1]}`,
      subpath: parts.slice(2).join('/'),
    };
  }
  if (!parts[0]) return null;
  return { name: parts[0], subpath: parts.slice(1).join('/') };
}

function subpathFileCandidates(subpath: string): string[] {
  const out: string[] = [];
  const add = (value: string) => {
    if (value && !out.includes(value)) out.push(value);
  };
  const clean = subpath.replace(/[\\/]+/g, '/');
  if (/\.d\.(?:ts|mts|cts)$/.test(clean)) add(clean);
  const js = /\.(?:js|mjs|cjs)$/.exec(clean);
  if (js) add(`${clean.slice(0, js.index)}.d.ts`);
  add(`${clean}.d.ts`);
  add(`${clean}/index.d.ts`);
  add(`${clean}.ts`);
  add(`${clean}.tsx`);
  return out;
}

async function ensureBareModule(root: string, spec: string): Promise<void> {
  const parsed = parseBareSpecifier(spec);
  if (!parsed) return;
  const { name, subpath } = parsed;
  const key = `${root}|${name}`;
  if (!bareEnsured.has(key)) {
    bareEnsured.add(key);
    void ensureDependencyTypes(root, name).then((ok) => {
      // 包可能还没装 / 读不到，下次遇到再试
      if (!ok) bareEnsured.delete(key);
    });
  }
  if (!subpath) return;
  const subKey = `${root}|${spec}`;
  if (bareSubpathTried.has(subKey)) return;
  bareSubpathTried.add(subKey);
  const pkgDir = joinPath(joinPath(root, 'node_modules'), name);
  for (const rel of subpathFileCandidates(subpath)) {
    try {
      const content = await webIdeRead(joinPath(pkgDir, rel));
      if (typeof content !== 'string' || !content.trim()) continue;
      addWorkerExtraLib(
        content,
        monaco.Uri.file(joinPath(pkgDir, rel)).toString(),
      );
      return;
    } catch {
      // 继续试下一个候选路径
    }
  }
}

// ---- 打开文件时把它的本地 import 链预载进 worker ----

type PrimeSource = { path: string; text: string; depth: number };

async function primeModel(model: monaco.editor.ITextModel): Promise<void> {
  const root = getIdeWorkspaceRoot();
  if (!root) return;
  const modelPath = ideModelPath(model);
  if (!modelPath) return;
  const queue: PrimeSource[] = [
    { path: modelPath, text: model.getValue(), depth: 0 },
  ];
  const visited = new Set<string>([modelPath]);
  while (queue.length) {
    const current = queue.shift()!;
    for (const spec of findModuleSpecifiers(current.text)) {
      if (!isLocalSpecifier(spec)) {
        void ensureBareModule(root, spec);
        continue;
      }
      let target: string | null = null;
      try {
        target = await resolveImportTarget(current.path, root, spec);
      } catch {
        target = null;
      }
      if (!target) continue;
      const virtualPath = monaco.Uri.file(target).toString();
      if (target.toLowerCase().endsWith('.vue')) {
        // .vue 文件 TS 不认，挂一份同名 .vue.d.ts 默认导出占位，避免误报 Cannot find module
        addWorkerExtraLib(
          'declare const component: any;\nexport default component;\n',
          `${virtualPath}.d.ts`,
        );
        continue;
      }
      if (injectedVirtualFiles.has(virtualPath)) continue;
      if (hasModelAt(virtualPath)) continue;
      if (
        preloadFiles >= MAX_PRELOAD_FILES ||
        preloadBytes >= MAX_PRELOAD_BYTES
      ) {
        continue;
      }
      let fileText: string;
      try {
        const content = await webIdeRead(target);
        if (typeof content !== 'string') continue;
        fileText = content;
      } catch {
        continue;
      }
      if (fileText.length > MAX_PRELOAD_FILE_CHARS) continue;
      if (preloadBytes + fileText.length > MAX_PRELOAD_BYTES) continue;
      addWorkerExtraLib(fileText, virtualPath);
      if (current.depth < MAX_PRELOAD_DEPTH && !visited.has(target)) {
        visited.add(target);
        queue.push({ path: target, text: fileText, depth: current.depth + 1 });
      }
    }
  }
}

const primeTimers = new Map<string, ReturnType<typeof setTimeout>>();
const PRIME_DELAY_MS = 120;

/** 新建模型或编辑后（防抖）补齐它在 worker 里需要解析到的模块 */
export function scheduleIdeModulePrime(model: monaco.editor.ITextModel): void {
  const key = model.uri.toString();
  const pending = primeTimers.get(key);
  if (pending) clearTimeout(pending);
  const timer = setTimeout(() => {
    primeTimers.delete(key);
    if (model.isDisposed()) return;
    void primeModel(model).catch(() => {});
  }, PRIME_DELAY_MS);
  primeTimers.set(key, timer);
}
