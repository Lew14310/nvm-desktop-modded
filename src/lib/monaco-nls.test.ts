import { afterEach, describe, expect, it } from 'vitest';

import { applyMonacoNls, ZH_CN_MESSAGES } from './monaco-nls';

type NlsGlobal = typeof globalThis & {
  _VSCODE_NLS_LANGUAGE?: string;
  _VSCODE_NLS_MESSAGES?: Record<number, string>;
};

const g = globalThis as NlsGlobal;

describe('monaco-nls', () => {
  afterEach(() => {
    applyMonacoNls('zh-CN');
  });

  it('中文模式注入查找/替换文案', () => {
    applyMonacoNls('zh-CN');
    expect(g._VSCODE_NLS_LANGUAGE).toBe('zh-cn');
    expect(g._VSCODE_NLS_MESSAGES).toBe(ZH_CN_MESSAGES);
    expect(g._VSCODE_NLS_MESSAGES?.[1026]).toBe('查找');
    expect(g._VSCODE_NLS_MESSAGES?.[1032]).toBe('替换');
    expect(g._VSCODE_NLS_MESSAGES?.[1036]).toBe('切换替换');
    expect(g._VSCODE_NLS_MESSAGES?.[1039]).toBe('无结果');
    expect(g._VSCODE_NLS_MESSAGES?.[1035]).toBe('全部替换');
  });

  it('非中文模式回退 Monaco 英文', () => {
    applyMonacoNls('en');
    expect(g._VSCODE_NLS_MESSAGES).toBeUndefined();
    expect(g._VSCODE_NLS_LANGUAGE).toBe('en');
  });
});
