/**
 * 依赖导入补全（Import completion）插件：
 * - `import ... from '...'` / `import '...'` / `require('...')` 的字符串里补全 package.json 声明的依赖包名；
 * - `import { ... } from 'pkg'` 的大括号里补全该包导出的成员名：
 *   已安装时从 node_modules 的 `.d.ts` 导出图解析（如 Vant 4 的 500+ 导出），
 *   没安装或解析不到时对常用库（Vant）使用内置兜底列表；
 * - `.vue` 只在 `<script>` 区块生效；`.ts/.tsx` 在语言服务可用且包已安装时让位给 LSP / TS worker，
 *   避免同一条补全出现两份。
 */
import * as monaco from 'monaco-editor';

import {
  webIdePackageTypes,
  webIdePackages,
  webIdeRead,
  type WebIdePackage,
} from '@/services/cmds';

import {
  findModuleSpecifierContext,
  findNamedImportContext,
  parsePackageDependencies,
  parsePackageExports,
  type PackageDependency,
  type PackageExport,
} from './ide-import-context';
import { isIdeLspConnected } from './ide-lsp';
import { hasLoadedTypePackage } from './ide-project-types';
import {
  disposeIdeProviderSlot,
  trackIdeProviderSlot,
} from './ide-provider-registry';
import { getIdeWorkspaceRoot } from './ide-workspace-context';
import { joinPath } from './web-ide';
import { vueBlockAt } from './vue-sfc-context';

const LANGUAGES = [
  'javascript',
  'typescript',
  'javascriptreact',
  'typescriptreact',
  'vue',
];

/** 未安装 node_modules 时 Vant 4 的常用顶层导出（组件 + Toast / Dialog / Notify 等 API） */
const VANT_FALLBACK_EXPORTS = [
  'ActionBar',
  'ActionBarButton',
  'ActionBarIcon',
  'ActionSheet',
  'AddressEdit',
  'AddressList',
  'Area',
  'BackTop',
  'Badge',
  'Barrage',
  'Button',
  'Calendar',
  'Card',
  'Cascader',
  'Cell',
  'CellGroup',
  'Checkbox',
  'CheckboxGroup',
  'Circle',
  'Col',
  'Collapse',
  'CollapseItem',
  'ConfigProvider',
  'ContactCard',
  'ContactEdit',
  'ContactList',
  'CountDown',
  'Coupon',
  'CouponCell',
  'CouponList',
  'DatePicker',
  'showDialog',
  'closeDialog',
  'showConfirmDialog',
  'setDialogDefaultOptions',
  'resetDialogDefaultOptions',
  'Dialog',
  'Divider',
  'DropdownItem',
  'DropdownMenu',
  'Empty',
  'Field',
  'FloatingBubble',
  'FloatingPanel',
  'Form',
  'Grid',
  'GridItem',
  'Highlight',
  'Icon',
  'Image',
  'showImagePreview',
  'ImagePreview',
  'IndexAnchor',
  'IndexBar',
  'Lazyload',
  'List',
  'Loading',
  'Locale',
  'NavBar',
  'NoticeBar',
  'showNotify',
  'closeNotify',
  'setNotifyDefaultOptions',
  'resetNotifyDefaultOptions',
  'Notify',
  'NumberKeyboard',
  'Overlay',
  'Pagination',
  'PasswordInput',
  'Picker',
  'PickerGroup',
  'Popover',
  'Popup',
  'Progress',
  'PullRefresh',
  'Radio',
  'RadioGroup',
  'Rate',
  'RollingText',
  'Row',
  'Search',
  'ShareSheet',
  'Sidebar',
  'SidebarItem',
  'Signature',
  'Skeleton',
  'SkeletonAvatar',
  'SkeletonImage',
  'SkeletonParagraph',
  'SkeletonTitle',
  'Slider',
  'Space',
  'Step',
  'Stepper',
  'Steps',
  'Sticky',
  'SubmitBar',
  'Swipe',
  'SwipeCell',
  'SwipeItem',
  'Switch',
  'Tab',
  'Tabbar',
  'TabbarItem',
  'Tabs',
  'Tag',
  'TextEllipsis',
  'TimePicker',
  'showToast',
  'closeToast',
  'showFailToast',
  'showLoadingToast',
  'showSuccessToast',
  'allowMultipleToast',
  'setToastDefaultOptions',
  'resetToastDefaultOptions',
  'Toast',
  'TreeSelect',
  'Uploader',
  'Watermark',
  'install',
  'version',
];

const FALLBACK_EXPORTS: Record<string, string[]> = {
  vant: VANT_FALLBACK_EXPORTS,
};

type ProjectInfo = {
  deps: PackageDependency[];
  packages: Map<string, WebIdePackage>;
};

type CachedProject = {
  at: number;
  promise: Promise<ProjectInfo>;
};

const PROJECT_CACHE_TTL = 15_000;
const projectCache = new Map<string, CachedProject>();
const exportsCache = new Map<string, Promise<PackageExport[]>>();

function fallbackExports(packageName: string): PackageExport[] {
  const list = FALLBACK_EXPORTS[packageName];
  if (!list) return [];
  return list.map((name) => ({
    name,
    kind: /^[a-z]/.test(name) ? 'function' : 'value',
  }));
}

function loadProjectInfo(root: string): Promise<ProjectInfo> {
  const cached = projectCache.get(root);
  if (cached && Date.now() - cached.at < PROJECT_CACHE_TTL)
    return cached.promise;
  const promise = (async () => {
    let deps: PackageDependency[] = [];
    try {
      const text = await webIdeRead(joinPath(root, 'package.json'));
      deps = parsePackageDependencies(text);
    } catch {
      // 没有 package.json 时只靠 node_modules 列表
    }
    let packages = new Map<string, WebIdePackage>();
    try {
      const list = await webIdePackages(root);
      if (Array.isArray(list)) {
        packages = new Map(list.map((item) => [item.name, item]));
      }
    } catch {
      // 没有 node_modules 时只靠 package.json 依赖名与内置兜底
    }
    return { deps, packages };
  })();
  const entry: CachedProject = { at: Date.now(), promise };
  projectCache.set(root, entry);
  void promise.catch(() => {
    if (projectCache.get(root) === entry) projectCache.delete(root);
  });
  return promise;
}

function resolvePackageExports(
  info: ProjectInfo,
  packageName: string,
): Promise<PackageExport[]> {
  const pkg = info.packages.get(packageName);
  if (!pkg) return Promise.resolve(fallbackExports(packageName));
  const key = `${pkg.dir}|${pkg.types ?? ''}`;
  const cached = exportsCache.get(key);
  if (cached) return cached;
  const task = (async () => {
    try {
      const files = await webIdePackageTypes(pkg.dir, pkg.types ?? '');
      const entry = (pkg.types ?? '').replace(/^\.?\//, '') || 'index.d.ts';
      const parsed = parsePackageExports(files ?? [], entry);
      if (parsed.length) return parsed;
    } catch {
      // 类型文件读取失败时回退内置列表
    }
    return fallbackExports(packageName);
  })();
  exportsCache.set(key, task);
  void task.catch(() => {
    if (exportsCache.get(key) === task) exportsCache.delete(key);
  });
  return task;
}

/** 已由 LSP / 内置 TS worker 覆盖时返回 true，避免同一包名/成员出现两条补全 */
function shouldDeferToExistingEngine(
  info: ProjectInfo,
  packageName: string,
  language: string,
): boolean {
  if (language === 'vue') return false;
  if (isIdeLspConnected()) return info.packages.has(packageName);
  return hasLoadedTypePackage(packageName);
}

function exportKindLabel(kind: PackageExport['kind']): string {
  if (kind === 'type') return 'type';
  if (kind === 'function') return 'function';
  return 'value';
}

async function provideImportCompletion(
  model: monaco.editor.ITextModel,
  position: monaco.Position,
): Promise<monaco.languages.CompletionList> {
  const empty: monaco.languages.CompletionList = { suggestions: [] };
  const root = getIdeWorkspaceRoot();
  if (!root) return empty;
  const language = model.getLanguageId();
  const text = model.getValue();
  const offset = model.getOffsetAt(position);
  if (language === 'vue' && vueBlockAt(text, offset) !== 'script') {
    return empty;
  }

  const named = findNamedImportContext(text, offset);
  if (named) {
    const info = await loadProjectInfo(root);
    if (shouldDeferToExistingEngine(info, named.packageName, language)) {
      return empty;
    }
    const exports = await resolvePackageExports(info, named.packageName);
    if (!exports.length) return empty;
    const start = model.getPositionAt(named.wordStart);
    const end = model.getPositionAt(named.wordEnd);
    const range = new monaco.Range(
      start.lineNumber,
      start.column,
      end.lineNumber,
      end.column,
    );
    const K = monaco.languages.CompletionItemKind;
    const suggestions: monaco.languages.CompletionItem[] = [];
    for (const item of exports) {
      if (named.existing.has(item.name)) continue;
      let kind = K.Constant;
      if (item.kind === 'function') kind = K.Function;
      else if (item.kind === 'type') kind = K.Interface;
      suggestions.push({
        label: { label: item.name, description: named.packageName },
        kind,
        detail: `${named.packageName} · ${exportKindLabel(item.kind)}`,
        insertText: item.name,
        filterText: item.name,
        sortText: `${item.kind === 'type' ? '2' : '1'}_${item.name.toLowerCase()}`,
        range,
      });
    }
    return { suggestions };
  }

  const specifier = findModuleSpecifierContext(text, offset);
  if (!specifier) return empty;
  // TS/JS 文件由 tsserver 直接读取 package.json 与 node_modules 给出模块路径补全
  if (language !== 'vue' && isIdeLspConnected()) return empty;
  const info = await loadProjectInfo(root);
  const items: PackageDependency[] = info.deps.length
    ? info.deps
    : [...info.packages.values()].map((pkg) => ({
        name: pkg.name,
        version: '',
        dev: false,
      }));
  const lower = specifier.typed.toLowerCase();
  const start = model.getPositionAt(offset - specifier.typed.length);
  const range = new monaco.Range(
    start.lineNumber,
    start.column,
    position.lineNumber,
    position.column,
  );
  const suggestions: monaco.languages.CompletionItem[] = [];
  const seen = new Set<string>();
  for (const dep of items) {
    if (seen.has(dep.name)) continue;
    seen.add(dep.name);
    if (lower && !dep.name.toLowerCase().startsWith(lower)) continue;
    const description = dep.version
      ? `${dep.version}${dep.dev ? ' · dev' : ''}`
      : dep.dev
        ? 'devDependencies'
        : undefined;
    suggestions.push({
      label: description
        ? { label: dep.name, description }
        : { label: dep.name },
      kind: monaco.languages.CompletionItemKind.Module,
      detail: dep.version || undefined,
      insertText: dep.name,
      filterText: dep.name,
      sortText: `${dep.dev ? '2' : '1'}_${dep.name.toLowerCase()}`,
      range,
    });
  }
  return { suggestions };
}

const IMPORT_COMPLETION_SLOT = 'completion:import';
const disposables: monaco.IDisposable[] = [];
let installed = false;

export function isIdeImportCompletionActive(): boolean {
  return installed;
}

export function installIdeImportCompletion() {
  if (disposables.length) return;
  installed = true;
  for (const language of LANGUAGES) {
    disposables.push(
      monaco.languages.registerCompletionItemProvider(language, {
        triggerCharacters: ["'", '"', '`', '/', '{', ',', ' ', '@'],
        provideCompletionItems(model, position) {
          return provideImportCompletion(model, position);
        },
      }),
    );
  }
  trackIdeProviderSlot(IMPORT_COMPLETION_SLOT, disposables);
}

export function uninstallIdeImportCompletion() {
  disposeIdeProviderSlot(IMPORT_COMPLETION_SLOT);
  disposables.length = 0;
  installed = false;
}
