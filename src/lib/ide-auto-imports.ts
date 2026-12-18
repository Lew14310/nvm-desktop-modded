/**
 * 项目全局自动导入（unplugin-auto-import 等 Vite 插件）声明注入：
 * 1) 优先读取项目里生成的 auto-imports.d.ts 并挂进 TS / JS worker，`ref` / `computed` /
 *    `onMounted` 等全局 API 无需 import 也不报 Cannot find name；
 * 2) 产物尚未生成但 vite 配置里启用了 AutoImport 时，注入一份 Vue 3 常用 API 的兜底声明；
 * 只在这两种信号存在时注入，不掩盖未配置自动导入的项目里真正的缺失导入错误。
 */
import * as monaco from 'monaco-editor';

import { webIdeRead } from '@/services/cmds';

import { ensureDependencyTypes } from './ide-project-types';
import { joinPath } from './web-ide';

/** unplugin-auto-import 默认产物位置（根目录优先，兼容常见自定义目录） */
export const AUTO_IMPORT_DTS_CANDIDATES = [
  'auto-imports.d.ts',
  'src/auto-imports.d.ts',
  'types/auto-imports.d.ts',
  'src/types/auto-imports.d.ts',
  'typings/auto-imports.d.ts',
];

export const VITE_CONFIG_CANDIDATES = [
  'vite.config.ts',
  'vite.config.js',
  'vite.config.mts',
  'vite.config.mjs',
  'vite.config.cts',
  'vite.config.cjs',
];

/** unplugin-auto-import 默认 preset 里的常用全局 API（Vue 3 / Vue Router / Pinia） */
export const VUE_AUTO_IMPORT_GLOBALS = [
  // vue
  'ref',
  'shallowRef',
  'computed',
  'reactive',
  'shallowReactive',
  'readonly',
  'shallowReadonly',
  'watch',
  'watchEffect',
  'watchPostEffect',
  'watchSyncEffect',
  'onBeforeMount',
  'onMounted',
  'onBeforeUpdate',
  'onUpdated',
  'onBeforeUnmount',
  'onUnmounted',
  'onErrorCaptured',
  'onActivated',
  'onDeactivated',
  'onRenderTracked',
  'onRenderTriggered',
  'onServerPrefetch',
  'provide',
  'inject',
  'nextTick',
  'defineComponent',
  'defineAsyncComponent',
  'defineCustomElement',
  'h',
  'useAttrs',
  'useSlots',
  'useModel',
  'useTemplateRef',
  'useId',
  'toRef',
  'toRefs',
  'toRaw',
  'markRaw',
  'unref',
  'isRef',
  'isReactive',
  'isReadonly',
  'isProxy',
  'getCurrentInstance',
  'createApp',
  'createSSRApp',
  'effectScope',
  'getCurrentScope',
  'onScopeDispose',
  // vue-router
  'useRouter',
  'useRoute',
  'useLink',
  'onBeforeRouteLeave',
  'onBeforeRouteUpdate',
  'createRouter',
  'createWebHistory',
  'createWebHashHistory',
  // pinia
  'defineStore',
  'storeToRefs',
  'acceptHMRUpdate',
  'createPinia',
  'setActivePinia',
  'mapStores',
  'mapState',
  'mapWritableState',
  'mapActions',
  'mapGetters',
] as const;

/** vite 配置里是否启用了 unplugin-auto-import（或同名 AutoImport() 插件调用），忽略注释里的代码 */
export function hasAutoImportPluginConfig(text: string): boolean {
  const withoutBlockComments = text.replace(/\/\*[\s\S]*?\*\//g, ' ');
  const withoutLineComments = withoutBlockComments
    .split(/\r?\n/)
    .filter((line) => !/^\s*\/\//.test(line))
    .join('\n');
  return /unplugin-auto-import|\bAutoImport\s*\(/.test(withoutLineComments);
}

/** 未找到生成的 auto-imports.d.ts 时的兜底全局声明（仅声明常见 Vue 生态 API） */
export function buildVueAutoImportFallback(): string {
  const lines = VUE_AUTO_IMPORT_GLOBALS.map(
    (name) => `declare const ${name}: any;`,
  );
  return [
    '// nvmd web ide: fallback declarations for unplugin-auto-import',
    ...lines,
    '',
  ].join('\n');
}

/** 从生成的 auto-imports.d.ts 里找出引用的裸包名，保证这些包的类型也被按需注入 */
function referencedPackageNames(content: string): string[] {
  const names = new Set<string>();
  for (const match of content.matchAll(
    /(?:\bfrom\s+|import\s*\(\s*)['"]([^'"]+)['"]/g,
  )) {
    const spec = match[1]?.trim() ?? '';
    if (
      !spec ||
      spec.startsWith('.') ||
      spec.startsWith('/') ||
      spec.startsWith('@/') ||
      spec.startsWith('~/')
    ) {
      continue;
    }
    const parts = spec.split('/');
    if (spec.startsWith('@')) {
      if (parts.length >= 2 && parts[0] && parts[1]) {
        names.add(`${parts[0]}/${parts[1]}`);
      }
    } else if (parts[0]) {
      names.add(parts[0]);
    }
  }
  return [...names];
}

function addExtraLibBoth(
  content: string,
  virtualPath: string,
): { dispose(): void }[] {
  const { typescriptDefaults, javascriptDefaults } = monaco.typescript;
  return [
    typescriptDefaults.addExtraLib(content, virtualPath),
    javascriptDefaults.addExtraLib(content, virtualPath),
  ];
}

/** 取所有 `declare global { ... }` 块内的文本；没有该块时返回原文（兼容非模块化的全局 d.ts） */
function globalDeclarationScope(content: string): string {
  const blocks: string[] = [];
  for (const match of content.matchAll(/declare\s+global\s*\{/g)) {
    const start = match.index + match[0].length;
    let depth = 1;
    let end = content.length;
    for (let i = start; i < content.length; i += 1) {
      const ch = content[i];
      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    blocks.push(content.slice(start, end));
  }
  return blocks.length > 0 ? blocks.join('\n') : content;
}

/** 从生成的 auto-imports.d.ts 中提取全局作用域声明的名字（const / function / class 等） */
export function extractAutoImportGlobalNames(content: string): Set<string> {
  const names = new Set<string>();
  const pattern =
    /(?:^|\n)\s*(?:declare\s+)?(?:const|let|var|function|class|enum)\s+([A-Za-z_$][\w$]*)/g;
  for (const match of globalDeclarationScope(content).matchAll(pattern)) {
    if (match[1]) names.add(match[1]);
  }
  return names;
}

const EMPTY_GLOBALS: ReadonlySet<string> = new Set<string>();
const projectGlobals = new Map<string, ReadonlySet<string>>();
const refreshCallbacks = new Map<string, () => void>();

/** 当前项目已识别的自动导入全局名（未加载 / 无配置时为空集合） */
export function getAutoImportedGlobals(root: string): ReadonlySet<string> {
  return projectGlobals.get(root) ?? EMPTY_GLOBALS;
}

const CANNOT_FIND_NAME = /^Cannot find name '([^']+)'/;
/** 2304: Cannot find name；2552: Cannot find name ... Did you mean ...? */
const MISSING_NAME_CODES = new Set(['2304', '2552']);

/** LSP 诊断是否为自动导入全局名引起的 2304 / 2552 误报 */
export function isAutoImportFalsePositive(
  diagnostic: unknown,
  globals: ReadonlySet<string>,
): boolean {
  if (!globals.size || !diagnostic || typeof diagnostic !== 'object') {
    return false;
  }
  const record = diagnostic as { code?: unknown; message?: unknown };
  const rawCode = record.code;
  const code =
    typeof rawCode === 'number'
      ? String(rawCode)
      : typeof rawCode === 'string'
        ? rawCode
        : '';
  if (!MISSING_NAME_CODES.has(code)) return false;
  const message = record.message;
  if (typeof message !== 'string') return false;
  const match = CANNOT_FIND_NAME.exec(message);
  return Boolean(match && match[1] && globals.has(match[1]));
}

/** 过滤 LSP `textDocument/publishDiagnostics` 里自动导入全局名的误报，其余消息原样返回 */
export function filterAutoImportDiagnostics(
  raw: string,
  globals: ReadonlySet<string>,
): string {
  if (!globals.size || !raw.includes('publishDiagnostics')) return raw;
  let payload: {
    method?: unknown;
    params?: { diagnostics?: unknown };
  };
  try {
    payload = JSON.parse(raw) as {
      method?: unknown;
      params?: { diagnostics?: unknown };
    };
  } catch {
    return raw;
  }
  if (payload?.method !== 'textDocument/publishDiagnostics') return raw;
  const diagnostics = payload.params?.diagnostics;
  if (!Array.isArray(diagnostics)) return raw;
  const kept = diagnostics.filter(
    (item) => !isAutoImportFalsePositive(item, globals),
  );
  if (kept.length === diagnostics.length) return raw;
  return JSON.stringify({
    ...payload,
    params: { ...payload.params, diagnostics: kept },
  });
}

type AutoImportSource = {
  content: string;
  virtualPath: string;
  packages: string[];
  globals: ReadonlySet<string>;
};

const sourceCache = new Map<string, AutoImportSource | null>();
const loadingPromises = new Map<string, Promise<void>>();

let activeRoot = '';
let appliedRoot: string | null = null;
let appliedHandles: { dispose(): void }[] = [];

function releaseAppliedAutoImports(): void {
  for (const handle of appliedHandles) {
    try {
      handle.dispose();
    } catch {
      // extraLib 已被外部清理时忽略
    }
  }
  appliedHandles = [];
  appliedRoot = null;
}

function refreshRootDiagnostics(root: string): void {
  refreshCallbacks.get(root)?.();
}

function applyAutoImportSource(
  root: string,
  source: AutoImportSource | null,
): void {
  if (!source) {
    releaseAppliedAutoImports();
    appliedRoot = root;
    // 释放旧项目声明后重新采集已打开的 Vue 诊断，让原本被压掉的缺失报错恢复
    refreshRootDiagnostics(root);
    return;
  }
  if (appliedRoot === root && appliedHandles.length > 0) {
    refreshRootDiagnostics(root);
    return;
  }
  releaseAppliedAutoImports();
  appliedHandles = addExtraLibBoth(source.content, source.virtualPath);
  appliedRoot = root;
  refreshRootDiagnostics(root);
  if (source.packages.length > 0) {
    // 依赖包类型异步注入完成后，再刷新一次已打开的 Vue 脚本诊断
    void Promise.allSettled(
      source.packages.map((pkg) => ensureDependencyTypes(root, pkg)),
    ).then(() => {
      if (activeRoot === root) refreshRootDiagnostics(root);
    });
  }
}

async function readAutoImportSource(
  root: string,
): Promise<AutoImportSource | null> {
  for (const relative of AUTO_IMPORT_DTS_CANDIDATES) {
    let content: string;
    try {
      content = await webIdeRead(joinPath(root, relative));
    } catch {
      continue;
    }
    if (typeof content !== 'string' || !content.trim()) continue;
    return {
      content,
      virtualPath: monaco.Uri.file(joinPath(root, relative)).toString(),
      packages: referencedPackageNames(content),
      globals: extractAutoImportGlobalNames(content),
    };
  }
  for (const relative of VITE_CONFIG_CANDIDATES) {
    let content: string;
    try {
      content = await webIdeRead(joinPath(root, relative));
    } catch {
      continue;
    }
    if (typeof content !== 'string' || !content.trim()) continue;
    if (hasAutoImportPluginConfig(content)) {
      return {
        content: buildVueAutoImportFallback(),
        virtualPath: monaco.Uri.file(
          joinPath(root, '__nvmd_auto_imports__.d.ts'),
        ).toString(),
        packages: [],
        globals: new Set(VUE_AUTO_IMPORT_GLOBALS),
      };
    }
    return null;
  }
  return null;
}

async function doLoadProjectAutoImports(root: string): Promise<void> {
  let source: AutoImportSource | null = null;
  try {
    source = await readAutoImportSource(root);
  } catch {
    source = null;
  }
  sourceCache.set(root, source);
  if (source) projectGlobals.set(root, source.globals);
  else projectGlobals.delete(root);
  // 读取期间已经切到别的项目：只缓存，不把旧项目的声明挂到当前 worker
  if (activeRoot !== root) return;
  applyAutoImportSource(root, source);
}

/**
 * 幂等加载项目的自动导入声明（读取失败/无配置时静默跳过；并发调用复用同一任务）。
 * 切换项目时释放上一个项目挂载的 extraLib；切回已加载项目直接用缓存重新挂载，不重复读盘。
 */
export function loadProjectAutoImports(
  root: string,
  refreshVue?: () => void,
): Promise<void> {
  if (!root) return Promise.resolve();
  if (refreshVue) refreshCallbacks.set(root, refreshVue);
  if (activeRoot !== root) {
    activeRoot = root;
    if (appliedRoot && appliedRoot !== root) releaseAppliedAutoImports();
  }
  if (sourceCache.has(root)) {
    applyAutoImportSource(root, sourceCache.get(root) ?? null);
    return Promise.resolve();
  }
  const pending = loadingPromises.get(root);
  if (pending) return pending;
  const task = doLoadProjectAutoImports(root).finally(() => {
    loadingPromises.delete(root);
  });
  loadingPromises.set(root, task);
  return task;
}
