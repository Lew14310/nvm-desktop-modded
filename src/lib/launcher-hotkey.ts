/**
 * 面板内快捷键的组合键规范化。
 *
 * 存下来的是 `"ctrl+alt+1"` 这种小写串，前端只负责两件事：把一次按键变成这个
 * 串（录制 / 匹配都用它），以及把串变回能读的样子。解析放在 Rust 那边没必要——
 * 这个键只在本进程的 webview 里比对。
 */

const MODIFIER_KEYS = new Set(['Control', 'Alt', 'Shift', 'Meta']);

type KeyLike = {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
};

/**
 * 只按修饰键、或者完全没按修饰键时返回 null：
 * 面板里还要正常打字，单键快捷键会把输入吞掉。
 */
export function comboFromEvent(event: KeyLike): string | null {
  if (MODIFIER_KEYS.has(event.key)) return null;
  const parts: string[] = [];
  if (event.ctrlKey) parts.push('ctrl');
  if (event.altKey) parts.push('alt');
  if (event.shiftKey) parts.push('shift');
  if (event.metaKey) parts.push('meta');
  if (!parts.length) return null;
  parts.push(event.key.toLowerCase());
  return parts.join('+');
}

/** `"ctrl+alt+1"` → `"Ctrl + Alt + 1"` */
export function formatCombo(combo: string): string {
  if (!combo) return '';
  return combo
    .split('+')
    .filter(Boolean)
    .map((part) =>
      part.length === 1
        ? part.toUpperCase()
        : part[0].toUpperCase() + part.slice(1),
    )
    .join(' + ');
}
