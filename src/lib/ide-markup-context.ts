/**
 * 标签内属性区的位置判断：从标签 `<` 后到光标扫一遍引号，
 * 停在未闭合的引号里才算属性值内。
 * 不能只用 /(["'])[^"']*$/：`class="Manager" @` 的闭引号也会被当成开引号，
 * 导致写第二个属性时被误判成在字符串里。
 */
export function isInsideQuotedAttr(tagContent: string): boolean {
  let quote: '"' | "'" | null = null;
  for (const ch of tagContent) {
    if (!quote) {
      if (ch === '"' || ch === "'") quote = ch;
    } else if (ch === quote) {
      quote = null;
    }
  }
  return quote !== null;
}
