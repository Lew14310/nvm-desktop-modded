import { describe, expect, it, vi } from 'vitest';

import {
  IDE_CUSTOM_PLUGINS_KEY,
  IDE_CUSTOM_PLUGINS_LIMIT,
  buildCustomPluginTemplate,
  createCustomPlugin,
  findCustomPrefixConflicts,
  mergeCustomPlugins,
  normalizeCustomPlugins,
  parseCustomPluginsText,
  serializeCustomPlugin,
  validateCustomPlugin,
  writeCustomPlugins,
} from './ide-custom-plugins';

const SAMPLE = {
  name: '我的片段',
  description: '日常用',
  languages: ['javascript', 'vue'],
  snippets: [
    { prefix: 'clg', body: 'console.log($1);', description: '打印日志' },
    { prefixes: ['clg2', 'clog'], body: ['console.log($1)', '// end'] },
  ],
};

describe('validateCustomPlugin', () => {
  it('接受合法 JSON 插件并补齐默认字段', () => {
    const result = validateCustomPlugin(SAMPLE);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plugin.name).toBe('我的片段');
    expect(result.plugin.snippets).toHaveLength(3);
    expect(result.plugin.snippets[1]).toEqual({
      prefix: 'clg2',
      body: 'console.log($1)\n// end',
      description: '',
    });
  });

  it('省略 languages 时使用默认语言列表', () => {
    const result = validateCustomPlugin({
      name: 'x',
      snippets: [{ prefix: 'a', body: 'b' }],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plugin.languages).toContain('vue');
    expect(result.plugin.languages).toContain('typescript');
  });

  it('拒绝非法结构并返回明确错误码', () => {
    expect(validateCustomPlugin(null)).toEqual({ ok: false, error: 'shape' });
    expect(validateCustomPlugin({ name: '  ', snippets: [] })).toEqual({
      ok: false,
      error: 'name',
    });
    expect(validateCustomPlugin({ name: 'a' })).toEqual({
      ok: false,
      error: 'snippets',
    });
    expect(
      validateCustomPlugin({
        name: 'a',
        snippets: [{ prefix: '', body: 'x' }],
      }),
    ).toEqual({ ok: false, error: 'snippet' });
    expect(
      validateCustomPlugin({
        name: 'a',
        snippets: [{ prefix: 'x', body: '  ' }],
      }),
    ).toEqual({ ok: false, error: 'snippet' });
    expect(
      validateCustomPlugin({
        name: 'a',
        languages: 'vue',
        snippets: [{ prefix: 'x', body: 'y' }],
      }),
    ).toEqual({ ok: false, error: 'languages' });
    expect(
      validateCustomPlugin({
        name: 'a',
        languages: ['bad lang'],
        snippets: [{ prefix: 'x', body: 'y' }],
      }),
    ).toEqual({ ok: false, error: 'languages' });
  });
});

describe('parseCustomPluginsText', () => {
  it('解析单个插件、数组与 plugins 批量格式', () => {
    const single = parseCustomPluginsText(JSON.stringify(SAMPLE));
    expect(single.ok).toBe(true);
    if (single.ok) expect(single.plugins).toHaveLength(1);

    const list = parseCustomPluginsText(
      JSON.stringify([SAMPLE, { ...SAMPLE, name: '第二个' }]),
    );
    expect(list.ok).toBe(true);
    if (list.ok)
      expect(list.plugins.map((p) => p.name)).toEqual(['我的片段', '第二个']);

    const batch = parseCustomPluginsText(
      JSON.stringify({ plugins: [{ ...SAMPLE, name: '批量' }] }),
    );
    expect(batch.ok).toBe(true);
    if (batch.ok) expect(batch.plugins[0]?.name).toBe('批量');
  });

  it('JSON 解析失败或超量时返回错误', () => {
    expect(parseCustomPluginsText('not json')).toEqual({
      ok: false,
      error: 'json',
    });
    const many = Array.from(
      { length: IDE_CUSTOM_PLUGINS_LIMIT + 1 },
      (_, index) => ({
        ...SAMPLE,
        name: `p${index}`,
      }),
    );
    expect(parseCustomPluginsText(JSON.stringify(many))).toEqual({
      ok: false,
      error: 'limit',
    });
  });
});

describe('mergeCustomPlugins / normalizeCustomPlugins', () => {
  it('同名插件替换旧内容并保留原 id 与开关状态', () => {
    const draft = validateCustomPlugin(SAMPLE);
    if (!draft.ok) throw new Error('invalid sample');
    const initial = [{ ...createCustomPlugin(draft.plugin), enabled: false }];
    const parsed = parseCustomPluginsText(
      JSON.stringify({ ...SAMPLE, description: '更新后' }),
    );
    if (!parsed.ok) throw new Error('parse failed');
    const merged = mergeCustomPlugins(initial, parsed.plugins);
    expect(merged.ok).toBe(true);
    if (!merged.ok) return;
    expect(merged.plugins).toHaveLength(1);
    expect(merged.plugins[0]?.id).toBe(initial[0]?.id);
    expect(merged.plugins[0]?.enabled).toBe(false);
    expect(merged.plugins[0]?.description).toBe('更新后');
    // replaced 条目在 added 里也应反映保留后的开关状态
    expect(merged.added[0]?.enabled).toBe(false);
  });

  it('达到上限时拒绝新增，不丢弃已有插件', () => {
    const draft = validateCustomPlugin(SAMPLE);
    if (!draft.ok) throw new Error('invalid sample');
    const existing = Array.from(
      { length: IDE_CUSTOM_PLUGINS_LIMIT },
      (_, index) => ({
        ...createCustomPlugin(draft.plugin, []),
        id: `id-${index}`,
        name: `p${index}`,
      }),
    );
    const fresh = validateCustomPlugin({ ...SAMPLE, name: '新插件' });
    if (!fresh.ok) throw new Error('invalid draft');
    expect(mergeCustomPlugins(existing, [fresh.plugin])).toEqual({
      ok: false,
      error: 'limit',
    });
    // 同名替换不占新名额，仍应成功
    const replaced = validateCustomPlugin({ ...SAMPLE, name: 'P0' });
    if (!replaced.ok) throw new Error('invalid replace');
    const merged = mergeCustomPlugins(existing, [replaced.plugin]);
    expect(merged.ok).toBe(true);
    if (merged.ok)
      expect(merged.plugins).toHaveLength(IDE_CUSTOM_PLUGINS_LIMIT);
  });

  it('新插件默认启用且生成唯一 id', () => {
    const draft = validateCustomPlugin(SAMPLE);
    if (!draft.ok) throw new Error('invalid');
    const first = createCustomPlugin(draft.plugin);
    const second = createCustomPlugin(draft.plugin, [first]);
    expect(first.enabled).toBe(true);
    expect(first.id).not.toBe(second.id);
    expect(first.id.startsWith('custom-')).toBe(true);
  });

  it('读取时丢弃坏数据并限制数量', () => {
    const good = {
      ...createCustomPlugin({
        name: 'ok',
        description: '',
        languages: ['vue'],
        snippets: [{ prefix: 'p', body: 'b', description: '' }],
      }),
    };
    expect(normalizeCustomPlugins('bad')).toEqual([]);
    expect(normalizeCustomPlugins([good, null, { name: 'x' }])).toHaveLength(1);
    const many = Array.from(
      { length: IDE_CUSTOM_PLUGINS_LIMIT + 5 },
      (_, index) => ({
        ...good,
        id: `id-${index}`,
      }),
    );
    expect(normalizeCustomPlugins(many)).toHaveLength(IDE_CUSTOM_PLUGINS_LIMIT);
    expect(IDE_CUSTOM_PLUGINS_KEY).toBe('nvmd.ide.custom-plugins.v1');
  });

  it('写入成功返回 true，存储抛错时返回 false', () => {
    const setItem = vi.fn();
    vi.stubGlobal('window', { localStorage: { setItem } });
    try {
      expect(writeCustomPlugins([])).toBe(true);
      expect(setItem).toHaveBeenCalledWith(
        IDE_CUSTOM_PLUGINS_KEY,
        JSON.stringify([]),
      );
      vi.stubGlobal('window', {
        localStorage: {
          setItem: () => {
            throw new Error('quota exceeded');
          },
        },
      });
      expect(writeCustomPlugins([])).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('Schema v2 / VS Code snippets', () => {
  it('解析 contributes.snippets.items、版本作者与片段级 languages', () => {
    const parsed = parseCustomPluginsText(
      JSON.stringify({
        schema: 2,
        id: 'me.demo',
        name: 'v2 插件',
        version: '1.2.3',
        author: 'lienwei',
        languages: ['javascript', 'vue'],
        contributes: {
          snippets: {
            items: [
              {
                prefix: 'clg',
                body: 'console.log($1)',
                languages: ['javascript'],
              },
              { prefix: 'clg', body: 'console.log($2)', scope: 'vue' },
            ],
          },
        },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.plugins[0]).toMatchObject({
      name: 'v2 插件',
      version: '1.2.3',
      author: 'lienwei',
      manifestId: 'me.demo',
    });
    // 同前缀不同语言不算重复
    expect(parsed.plugins[0]?.snippets).toHaveLength(2);
    expect(parsed.plugins[0]?.snippets[0]?.languages).toEqual(['javascript']);
    expect(parsed.plugins[0]?.snippets[1]?.languages).toEqual(['vue']);
  });

  it('支持 contributes.snippets 语言映射写法', () => {
    const parsed = parseCustomPluginsText(
      JSON.stringify({
        schema: 2,
        name: '映射',
        contributes: {
          snippets: {
            css: [{ prefix: 'm0', body: 'margin: 0;' }],
            vue: [{ prefix: 'v0', body: 'v-model="$1"' }],
          },
        },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.plugins[0]?.languages).toEqual(['css', 'vue']);
    expect(parsed.plugins[0]?.snippets[0]?.languages).toEqual(['css']);
  });

  it('解析 VS Code .code-snippets 并按文件名取插件名', () => {
    const parsed = parseCustomPluginsText(
      JSON.stringify({
        'Print to console': { prefix: 'clg', body: ['console.log($1);'] },
        'Vue ref': {
          scope: 'vue,typescript',
          prefix: ['vref'],
          body: 'const ${1:x} = ref($2)',
          description: 'ref',
        },
      }),
      { fileName: 'my-snippets.code-snippets' },
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.plugins[0]?.name).toBe('my-snippets');
    expect(parsed.plugins[0]?.languages).toEqual(['vue', 'typescript']);
    // 没有 description 时回退到 VS Code 条目名
    expect(parsed.plugins[0]?.snippets[0]?.description).toBe(
      'Print to console',
    );
  });

  it('模板可解析，导出清单可往返导入', () => {
    const template = parseCustomPluginsText(buildCustomPluginTemplate());
    expect(template.ok).toBe(true);

    const parsed = parseCustomPluginsText(
      JSON.stringify({
        schema: 2,
        name: '往返',
        version: '2.0.0',
        languages: ['javascript'],
        snippets: [{ prefix: 'clg', body: 'console.log($1)' }],
      }),
    );
    if (!parsed.ok) throw new Error('parse failed');
    const stored = createCustomPlugin(parsed.plugins[0]!);
    const roundtrip = parseCustomPluginsText(serializeCustomPlugin(stored));
    expect(roundtrip.ok).toBe(true);
    if (!roundtrip.ok) return;
    expect(roundtrip.plugins[0]).toMatchObject({
      name: '往返',
      version: '2.0.0',
      languages: ['javascript'],
    });
  });

  it('检测启用插件间同语言同前缀冲突', () => {
    const a = createCustomPlugin({
      name: 'A',
      description: '',
      languages: ['javascript'],
      snippets: [{ prefix: 'clg', body: 'a', description: '' }],
    });
    const b = createCustomPlugin({
      name: 'B',
      description: '',
      languages: ['javascript', 'vue'],
      snippets: [{ prefix: 'CLG', body: 'b', description: '' }],
    });
    const cssOnly = createCustomPlugin({
      name: 'C',
      description: '',
      languages: ['css'],
      snippets: [{ prefix: 'clg', body: 'c', description: '' }],
    });
    expect(findCustomPrefixConflicts([a, b])).toEqual([
      {
        prefix: 'clg',
        plugins: [
          { id: a.id, name: 'A' },
          { id: b.id, name: 'B' },
        ],
      },
    ]);
    expect(findCustomPrefixConflicts([a, cssOnly])).toEqual([]);
    expect(findCustomPrefixConflicts([a, { ...b, enabled: false }])).toEqual(
      [],
    );
  });
});
