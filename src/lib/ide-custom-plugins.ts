/**
 * 自定义片段插件：上传 JSON（或 .nvmd-plugin，同样是 JSON 文本）后校验、
 * 持久化到 localStorage，并在启用时把片段注册进 Monaco 补全。
 *
 * JSON 结构：
 * {
 *   "name": "我的片段",
 *   "description": "可选说明",
 *   "languages": ["javascript", "vue"],
 *   "snippets": [
 *     { "prefix": "clg", "body": "console.log($1);", "description": "打印日志" }
 *   ]
 * }
 * 也支持根节点是数组，或 { "plugins": [ ... ] } 批量导入。
 */

export const IDE_CUSTOM_PLUGINS_KEY = 'nvmd.ide.custom-plugins.v1';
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
};

export type IdeCustomPlugin = {
  id: string;
  name: string;
  description: string;
  languages: string[];
  snippets: IdeCustomSnippet[];
  enabled: boolean;
  importedAt: number;
};

export type IdeCustomPluginDraft = Pick<
  IdeCustomPlugin,
  'name' | 'description' | 'languages' | 'snippets'
>;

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

const LANGUAGE_PATTERN = /^[A-Za-z0-9_+#.-]+$/;

/** 校验单个插件对象（不生成 id / enabled） */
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

  let languages: string[] = [...IDE_CUSTOM_DEFAULT_LANGUAGES];
  if (source.languages !== undefined) {
    if (!Array.isArray(source.languages)) {
      return { ok: false, error: 'languages' };
    }
    const list = source.languages
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
    if (!list.length) return { ok: false, error: 'languages' };
    if (list.some((item) => !LANGUAGE_PATTERN.test(item))) {
      return { ok: false, error: 'languages' };
    }
    languages = Array.from(new Set(list)).slice(0, 24);
  }

  if (!Array.isArray(source.snippets) || !source.snippets.length) {
    return { ok: false, error: 'snippets' };
  }
  if (source.snippets.length > IDE_CUSTOM_SNIPPETS_PER_PLUGIN_LIMIT) {
    return { ok: false, error: 'limit' };
  }

  const snippets: IdeCustomSnippet[] = [];
  const seenPrefixes = new Set<string>();
  for (const item of source.snippets) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: 'snippet' };
    }
    const snippet = item as Record<string, unknown>;
    const rawPrefixes =
      typeof snippet.prefix === 'string'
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
    const snippetDescription =
      typeof snippet.description === 'string'
        ? snippet.description.trim().slice(0, 120)
        : '';
    for (const prefix of prefixes) {
      if (seenPrefixes.has(prefix)) continue;
      seenPrefixes.add(prefix);
      snippets.push({ prefix, body, description: snippetDescription });
    }
  }
  if (!snippets.length) return { ok: false, error: 'snippet' };
  return {
    ok: true,
    plugin: { name, description, languages, snippets },
  };
}

/** 解析上传文件文本；支持单插件、数组与 `{ plugins: [...] }` 批量格式 */
export function parseCustomPluginsText(text: string): ParseCustomPluginsResult {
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
    languages: draft.languages,
    snippets: draft.snippets,
    enabled: true,
    importedAt: Date.now(),
  };
}

export type MergeCustomPluginsResult =
  | { ok: true; plugins: IdeCustomPlugin[]; added: IdeCustomPlugin[] }
  | { ok: false; error: IdeCustomPluginError };

/** 把新解析出的插件并入已有列表：同名旧插件会被替换；超出总数上限时整体拒绝，不丢弃已有插件 */
export function mergeCustomPlugins(
  existing: IdeCustomPlugin[],
  drafts: IdeCustomPluginDraft[],
): MergeCustomPluginsResult {
  let next = [...existing];
  const added: IdeCustomPlugin[] = [];
  for (const draft of drafts) {
    const duplicate = next.find(
      (plugin) => plugin.name.toLowerCase() === draft.name.toLowerCase(),
    );
    const created = createCustomPlugin(draft, next);
    if (duplicate) {
      const stored = {
        ...created,
        id: duplicate.id,
        enabled: duplicate.enabled,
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
      ...result.plugin,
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
