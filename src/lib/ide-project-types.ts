/**
 * 项目 node_modules 类型注入：
 * 1) 打开项目时从本机读取 vue / vue-router / pinia 的类型声明，放进 TS worker 虚拟文件系统；
 * 2) 第三方库（element-plus / antd / vant 等）不再在打开项目时全量预载，
 *    而是等某个文件真的 import 到该包时由 `ensureDependencyTypes` 按需读取并注入，
 *    把它们的 .d.ts 连同 package.json 按真实目录结构放进 <项目>/node_modules/<包名>/...
 * React 类型已在 monaco-setup 里随包内置注入。
 */
import * as monaco from 'monaco-editor';

import {
  webIdePackageTypes,
  webIdeRead,
  type WebIdePackage,
  type WebIdeTypeFile,
} from '@/services/cmds';

import { IDE_EXTRA_LIBS } from './monaco-setup';
import { joinPath } from './web-ide';

/** 磁盘路径 → TS worker 虚拟文件 URI（与 Monaco model 的 file:///c%3A/... 形式保持一致） */
function diskVirtualPath(path: string): string {
  return monaco.Uri.file(path).toString();
}

/** 包目录内的相对文件 → 项目真实 node_modules 下的虚拟 URI */
function packageVirtualPath(dir: string, relative: string): string {
  const base = dir.replace(/[\\/]+$/, '');
  const rel = relative.replace(/^[\\/]+/, '');
  return diskVirtualPath(`${base}/${rel}`);
}

type PackageSpec = {
  /** TS worker 虚拟文件系统里的位置 */
  virtualPath: string;
  /** 项目目录下依次尝试的真实文件（相对路径） */
  candidates: string[];
};

const TYPE_PACKAGES: PackageSpec[] = [
  {
    virtualPath: 'file:///node_modules/vue/index.d.ts',
    candidates: [
      'node_modules/vue/dist/vue.d.ts',
      'node_modules/vue/dist/vue.d.mts',
      'node_modules/vue/types/index.d.ts',
    ],
  },
  {
    virtualPath: 'file:///node_modules/@vue/runtime-dom/index.d.ts',
    candidates: [
      'node_modules/@vue/runtime-dom/dist/runtime-dom.d.ts',
      'node_modules/@vue/runtime-dom/dist/runtime-dom.d.mts',
    ],
  },
  {
    virtualPath: 'file:///node_modules/@vue/runtime-core/index.d.ts',
    candidates: [
      'node_modules/@vue/runtime-core/dist/runtime-core.d.ts',
      'node_modules/@vue/runtime-core/dist/runtime-core.d.mts',
    ],
  },
  {
    virtualPath: 'file:///node_modules/@vue/reactivity/index.d.ts',
    candidates: [
      'node_modules/@vue/reactivity/dist/reactivity.d.ts',
      'node_modules/@vue/reactivity/dist/reactivity.d.mts',
    ],
  },
  {
    virtualPath: 'file:///node_modules/@vue/shared/index.d.ts',
    candidates: [
      'node_modules/@vue/shared/dist/shared.d.ts',
      'node_modules/@vue/shared/dist/shared.d.mts',
    ],
  },
  {
    virtualPath: 'file:///node_modules/@vue/compiler-dom/index.d.ts',
    candidates: [
      'node_modules/@vue/compiler-dom/dist/compiler-dom.d.ts',
      'node_modules/@vue/compiler-dom/dist/compiler-dom.d.mts',
    ],
  },
  {
    virtualPath: 'file:///node_modules/@vue/compiler-core/index.d.ts',
    candidates: [
      'node_modules/@vue/compiler-core/dist/compiler-core.d.ts',
      'node_modules/@vue/compiler-core/dist/compiler-core.d.mts',
    ],
  },
  {
    virtualPath: 'file:///node_modules/vue-router/index.d.ts',
    candidates: [
      'node_modules/vue-router/dist/vue-router.d.ts',
      'node_modules/vue-router/dist/vue-router.d.mts',
    ],
  },
  {
    virtualPath: 'file:///node_modules/pinia/index.d.ts',
    candidates: [
      'node_modules/pinia/dist/pinia.d.ts',
      'node_modules/pinia/dist/pinia.d.mts',
    ],
  },
];

const attempted = new Set<string>();

/** 从 `node_modules/@scope/name/...` 形式里取包名 */
function packageNameFromRelative(relative: string): string {
  const normalized = relative.replace(/\\/g, '/');
  const marker = 'node_modules/';
  const index = normalized.lastIndexOf(marker);
  const rest =
    index >= 0 ? normalized.slice(index + marker.length) : normalized;
  const parts = rest.split('/');
  return rest.startsWith('@')
    ? `${parts[0]}/${parts[1] ?? ''}`
    : (parts[0] ?? '');
}

async function readFirst(root: string, candidates: string[]) {
  for (const relative of candidates) {
    try {
      const content = await webIdeRead(joinPath(root, relative));
      if (typeof content === 'string' && content.trim()) {
        return { relative, content };
      }
    } catch {
      // 文件不存在或读不了就试下一个候选路径
    }
  }
  return null;
}

/** 幂等地把当前项目里 Vue 相关的 .d.ts 注入 TS worker；找不到就静默跳过 */
export async function loadProjectTypes(root: string): Promise<void> {
  if (!root) return;
  await Promise.all(
    TYPE_PACKAGES.map(async (pkg) => {
      const key = `${root}|${pkg.virtualPath}`;
      if (attempted.has(key)) return;
      attempted.add(key);
      const found = await readFirst(root, pkg.candidates);
      if (!found) return;
      // 裸包名（import 'vue'）走 node_modules/<pkg>/index.d.ts，不读 package.json 之外的深层路径
      const pkgName = packageNameFromRelative(found.relative);
      if (!pkgName) return;
      const entry = joinPath(
        joinPath(joinPath(root, 'node_modules'), pkgName),
        'index.d.ts',
      );
      addExtraLibBoth(found.content, diskVirtualPath(entry));
    }),
  );
  // 内置 React 类型也要落到项目根目录下的 node_modules 才能被 worker 解析到
  for (const [content, relativePath] of IDE_EXTRA_LIBS) {
    addExtraLibBoth(content, diskVirtualPath(joinPath(root, relativePath)));
  }
}

function addExtraLibBoth(content: string, virtualPath: string) {
  monaco.typescript.typescriptDefaults.addExtraLib(content, virtualPath);
  monaco.typescript.javascriptDefaults.addExtraLib(content, virtualPath);
}

// ---- 第三方依赖类型（element-plus / antd / vant …） ----

/** 单个包允许注入的预算（后端单包最多给 4.5MB；element-plus 闭包约 2.1MB） */
const PACKAGE_TYPE_BUDGET = 3 * 1024 * 1024;

const packageTasks = new Map<string, Promise<number>>();
const loadedPackages = new Set<string>();

/** 该包的类型是否已经注入 TS worker（用于避免 import 补全与 worker 补全重复） */
export function hasLoadedTypePackage(name: string): boolean {
  return loadedPackages.has(name);
}

/** 读取并注入一个依赖包的全部类型声明，返回占用预算（字符数） */
export function ensurePackageTypes(pkg: WebIdePackage): Promise<number> {
  const existing = packageTasks.get(pkg.dir);
  if (existing) return existing;
  const task = (async () => {
    let files: WebIdeTypeFile[];
    try {
      files = await webIdePackageTypes(pkg.dir, pkg.types);
    } catch {
      return 0;
    }
    if (!Array.isArray(files) || !files.length) return 0;
    // 既没有 package.json 里的 types 入口、也没有 index.d.ts 的纯 JS 包不给类型
    const hasEntry = Boolean(
      pkg.types &&
      files.some((file) => file.path === pkg.types) &&
      files.some((file) => file.path === 'package.json'),
    );
    const index = files.find(
      (file) => file.path === 'index.d.ts' || file.path.endsWith('/index.d.ts'),
    );
    if (!hasEntry && !index) return 0;

    let used = 0;
    for (const file of files) {
      if (used + file.content.length > PACKAGE_TYPE_BUDGET) break;
      addExtraLibBoth(file.content, packageVirtualPath(pkg.dir, file.path));
      used += file.content.length;
    }
    // package.json 里 types 指向的入口如果没有被收录进来（极端情况），退一步再以 index.d.ts 挂一份
    if (pkg.types && !hasEntry) {
      const entryContent = files.find((file) => file.path === pkg.types);
      if (entryContent) {
        addExtraLibBoth(
          entryContent.content,
          packageVirtualPath(pkg.dir, 'index.d.ts'),
        );
      }
    }
    if (used > 0) loadedPackages.add(pkg.name);
    return used;
  })();
  packageTasks.set(pkg.dir, task);
  void task.then((used) => {
    if (used === 0) packageTasks.delete(pkg.dir);
  });
  return task;
}

/** 导入补全遇到依赖包（尤其 devDependencies / 未列进 package.json 的包）时按需注入 */
const dependencyReady = new Map<string, Promise<boolean>>();

export function ensureDependencyTypes(
  root: string,
  name: string,
): Promise<boolean> {
  if (!root || !name) return Promise.resolve(false);
  const dir = joinPath(joinPath(root, 'node_modules'), name);
  const existing = dependencyReady.get(dir);
  if (existing) return existing;
  const task = (async () => {
    let types: string | null = null;
    try {
      const text = await webIdeRead(joinPath(dir, 'package.json'));
      if (typeof text !== 'string' || !text.trim()) return false;
      const parsed = JSON.parse(text) as { types?: unknown; typings?: unknown };
      const raw =
        typeof parsed.types === 'string'
          ? parsed.types
          : typeof parsed.typings === 'string'
            ? parsed.typings
            : null;
      types = raw ? raw.trim().replace(/^\.\//, '') : null;
    } catch {
      return false;
    }
    const used = await ensurePackageTypes({ name, dir, types });
    return used > 0;
  })();
  dependencyReady.set(dir, task);
  void task.then((ok) => {
    if (!ok && dependencyReady.get(dir) === task) dependencyReady.delete(dir);
  });
  return task;
}
