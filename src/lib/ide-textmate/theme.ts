/**
 * VS Code 主题 JSON（tokenColors）→ Monaco 主题 rules。
 * Monaco 主题 trie 按 `.` 分段前缀匹配（`keyword.control` 能命中 `keyword.control.ts`），
 * 所以 TextMate 作用域名可以直接作为 Monaco token 名使用。
 */
import type * as MonacoNs from 'monaco-editor';

export type VscodeTokenColor = {
  name?: string;
  scope?: string | string[];
  settings?: {
    foreground?: string;
    background?: string;
    fontStyle?: string;
  };
};

export type VscodeThemeJson = {
  name?: string;
  tokenColors?: VscodeTokenColor[];
};

const HEX_COLOR = /^#?([0-9a-fA-F]{6})([0-9a-fA-F]{2})?$/;
const VALID_SELECTOR = /^[A-Za-z0-9_.-]+$/;

function normalizeForeground(value: string | undefined): string | null {
  if (!value) return null;
  const match = value.trim().match(HEX_COLOR);
  return match ? match[1]!.toUpperCase() : null;
}

function normalizeFontStyle(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const kept = value
    .split(/\s+/)
    .map((part) => part.trim().toLowerCase())
    .filter(
      (part) =>
        part === 'italic' ||
        part === 'bold' ||
        part === 'underline' ||
        part === 'strikethrough',
    );
  return kept.length ? kept.join(' ') : undefined;
}

/** `scope` 可以是字符串（逗号分隔多选择器）或数组；后代选择器只取最后一段 */
export function expandThemeScopes(
  scope: string | string[] | undefined,
): string[] {
  if (!scope) return [];
  const items = Array.isArray(scope) ? scope : [scope];
  const result: string[] = [];
  for (const item of items) {
    for (const piece of item.split(',')) {
      let selector = piece.trim();
      if (!selector) continue;
      const parts = selector.split(/\s+/);
      selector = parts[parts.length - 1]!;
      if (!VALID_SELECTOR.test(selector)) continue;
      if (selector.startsWith('.') || selector.endsWith('.')) continue;
      result.push(selector);
    }
  }
  return result;
}

export function vscodeThemeRules(
  theme: VscodeThemeJson,
): MonacoNs.editor.ITokenThemeRule[] {
  const rules: MonacoNs.editor.ITokenThemeRule[] = [];
  for (const entry of theme.tokenColors ?? []) {
    const settings = entry.settings;
    if (!settings) continue;
    const foreground = normalizeForeground(settings.foreground);
    const fontStyle = normalizeFontStyle(settings.fontStyle);
    if (!foreground && !fontStyle) continue;
    for (const token of expandThemeScopes(entry.scope)) {
      rules.push({
        token,
        ...(foreground ? { foreground } : {}),
        ...(fontStyle ? { fontStyle } : {}),
      });
    }
  }
  return rules;
}
