/**
 * 自定义片段插件：上传 JSON / `.nvmd-plugin` / VS Code `.code-snippets` 后校验、
 * 持久化到 localStorage，并在启用时把片段注册进 Monaco 补全。
 *
 * Schema v2（推荐）：
 * {
 *   "schema": 2,
 *   "id": "publisher.my-snippets",
 *   "name": "我的片段",
 *   "version": "1.0.0",
 *   "author": "…",
 *   "description": "可选说明",
 *   "languages": ["javascript", "vue"],
 *   "contributes": {
 *     "snippets": {
 *       "items": [
 *         { "prefix": "clg", "body": "console.log($1);", "description": "打印日志" }
 *       ]
 *     }
 *   }
 * }
 *
 * 仍兼容：
 * - v1 扁平结构 `{ name, description, languages, snippets }`
 * - 根节点数组或 `{ plugins: [...] }` 批量导入
 * - VS Code `.code-snippets`（顶层 key → `{ scope, prefix, body, description }`）
 * - 片段级 `languages` 或 `scope`：只在这些语言里生效
 */
export const IDE_CUSTOM_PLUGINS_KEY = 'nvmd.ide.custom-plugins.v1';
export const IDE_CUSTOM_PLUGIN_SCHEMA = 2;
export const IDE_CUSTOM_PLUGINS_LIMIT = 20;
export const IDE_CUSTOM_SNIPPETS_PER_PLUGIN_LIMIT = 100;
/** 上传插件文件大小上限（1 MB），避免大文件 JSON.parse 卡住渲染进程 */
export const IDE_CUSTOM_PLUGIN_FILE_LIMIT = 1_000_000;
export const IDE_CUSTOM_DEFAULT_LANGUAGES = [
  'javascript',
  'typescript',
  'javascriptreact',
  'typescriptreact',
  'vue',
  'html',
  'css',
  'scss',
  'less',
];

export type IdeCustomSnippet = {
  prefix: string;
  body: string;
  description: string;
  /** 片段级限定语言；缺省表示跟随插件 languages */
  languages?: string[];
};

export type IdeCustomPlugin = {
  id: string;
  name: string;
  description: string;
  version: string;
  author: string;
  /** 清单里声明的稳定 id，用于同名/同 id 更新覆盖 */
  manifestId: string;
  languages: string[];
  snippets: IdeCustomSnippet[];
  enabled: boolean;
  importedAt: number;
};

export type IdeCustomPluginDraft = Pick<
  IdeCustomPlugin,
  'name' | 'description' | 'languages' | 'snippets'
> & {
  version?: string;
  author?: string;
  manifestId?: string;
};

export type IdeCustomPluginError =
  | 'json'
  | 'shape'
  | 'name'
  | 'snippets'
  | 'snippet'
  | 'languages'
  | 'limit';

export type ParseCustomPluginsResult =
  | { ok: true; plugins: IdeCustomPluginDraft[] }
  | { ok: false; error: IdeCustomPluginError };

export type CustomPluginParseOptions = {
  /** 上传文件名：VS Code `.code-snippets` 没有 name 字段时用它做插件名 */
  fileName?: string;
};

export type IdeCustomPrefixConflict = {
  prefix: string;
  /** 至少两个启用的插件共用该前缀 */
  plugins: { id: string; name: string }[];
};

const LANGUAGE_PATTERN = /^[A-Za-z0-9_+#.-]+$/;
const MANIFEST_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/;

type LanguageListResult =
  | { ok: true; languages: string[] | null }
  | { ok: false };

/** 解析语言列表：支持数组与 `a,b` 字符串（VS Code scope 写法）；空值视为未限定 */
function parseLanguageValue(
  raw: unknown,
  allowString: boolean,
): LanguageListResult {
  let parts: unknown[];
  if (typeof raw === 'string') {
    if (!allowString) return { ok: false };
    parts = raw.split(/[\s,]+/).filter((item) => item.length > 0);
  } else if (Array.isArray(raw)) {
    parts = raw;
  } else {
    return { ok: false };
  }
  const languages: string[] = [];
  for (const item of parts) {
    if (typeof item !== 'string') return { ok: false };
    const value = item.trim();
    if (!value) continue;
    if (!LANGUAGE_PATTERN.test(value)) return { ok: false };
    if (!languages.includes(value)) languages.push(value);
    if (languages.length > 24) return { ok: false };
  }
  return { ok: true, languages: languages.length ? languages : null };
}

type SnippetListResult =
  | { ok: true; snippets: IdeCustomSnippet[] }
  | { ok: false; error: IdeCustomPluginError };

/** 校验并归一化片段数组；`forcedLanguages` 用于语言映射表格式 */
function normalizeSnippetItems(
  raw: unknown,
  forcedLanguages?: string[],
): SnippetListResult {
  if (!Array.isArray(raw) || !raw.length) {
    return { ok: false, error: 'snippets' };
  }
  if (raw.length > IDE_CUSTOM_SNIPPETS_PER_PLUGIN_LIMIT) {
    return { ok: false, error: 'limit' };
  }
  const snippets: IdeCustomSnippet[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: 'snippet' };
    }
    const snippet = item as Record<string, unknown>;
    const rawPrefixes = Array.isArray(snippet.prefix)
      ? snippet.prefix
      : typeof snippet.prefix === 'string'
        ? [snippet.prefix]
        : Array.isArray(snippet.prefixes)
          ? snippet.prefixes
          : null;
    if (!rawPrefixes) return { ok: false, error: 'snippet' };
    const prefixes = rawPrefixes
      .filter((prefix): prefix is string => typeof prefix === 'string')
      .map((prefix) => prefix.trim())
      .filter((prefix) => prefix.length > 0 && prefix.length <= 40);
    if (!prefixes.length) return { ok: false, error: 'snippet' };

    let body = '';
    if (typeof snippet.body === 'string') {
      body = snippet.body;
    } else if (
      Array.isArray(snippet.body) &&
      snippet.body.every((line) => typeof line === 'string')
    ) {
      body = (snippet.body as string[]).join('\n');
    } else {
      return { ok: false, error: 'snippet' };
    }
    body = body.replace(/\r\n/g, '\n').slice(0, 4000);
    if (!body.trim()) return { ok: false, error: 'snippet' };

    let snippetLanguages: string[] | null = null;
    const languageRaw =
      snippet.languages !== undefined ? snippet.languages : snippet.scope;
    if (languageRaw !== undefined) {
      const parsed = parseLanguageValue(languageRaw, true);
      if (!parsed.ok) return { ok: false, error: 'languages' };
      snippetLanguages = parsed.languages;
    }
    if (!snippetLanguages && forcedLanguages?.length) {
      snippetLanguages = forcedLanguages;
    }

    const snippetDescription =
      typeof snippet.description === 'string'
        ? snippet.description.trim().slice(0, 120)
        : '';
    const languageKey = snippetLanguages
      ? [...snippetLanguages].sort().join(',')
      : '';
    for (const prefix of prefixes) {
      const key = `${prefix.toLowerCase()}\u0000${languageKey}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const normalized: IdeCustomSnippet = {
        prefix,
        body,
        description: snippetDescription,
      };
      if (snippetLanguages) normalized.languages = [...snippetLanguages];
      snippets.push(normalized);
    }
  }
  if (!snippets.length) return { ok: false, error: 'snippet' };
  return { ok: true, snippets };
}

type SnippetSourceResult =
  | {
      ok: true;
      raw: unknown;
      forcedLanguages?: string[];
      declaredLanguages?: unknown;
    }
  | { ok: false };

/** 提取 v2 `contributes.snippets` 或 v1 `snippets`：返回原始条目与语言限定 */
function extractSnippetSource(
  source: Record<string, unknown>,
): SnippetSourceResult {
  const contributes = source.contributes;
  if (contributes !== undefined) {
    if (
      !contributes ||
      typeof contributes !== 'object' ||
      Array.isArray(contributes)
    ) {
      return { ok: false };
    }
    const snippetsContribution = (contributes as Record<string, unknown>)
      .snippets;
    if (snippetsContribution === undefined) return { ok: false };
    if (Array.isArray(snippetsContribution)) {
      return { ok: true, raw: snippetsContribution };
    }
    if (!snippetsContribution || typeof snippetsContribution !== 'object') {
      return { ok: false };
    }
    const block = snippetsContribution as Record<string, unknown>;
    if (Array.isArray(block.items)) {
      return {
        ok: true,
        raw: block.items,
        declaredLanguages: block.languages,
      };
    }
    if (Array.isArray(block.snippets)) {
      return {
        ok: true,
        raw: block.snippets,
        declaredLanguages: block.languages,
      };
    }
    // 语言映射写法：{ "javascript": [...], "vue": [...] }
    const languages: string[] = [];
    const items: unknown[] = [];
    for (const [language, value] of Object.entries(block)) {
      if (language === 'languages') continue;
      if (!LANGUAGE_PATTERN.test(language) || !Array.isArray(value)) {
        return { ok: false };
      }
      languages.push(language);
      for (const item of value) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          return { ok: false };
        }
        items.push({
          ...(item as Record<string, unknown>),
          languages: [language],
        });
      }
    }
    if (!items.length) return { ok: false };
    return { ok: true, raw: items, forcedLanguages: languages };
  }
  return { ok: true, raw: source.snippets };
}

function pluginNameFromFile(fileName?: string): string {
  if (!fileName) return 'Snippets';
  const base = fileName.replace(/^.*[\\/]/, '');
  const stripped = base
    .replace(/\.code-snippets\.json$/i, '')
    .replace(/\.(json|nvmd-plugin|code-snippets)$/i, '')
    .trim()
    .slice(0, 60);
  return stripped || 'Snippets';
}

/** 校验单个插件对象（不生成本地 id / enabled / importedAt） */
export function validateCustomPlugin(
  raw: unknown,
):
  | { ok: true; plugin: IdeCustomPluginDraft }
  | { ok: false; error: IdeCustomPluginError } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'shape' };
  }
  const source = raw as Record<string, unknown>;
  if (typeof source.name !== 'string' || !source.name.trim()) {
    return { ok: false, error: 'name' };
  }
  const name = source.name.trim().slice(0, 60);
  const description =
    typeof source.description === 'string'
      ? source.description.trim().slice(0, 200)
      : '';
  const version =
    typeof source.version === 'string'
      ? source.version.trim().slice(0, 32)
      : '';
  let author = '';
  if (typeof source.author === 'string') {
    author = source.author.trim().slice(0, 40);
  } else if (
    source.author &&
    typeof source.author === 'object' &&
    typeof (source.author as { name?: unknown }).name === 'string'
  ) {
    author = (source.author as { name: string }).name.trim().slice(0, 40);
  }
  const manifestId =
    typeof source.id === 'string' && MANIFEST_ID_PATTERN.test(source.id.trim())
      ? source.id.trim()
      : '';

  const snippetSource = extractSnippetSource(source);
  if (!snippetSource.ok) return { ok: false, error: 'snippets' };
  const normalized = normalizeSnippetItems(
    snippetSource.raw,
    snippetSource.forcedLanguages,
  );
  if (!normalized.ok) return normalized;
  const { snippets } = normalized;

  let languages: string[] = [];
  const explicitLanguages =
    source.languages !== undefined
      ? source.languages
      : snippetSource.declaredLanguages;
  if (explicitLanguages !== undefined) {
    const parsed = parseLanguageValue(explicitLanguages, false);
    if (!parsed.ok || !parsed.languages) {
      return { ok: false, error: 'languages' };
    }
    languages = parsed.languages;
  } else {
    for (const snippet of snippets) {
      for (const language of snippet.languages ?? []) {
        if (!languages.includes(language)) languages.push(language);
      }
    }
  }
  if (!languages.length) {
    languages = snippetSource.forcedLanguages?.length
      ? [...snippetSource.forcedLanguages]
      : [...IDE_CUSTOM_DEFAULT_LANGUAGES];
  }
  if (snippetSource.forcedLanguages?.length) {
    for (const language of snippetSource.forcedLanguages) {
      if (!languages.includes(language)) languages.push(language);
    }
  }
  return {
    ok: true,
    plugin: {
      name,
      description,
      version,
      author,
      manifestId,
      languages,
      snippets,
    },
  };
}

/** 识别 VS Code `.code-snippets` 顶层映射：`{ "Snippet name": { prefix, body } }` */
function isVsCodeSnippetMap(source: Record<string, unknown>): boolean {
  if (
    'name' in source ||
    'snippets' in source ||
    'contributes' in source ||
    'plugins' in source ||
    'schema' in source
  ) {
    return false;
  }
  const values = Object.values(source);
  if (!values.length) return false;
  let hasSnippet = false;
  for (const value of values) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return false;
    }
    const entry = value as Record<string, unknown>;
    if ('prefix' in entry && 'body' in entry) hasSnippet = true;
    else if (!('prefix' in entry) && !('body' in entry)) return false;
  }
  return hasSnippet;
}

/** 解析上传文件文本；支持 Schema v2、v1、数组 / plugins 批量与 VS Code 片段格式 */
export function parseCustomPluginsText(
  text: string,
  options: CustomPluginParseOptions = {},
): ParseCustomPluginsResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text) as unknown;
  } catch {
    return { ok: false, error: 'json' };
  }
  let entries: unknown[];
  if (Array.isArray(raw)) {
    entries = raw;
  } else if (
    raw &&
    typeof raw === 'object' &&
    Array.isArray((raw as { plugins?: unknown }).plugins)
  ) {
    entries = (raw as { plugins: unknown[] }).plugins;
  } else if (
    raw &&
    typeof raw === 'object' &&
    isVsCodeSnippetMap(raw as Record<string, unknown>)
  ) {
    const source = raw as Record<string, unknown>;
    const snippets = Object.entries(source).map(([label, value]) => {
      const entry = value as Record<string, unknown>;
      return {
        ...entry,
        description:
          typeof entry.description === 'string' && entry.description.trim()
            ? entry.description
            : label,
      };
    });
    entries = [
      {
        name: pluginNameFromFile(options.fileName),
        snippets,
      },
    ];
  } else {
    entries = [raw];
  }
  if (!entries.length) return { ok: false, error: 'snippets' };
  if (entries.length > IDE_CUSTOM_PLUGINS_LIMIT) {
    return { ok: false, error: 'limit' };
  }
  const plugins: IdeCustomPluginDraft[] = [];
  for (const entry of entries) {
    const result = validateCustomPlugin(entry);
    if (!result.ok) return result;
    plugins.push(result.plugin);
  }
  return { ok: true, plugins };
}

/** 导出为可再次导入的 Schema v2 清单文本 */
export function serializeCustomPlugin(plugin: IdeCustomPlugin): string {
  const manifest: Record<string, unknown> = {
    schema: IDE_CUSTOM_PLUGIN_SCHEMA,
    name: plugin.name,
  };
  if (plugin.manifestId) manifest.id = plugin.manifestId;
  if (plugin.version) manifest.version = plugin.version;
  if (plugin.author) manifest.author = plugin.author;
  if (plugin.description) manifest.description = plugin.description;
  manifest.languages = plugin.languages;
  manifest.contributes = {
    snippets: {
      items: plugin.snippets.map((snippet) => ({
        prefix: snippet.prefix,
        body: snippet.body,
        ...(snippet.description ? { description: snippet.description } : {}),
        ...(snippet.languages?.length ? { languages: snippet.languages } : {}),
      })),
    },
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

/** 插件面板「示例说明」中展示的精简清单（与下载模板字段一致） */
export const IDE_CUSTOM_PLUGIN_EXAMPLE = JSON.stringify(
  {
    schema: IDE_CUSTOM_PLUGIN_SCHEMA,
    id: 'me.my-snippets',
    name: '我的片段',
    version: '1.0.0',
    languages: ['javascript', 'vue'],
    contributes: {
      snippets: {
        items: [
          {
            prefix: 'clg',
            body: 'console.log($1);',
            description: '打印日志',
          },
        ],
      },
    },
  },
  null,
  2,
);

/** 下载模板：带示例的 Schema v2 清单 */
export function buildCustomPluginTemplate(): string {
  return `${JSON.stringify(
    {
      schema: IDE_CUSTOM_PLUGIN_SCHEMA,
      name: '示例插件',
      version: '1.0.0',
      description: '常用日志片段示例，可改写后上传',
      languages: ['javascript', 'typescript', 'vue'],
      contributes: {
        snippets: {
          items: [
            {
              prefix: 'clg',
              body: 'console.log($1);',
              description: '打印日志',
            },
            {
              prefix: 'clgt',
              body: "console.log('$1:', $2);",
              description: '带标签打印',
            },
          ],
        },
      },
    },
    null,
    2,
  )}\n`;
}

/** 找出已启用自定义插件间「同语言 + 同前缀（忽略大小写）」的补全冲突 */
export function findCustomPrefixConflicts(
  plugins: IdeCustomPlugin[],
): IdeCustomPrefixConflict[] {
  const byPrefix = new Map<
    string,
    Map<string, { id: string; name: string; languages: Set<string> }>
  >();
  for (const plugin of plugins) {
    if (!plugin.enabled) continue;
    for (const snippet of plugin.snippets) {
      const prefix = snippet.prefix.toLowerCase();
      const languages = snippet.languages?.length
        ? snippet.languages
        : plugin.languages;
      let owners = byPrefix.get(prefix);
      if (!owners) {
        owners = new Map();
        byPrefix.set(prefix, owners);
      }
      let owner = owners.get(plugin.id);
      if (!owner) {
        owner = { id: plugin.id, name: plugin.name, languages: new Set() };
        owners.set(plugin.id, owner);
      }
      for (const language of languages) {
        owner.languages.add(language.toLowerCase());
      }
    }
  }
  const conflicts: IdeCustomPrefixConflict[] = [];
  for (const [prefix, owners] of byPrefix) {
    if (owners.size < 2) continue;
    const entries = [...owners.values()];
    const involved = new Set<string>();
    for (let i = 0; i < entries.length; i += 1) {
      for (let j = i + 1; j < entries.length; j += 1) {
        let overlaps = false;
        for (const language of entries[i].languages) {
          if (entries[j].languages.has(language)) {
            overlaps = true;
            break;
          }
        }
        if (overlaps) {
          involved.add(entries[i].id);
          involved.add(entries[j].id);
        }
      }
    }
    if (involved.size >= 2) {
      conflicts.push({
        prefix,
        plugins: entries
          .filter((entry) => involved.has(entry.id))
          .map(({ id, name }) => ({ id, name })),
      });
    }
    if (conflicts.length >= 20) break;
  }
  return conflicts;
}

function nextCustomPluginId(): string {
  const stamp = Date.now().toString(36);
  const random = Math.random().toString(36).slice(2, 8);
  return `custom-${stamp}-${random}`;
}

/** 由校验后的草稿生成可持久化的插件记录（默认启用） */
export function createCustomPlugin(
  draft: IdeCustomPluginDraft,
  existing: IdeCustomPlugin[] = [],
): IdeCustomPlugin {
  let id = nextCustomPluginId();
  const ids = new Set(existing.map((plugin) => plugin.id));
  while (ids.has(id)) id = nextCustomPluginId();
  return {
    id,
    name: draft.name,
    description: draft.description,
    version: draft.version ?? '',
    author: draft.author ?? '',
    manifestId: draft.manifestId ?? '',
    languages: draft.languages,
    snippets: draft.snippets,
    enabled: true,
    importedAt: Date.now(),
  };
}

export type MergeCustomPluginsResult =
  | { ok: true; plugins: IdeCustomPlugin[]; added: IdeCustomPlugin[] }
  | { ok: false; error: IdeCustomPluginError };

function isSameCustomPlugin(
  plugin: IdeCustomPlugin,
  draft: IdeCustomPluginDraft,
): boolean {
  if (plugin.manifestId && draft.manifestId) {
    return plugin.manifestId.toLowerCase() === draft.manifestId.toLowerCase();
  }
  return plugin.name.toLowerCase() === draft.name.toLowerCase();
}

/** 把新解析出的插件并入已有列表：同 id / 同名旧插件会被替换；超出上限时整体拒绝 */
export function mergeCustomPlugins(
  existing: IdeCustomPlugin[],
  drafts: IdeCustomPluginDraft[],
): MergeCustomPluginsResult {
  let next = [...existing];
  const added: IdeCustomPlugin[] = [];
  for (const draft of drafts) {
    const duplicate = next.find((plugin) => isSameCustomPlugin(plugin, draft));
    const created = createCustomPlugin(draft, next);
    if (duplicate) {
      const stored: IdeCustomPlugin = {
        ...created,
        id: duplicate.id,
        enabled: duplicate.enabled,
        importedAt: duplicate.importedAt,
      };
      next = next.map((plugin) =>
        plugin.id === duplicate.id ? stored : plugin,
      );
      added.push(stored);
    } else {
      if (next.length >= IDE_CUSTOM_PLUGINS_LIMIT) {
        return { ok: false, error: 'limit' };
      }
      next = [...next, created];
      added.push(created);
    }
  }
  return { ok: true, plugins: next, added };
}

/** 宽松读取已保存插件：坏数据 / 缺字段的条目直接丢弃 */
export function normalizeCustomPlugins(raw: unknown): IdeCustomPlugin[] {
  if (!Array.isArray(raw)) return [];
  const plugins: IdeCustomPlugin[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const source = item as Record<string, unknown>;
    const result = validateCustomPlugin(source);
    if (!result.ok) continue;
    const id =
      typeof source.id === 'string' && source.id.trim()
        ? source.id.trim()
        : nextCustomPluginId();
    plugins.push({
      id,
      name: result.plugin.name,
      description: result.plugin.description,
      version: result.plugin.version ?? '',
      author: result.plugin.author ?? '',
      manifestId: result.plugin.manifestId ?? '',
      languages: result.plugin.languages,
      snippets: result.plugin.snippets,
      enabled: source.enabled !== false,
      importedAt:
        typeof source.importedAt === 'number' &&
        Number.isFinite(source.importedAt)
          ? source.importedAt
          : 0,
    });
    if (plugins.length >= IDE_CUSTOM_PLUGINS_LIMIT) break;
  }
  return plugins;
}

export function readCustomPlugins(): IdeCustomPlugin[] {
  try {
    const raw = window.localStorage.getItem(IDE_CUSTOM_PLUGINS_KEY);
    if (raw) return normalizeCustomPlugins(JSON.parse(raw) as unknown);
  } catch {
    // 坏数据 / 隐私模式回退空列表
  }
  return [];
}

/** 写入本地存储；失败（隐私模式 / 配额满）返回 false，由调用方决定是否回滚界面状态 */
export function writeCustomPlugins(plugins: IdeCustomPlugin[]): boolean {
  try {
    window.localStorage.setItem(
      IDE_CUSTOM_PLUGINS_KEY,
      JSON.stringify(plugins),
    );
    return true;
  } catch {
    return false;
  }
}
