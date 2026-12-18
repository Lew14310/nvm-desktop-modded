/**
 * 网页 IDE 语言服务（typescript-language-server）的初始化参数。
 * 独立成无依赖模块，便于单测且不牵连 monaco-languageclient 的 DOM 侧副作用。
 */

/** tsserver 堆内存上限（MB），避免大项目无限占用内存（写入 --max-old-space-size） */
const TS_SERVER_MAX_MEMORY = 1024;

/** 不参与 tsserver 自动导入索引的目录，减少打开项目时的全量扫描 */
const TS_AUTO_IMPORT_EXCLUDE_PATTERNS = [
  '**/node_modules/**',
  '**/dist/**',
  '**/build/**',
  '**/.next/**',
  '**/.nuxt/**',
  '**/.output/**',
  '**/coverage/**',
  '**/.git/**',
];

/** 语言服务初始化参数：限制 tsserver 内存、关闭 @types 自动获取、排除构建与依赖目录 */
export function buildLspInitializationOptions(
  tsserverPath?: string,
): Record<string, unknown> {
  const options: Record<string, unknown> = {
    hostInfo: 'nvmd-web-ide',
    maxTsServerMemory: TS_SERVER_MAX_MEMORY,
    disableAutomaticTypingAcquisition: true,
    preferences: {
      autoImportFileExcludePatterns: [...TS_AUTO_IMPORT_EXCLUDE_PATTERNS],
      // 不扫描整个项目导出做自动导入补全（大项目里 CPU 很高）；包成员补全由 Import 插件负责
      includeCompletionsForModuleExports: false,
    },
  };
  // 语言服务器需要一份经典 tsserver（TS7 原生包没有 lib/tsserver.js），由后端定位后经初始化参数传入。
  // useSyntaxServer: 'never' 关掉独立的语法 tsserver，每个窗口只起一个 node 子进程，少占一份 CPU/内存。
  options.tsserver = {
    useSyntaxServer: 'never',
    ...(tsserverPath ? { path: tsserverPath } : {}),
  };
  return options;
}
