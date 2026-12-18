import { describe, expect, it } from 'vitest';

import { buildLspInitializationOptions } from './ide-lsp-options';

describe('LSP 初始化参数', () => {
  it('限制 tsserver 内存并关闭 @types 自动获取', () => {
    const options = buildLspInitializationOptions('/app/tsserver.js');
    expect(options.hostInfo).toBe('nvmd-web-ide');
    expect(options.maxTsServerMemory).toBe(1024);
    expect(options.disableAutomaticTypingAcquisition).toBe(true);
    expect(options.tsserver).toEqual({
      path: '/app/tsserver.js',
      useSyntaxServer: 'never',
    });
  });

  it('排除依赖与构建目录的自动导入索引', () => {
    const options = buildLspInitializationOptions();
    expect(options.tsserver).toEqual({ useSyntaxServer: 'never' });
    const preferences = options.preferences as {
      autoImportFileExcludePatterns: string[];
      includeCompletionsForModuleExports: boolean;
    };
    expect(preferences.includeCompletionsForModuleExports).toBe(false);
    expect(preferences.autoImportFileExcludePatterns).toEqual(
      expect.arrayContaining([
        '**/node_modules/**',
        '**/dist/**',
        '**/build/**',
        '**/.next/**',
        '**/.nuxt/**',
        '**/.output/**',
        '**/coverage/**',
        '**/.git/**',
      ]),
    );
  });
});
