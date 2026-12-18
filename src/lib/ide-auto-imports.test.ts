import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  tsAddExtraLib: vi.fn((_content: string, _path?: string) => ({
    dispose: vi.fn(),
  })),
  jsAddExtraLib: vi.fn((_content: string, _path?: string) => ({
    dispose: vi.fn(),
  })),
  ensureDependencyTypes: vi.fn(() => Promise.resolve(true)),
  webIdeRead: vi.fn(),
}));
const { tsAddExtraLib, jsAddExtraLib, ensureDependencyTypes, webIdeRead } = h;

vi.mock('monaco-editor', () => ({
  typescript: {
    typescriptDefaults: { addExtraLib: h.tsAddExtraLib },
    javascriptDefaults: { addExtraLib: h.jsAddExtraLib },
  },
  Uri: {
    file: (path: string) => ({ toString: () => `file://${path}` }),
  },
}));
vi.mock('@/services/cmds', () => ({ webIdeRead: h.webIdeRead }));
vi.mock('./ide-project-types', () => ({
  ensureDependencyTypes: h.ensureDependencyTypes,
}));

import {
  buildVueAutoImportFallback,
  extractAutoImportGlobalNames,
  filterAutoImportDiagnostics,
  getAutoImportedGlobals,
  hasAutoImportPluginConfig,
  loadProjectAutoImports,
  VUE_AUTO_IMPORT_GLOBALS,
} from './ide-auto-imports';

function mockFiles(files: Record<string, string>) {
  webIdeRead.mockImplementation(async (path: string) => {
    for (const [suffix, content] of Object.entries(files)) {
      if (path.endsWith(suffix)) return content;
    }
    throw new Error('ENOENT');
  });
}

describe('auto import helpers', () => {
  it('detects unplugin-auto-import in vite config', () => {
    expect(
      hasAutoImportPluginConfig(
        "import AutoImport from 'unplugin-auto-import/vite'\nexport default { plugins: [AutoImport({ imports: ['vue'] })] }",
      ),
    ).toBe(true);
    expect(
      hasAutoImportPluginConfig(
        'export default { plugins: [vue(), AutoImport({})] }',
      ),
    ).toBe(true);
    expect(
      hasAutoImportPluginConfig(
        "import vue from '@vitejs/plugin-vue'\nexport default { plugins: [vue()] }",
      ),
    ).toBe(false);
    expect(
      hasAutoImportPluginConfig(
        "// import AutoImport from 'unplugin-auto-import/vite'\n/* AutoImport({}) */\nexport default { plugins: [vue()] }",
      ),
    ).toBe(false);
  });

  it('fallback declares common Vue 3 / router / pinia globals', () => {
    const fallback = buildVueAutoImportFallback();
    for (const name of [
      'ref',
      'computed',
      'watch',
      'nextTick',
      'onMounted',
      'useRouter',
      'defineStore',
    ]) {
      expect(VUE_AUTO_IMPORT_GLOBALS).toContain(name);
      expect(fallback).toContain(`declare const ${name}: any;`);
    }
    expect(fallback).not.toContain('declare const undefined:');
  });

  it('extracts declared global names from auto-imports.d.ts', () => {
    const names = extractAutoImportGlobalNames(
      [
        'export {}',
        'declare global {',
        "  const ref: typeof import('vue')['ref'];",
        '  function useRouter(): { go: () => void };',
        '  class ElMessageBox {}',
        '}',
        'export const notGlobal = 1;',
      ].join('\n'),
    );
    expect([...names]).toEqual(['ref', 'useRouter', 'ElMessageBox']);
    expect(names.has('notGlobal')).toBe(false);
    // 多个 declare global 块都要识别
    const multi = extractAutoImportGlobalNames(
      [
        'declare global {',
        '  const ref: any;',
        '}',
        'declare global {',
        '  const computed: any;',
        '}',
      ].join('\n'),
    );
    expect([...multi]).toEqual(['ref', 'computed']);
  });

  it('filters 2304 diagnostics for auto-imported globals only', () => {
    const globals = new Set(['ref', 'computed']);
    const publish = (diagnostics: unknown[]) =>
      JSON.stringify({
        jsonrpc: '2.0',
        method: 'textDocument/publishDiagnostics',
        params: { uri: 'file:///a.ts', diagnostics },
      });
    const diagnostics = [
      { code: 2304, message: "Cannot find name 'ref'." },
      {
        code: 2552,
        message: "Cannot find name 'computed'. Did you mean 'computed2'?",
      },
      { code: 2304, message: "Cannot find name 'missingGlobal'." },
      {
        code: 2322,
        message: "Type 'string' is not assignable to type 'number'.",
      },
    ];
    const filtered = JSON.parse(
      filterAutoImportDiagnostics(publish(diagnostics), globals),
    );
    expect(filtered.params.diagnostics).toHaveLength(2);
    expect(
      filtered.params.diagnostics.map((d: { code: number }) => d.code),
    ).toEqual([2304, 2322]);
    expect(filtered.params.diagnostics[0].message).toContain('missingGlobal');
    // 无关消息 / 空全局集合原样返回
    const other = JSON.stringify({
      method: 'textDocument/publishDiagnostics',
      params: { diagnostics },
    });
    expect(filterAutoImportDiagnostics(other, new Set())).toBe(other);
    const hover = JSON.stringify({
      method: 'textDocument/hover',
      params: { diagnostics },
    });
    expect(filterAutoImportDiagnostics(hover, globals)).toBe(hover);
  });
});

describe('loadProjectAutoImports', () => {
  beforeEach(() => {
    tsAddExtraLib.mockClear();
    jsAddExtraLib.mockClear();
    ensureDependencyTypes.mockClear();
    webIdeRead.mockReset();
  });

  it('loads generated auto-imports.d.ts into both TS and JS workers', async () => {
    const refresh = vi.fn();
    const dts = [
      'export {}',
      'declare global {',
      "  const ref: typeof import('vue')['ref']",
      "  const useRouter: typeof import('vue-router')['useRouter']",
      "  const ElMessage: typeof import('element-plus')['ElMessage']",
      '}',
      '',
    ].join('\n');
    mockFiles({ '/auto-imports.d.ts': dts });
    await loadProjectAutoImports('/repo-dts', refresh);
    // 只挂一份 auto-imports.d.ts，不再读 vite 配置
    expect(webIdeRead).toHaveBeenCalledTimes(1);
    expect(tsAddExtraLib).toHaveBeenCalledWith(
      dts,
      'file:///repo-dts/auto-imports.d.ts',
    );
    expect(jsAddExtraLib).toHaveBeenCalledWith(
      dts,
      'file:///repo-dts/auto-imports.d.ts',
    );
    expect(ensureDependencyTypes).toHaveBeenCalledWith('/repo-dts', 'vue');
    expect(ensureDependencyTypes).toHaveBeenCalledWith(
      '/repo-dts',
      'vue-router',
    );
    expect(ensureDependencyTypes).toHaveBeenCalledWith(
      '/repo-dts',
      'element-plus',
    );
    expect(refresh).toHaveBeenCalled();
    expect([...getAutoImportedGlobals('/repo-dts')]).toEqual([
      'ref',
      'useRouter',
      'ElMessage',
    ]);
    // 依赖包类型异步注入完成后会再次刷新 Vue 诊断
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(refresh.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('falls back to builtin Vue globals when vite config enables AutoImport', async () => {
    const refresh = vi.fn();
    mockFiles({
      '/vite.config.ts':
        "import AutoImport from 'unplugin-auto-import/vite'\nexport default { plugins: [AutoImport({ imports: ['vue'] })] }\n",
    });
    await loadProjectAutoImports('/repo-fallback', refresh);
    expect(tsAddExtraLib).toHaveBeenCalledTimes(1);
    const [content, virtualPath] = tsAddExtraLib.mock.calls[0]!;
    expect(virtualPath).toBe(
      'file:///repo-fallback/__nvmd_auto_imports__.d.ts',
    );
    expect(content).toContain('declare const ref: any;');
    expect(content).toContain('declare const onMounted: any;');
    expect(jsAddExtraLib).toHaveBeenCalledWith(
      content,
      'file:///repo-fallback/__nvmd_auto_imports__.d.ts',
    );
    expect(getAutoImportedGlobals('/repo-fallback').has('ref')).toBe(true);
    expect(refresh).toHaveBeenCalled();
  });

  it('does nothing for projects without auto-import config or d.ts', async () => {
    const refresh = vi.fn();
    mockFiles({
      '/vite.config.ts':
        "import vue from '@vitejs/plugin-vue'\nexport default { plugins: [vue()] }\n",
    });
    await loadProjectAutoImports('/repo-plain', refresh);
    expect(tsAddExtraLib).not.toHaveBeenCalled();
    expect(jsAddExtraLib).not.toHaveBeenCalled();
    expect(ensureDependencyTypes).not.toHaveBeenCalled();
    expect(getAutoImportedGlobals('/repo-plain').size).toBe(0);
  });

  it('loads each project root only once', async () => {
    mockFiles({ '/auto-imports.d.ts': 'declare global { const ref: any }\n' });
    await loadProjectAutoImports('/repo-once');
    await loadProjectAutoImports('/repo-once');
    expect(tsAddExtraLib).toHaveBeenCalledTimes(1);
  });

  it('disposes previous project libs and re-applies cache on revisit', async () => {
    mockFiles({ '/auto-imports.d.ts': 'declare global { const ref: any }\n' });
    const refreshA = vi.fn();
    await loadProjectAutoImports('/repo-switch-a', refreshA);
    const handleA = tsAddExtraLib.mock.results[0]!.value as {
      dispose: ReturnType<typeof vi.fn>;
    };
    expect(handleA.dispose).not.toHaveBeenCalled();
    await loadProjectAutoImports('/repo-switch-b');
    expect(handleA.dispose).toHaveBeenCalledTimes(1);
    expect(tsAddExtraLib).toHaveBeenCalledTimes(2);
    // 切回 A：命中缓存不重新读盘，重新挂载 extraLib
    webIdeRead.mockClear();
    await loadProjectAutoImports('/repo-switch-a', refreshA);
    expect(webIdeRead).not.toHaveBeenCalled();
    expect(tsAddExtraLib).toHaveBeenCalledTimes(3);
    expect(refreshA).toHaveBeenCalled();
    const handleA2 = tsAddExtraLib.mock.results[2]!.value as {
      dispose: ReturnType<typeof vi.fn>;
    };
    // 切到没有自动导入配置的项目时也要清掉上一个项目的声明
    mockFiles({
      '/vite.config.ts':
        "import vue from '@vitejs/plugin-vue'\nexport default { plugins: [vue()] }\n",
    });
    await loadProjectAutoImports('/repo-switch-plain');
    expect(handleA2.dispose).toHaveBeenCalledTimes(1);
  });

  it('does not apply stale results when project switched during load', async () => {
    let resolveSlow: (value: string) => void = () => {};
    webIdeRead.mockImplementation((path: string) => {
      if (path.startsWith('/repo-race-a/')) {
        return new Promise<string>((resolve) => {
          resolveSlow = resolve;
        });
      }
      if (path === '/repo-race-b/auto-imports.d.ts') {
        return Promise.resolve(
          "declare global { const computed: typeof import('vue')['computed'] }\n",
        );
      }
      return Promise.reject(new Error('ENOENT'));
    });
    const loadA = loadProjectAutoImports('/repo-race-a');
    await loadProjectAutoImports('/repo-race-b');
    resolveSlow("declare global { const ref: typeof import('vue')['ref'] }\n");
    await loadA;
    // 当前仍是 B，A 的声明不应挂到 worker，但 A 的 globals 仍被记录供其 LSP 过滤
    expect(tsAddExtraLib).toHaveBeenCalledTimes(1);
    expect(tsAddExtraLib.mock.calls[0]![1]).toBe(
      'file:///repo-race-b/auto-imports.d.ts',
    );
    expect(getAutoImportedGlobals('/repo-race-a').has('ref')).toBe(true);
  });
});
