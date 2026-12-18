/**
 * 插件（内置能力）开关：Emmet / Tailwind / 代码片段 / Vue 补全 / Element Plus / Ant Design Vue /
 * Vant / React 补全 / ESLint / Prettier / LSP。只存开关偏好，实际注册 / 注销由各能力模块与工作区负责。
 */
export type IdePluginId =
  | 'snippets'
  | 'emmet'
  | 'tailwind'
  | 'vue'
  | 'element-plus'
  | 'ant-design-vue'
  | 'vant'
  | 'react'
  | 'eslint'
  | 'format'
  | 'error-lens'
  | 'better-comments'
  | 'indent-rainbow'
  | 'path-intellisense'
  | 'auto-tag'
  | 'gitlens'
  | 'import-completion'
  | 'lsp';

export type IdePluginPrefs = Record<IdePluginId, boolean>;

export const IDE_PLUGINS_KEY = 'nvmd.ide.plugins.v1';

export const IDE_PLUGIN_IDS: readonly IdePluginId[] = [
  'snippets',
  'emmet',
  'tailwind',
  'vue',
  'element-plus',
  'ant-design-vue',
  'vant',
  'react',
  'eslint',
  'format',
  'error-lens',
  'better-comments',
  'indent-rainbow',
  'path-intellisense',
  'auto-tag',
  'gitlens',
  'import-completion',
  'lsp',
];

export const DEFAULT_IDE_PLUGIN_PREFS: Readonly<IdePluginPrefs> = {
  snippets: true,
  emmet: true,
  tailwind: true,
  vue: true,
  'element-plus': true,
  'ant-design-vue': true,
  vant: true,
  react: true,
  eslint: true,
  format: true,
  'error-lens': true,
  'better-comments': true,
  'indent-rainbow': true,
  'path-intellisense': true,
  'auto-tag': true,
  gitlens: true,
  'import-completion': true,
  lsp: true,
};

export function normalizePluginPrefs(raw: unknown): IdePluginPrefs {
  const source =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const next = { ...DEFAULT_IDE_PLUGIN_PREFS };
  for (const id of IDE_PLUGIN_IDS) {
    if (typeof source[id] === 'boolean') next[id] = source[id];
  }
  return next;
}

export function readPluginPrefs(): IdePluginPrefs {
  try {
    const raw = window.localStorage.getItem(IDE_PLUGINS_KEY);
    if (raw) return normalizePluginPrefs(JSON.parse(raw) as unknown);
  } catch {
    // 坏数据 / 隐私模式回退默认
  }
  return { ...DEFAULT_IDE_PLUGIN_PREFS };
}

export function writePluginPrefs(prefs: IdePluginPrefs) {
  try {
    window.localStorage.setItem(IDE_PLUGINS_KEY, JSON.stringify(prefs));
  } catch {
    // 隐私模式忽略
  }
}

export function isDefaultPluginPrefs(prefs: IdePluginPrefs): boolean {
  return IDE_PLUGIN_IDS.every(
    (id) => prefs[id] === DEFAULT_IDE_PLUGIN_PREFS[id],
  );
}
