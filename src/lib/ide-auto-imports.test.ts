import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  tsAddExtraLib: vi.fn(),
  jsAddExtraLib: vi.fn(),
  ensureDependencyTypes: vi.fn(() => Promise.resolve(true)),
  refreshIdeVueDiagnostics: vi.fn(),
  webIdeRead: vi.fn(),
}));
const {
  tsAddExtraLib,
  jsAddExtraLib,
  ensureDependencyTypes,
  refreshIdeVueDiagnostics,
  webIdeRead,
} = h;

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
vi.mock('./ide-vue-script', () => ({
  refreshIdeVueDiagnostics: h.refreshIdeVueDiagnostics,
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
    refreshIdeVueDiagnostics.mockClear();
    webIdeRead.mockReset();
  });

  it('loads generated auto-imports.d.ts into both TS and JS workers', async () => {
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
    await loadProjectAutoImports('/repo-dts');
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
    expect(refreshIdeVueDiagnostics).toHaveBeenCalled();
    expect([...getAutoImportedGlobals('/repo-dts')]).toEqual([
      'ref',
      'useRouter',
      'ElMessage',
    ]);
  });

  it('falls back to builtin Vue globals when vite config enables AutoImport', async () => {
    mockFiles({
      '/vite.config.ts':
        "import AutoImport from 'unplugin-auto-import/vite'\nexport default { plugins: [AutoImport({ imports: ['vue'] })] }\n",
    });
    await loadProjectAutoImports('/repo-fallback');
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
    expect(refreshIdeVueDiagnostics).toHaveBeenCalled();
  });

  it('does nothing for projects without auto-import config or d.ts', async () => {
    mockFiles({
      '/vite.config.ts':
        "import vue from '@vitejs/plugin-vue'\nexport default { plugins: [vue()] }\n",
    });
    await loadProjectAutoImports('/repo-plain');
    expect(tsAddExtraLib).not.toHaveBeenCalled();
    expect(jsAddExtraLib).not.toHaveBeenCalled();
    expect(ensureDependencyTypes).not.toHaveBeenCalled();
    expect(refreshIdeVueDiagnostics).not.toHaveBeenCalled();
    expect(getAutoImportedGlobals('/repo-plain').size).toBe(0);
  });

  it('loads each project root only once', async () => {
    mockFiles({ '/auto-imports.d.ts': 'declare global { const ref: any }\n' });
    await loadProjectAutoImports('/repo-once');
    await loadProjectAutoImports('/repo-once');
    expect(tsAddExtraLib).toHaveBeenCalledTimes(1);
  });
});
