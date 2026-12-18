import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  DEFAULT_IDE_PLUGIN_PREFS,
  IDE_PLUGINS_KEY,
  IDE_PLUGIN_IDS,
  isDefaultPluginPrefs,
  normalizePluginPrefs,
  readPluginPrefs,
  writePluginPrefs,
} from './ide-plugins';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('插件开关偏好', () => {
  it('默认全部开启', () => {
    expect(IDE_PLUGIN_IDS.length).toBe(18);
    expect(isDefaultPluginPrefs({ ...DEFAULT_IDE_PLUGIN_PREFS })).toBe(true);
    expect(IDE_PLUGIN_IDS.every((id) => DEFAULT_IDE_PLUGIN_PREFS[id])).toBe(
      true,
    );
    expect(IDE_PLUGIN_IDS).toEqual(
      expect.arrayContaining([
        'element-plus',
        'ant-design-vue',
        'vant',
        'react',
        'error-lens',
        'better-comments',
        'indent-rainbow',
        'path-intellisense',
        'auto-tag',
        'gitlens',
        'import-completion',
      ]),
    );
  });

  it('只认布尔值，其余回退默认', () => {
    const prefs = normalizePluginPrefs({
      emmet: false,
      eslint: 'no',
      lsp: false,
      react: false,
      'element-plus': false,
    });
    expect(prefs.emmet).toBe(false);
    expect(prefs.eslint).toBe(true);
    expect(prefs.lsp).toBe(false);
    expect(prefs.react).toBe(false);
    expect(prefs['element-plus']).toBe(false);
    expect(prefs.vant).toBe(true);
    expect(isDefaultPluginPrefs(prefs)).toBe(false);
  });

  it('读写 localStorage 容错', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
      },
    });
    const prefs = { ...DEFAULT_IDE_PLUGIN_PREFS, tailwind: false };
    writePluginPrefs(prefs);
    expect(JSON.parse(store.get(IDE_PLUGINS_KEY) ?? '{}').tailwind).toBe(false);
    expect(readPluginPrefs()).toEqual(prefs);
    store.set(IDE_PLUGINS_KEY, '{oops');
    expect(readPluginPrefs()).toEqual(DEFAULT_IDE_PLUGIN_PREFS);
  });
});
