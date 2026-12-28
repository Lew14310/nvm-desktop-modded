/** 剪贴板条目类型：只用于展示标签和 JSON 格式化入口，不做完整语法解析 */
export type ClipKind = 'json' | 'url' | 'code' | 'text';

/** 单条内容解析上限（后端单条最大 200KB，这里留足余量） */
const MAX_PARSE_CHARS = 400_000;

/** 首尾字符粗筛后便宜地尝试 JSON.parse，不是对象/数组都返回 undefined */
function readJson(text: string): unknown {
  const trimmed = text.trim();
  if (trimmed.length < 2 || trimmed.length > MAX_PARSE_CHARS) return undefined;
  const first = trimmed[0];
  const last = trimmed[trimmed.length - 1];
  if (!((first === '{' && last === '}') || (first === '[' && last === ']'))) {
    return undefined;
  }
  try {
    const value: unknown = JSON.parse(trimmed);
    return typeof value === 'object' && value !== null ? value : undefined;
  } catch {
    return undefined;
  }
}

/** 把 JSON 文本格式化成 2 空格缩进；不是合法 JSON 时返回 null */
export function formatClipJson(text: string): string | null {
  const value = readJson(text);
  return value === undefined ? null : JSON.stringify(value, null, 2);
}

const URL_LIKE = /^(?:https?:\/\/|www\.)\S+$/i;

/** 单行 http(s) / www 链接，hostname 至少像个域名或 localhost */
export function isUrlClip(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 2048 || !URL_LIKE.test(trimmed))
    return false;
  try {
    const url = new URL(
      /^www\./i.test(trimmed) ? `https://${trimmed}` : trimmed,
    );
    return (
      url.hostname === 'localhost' || /^[\w-]+(?:\.[\w-]+)+$/.test(url.hostname)
    );
  } catch {
    return false;
  }
}

/** 一眼能认出的代码特征：函数 / 类 / 变量定义、标签、CSS 规则、SQL、命令行、方法调用 */
const CODE_STRONG: RegExp[] = [
  /\b(?:import\s+[\w*{'"`$]|export\s+(?:default|const|let|var|function|class|interface|type|enum)\b|function\s+[\w$]+\s*\(|(?:const|let|var)\s+[\w$]+\s*=|class\s+[A-Za-z_$][\w$]*\s*(?:extends\s+[\w$.]+\s*)?\{|def\s+\w+\s*\(|(?:public|private|protected|internal)\s+(?:static\s+|final\s+|async\s+)*[\w<>[\],.?]+\s+\w+\s*\(|fn\s+\w+\s*(?:<[^>]*>)?\s*\(|(?:impl|struct|enum|trait|interface)\s+\w+|#!\s*\/)/,
  /=>\s*[{(]?/,
  /<\/?[a-zA-Z][\w-]*(?:\s+[\w:.-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|\{[^}]*\}))?)*\s*\/?>/,
  /(?:^|\n)\s*[.#@][\w-]+(?:\s*[.#:][\w-]+)*\s*\{/,
  /\b(?:SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM|CREATE\s+(?:TABLE|VIEW|INDEX|DATABASE)|ALTER\s+TABLE|DROP\s+TABLE)\b[\s\S]*\b(?:FROM|INTO|SET|TABLE|VIEW|INDEX|DATABASE)\b/i,
  /(?:^|\n)\s*(?:if|for|while|switch)\s*\([^)\n]*\)\s*\{/,
  /(?:^|\n)\s*(?:\$\s+)?(?:npm|pnpm|yarn|npx|git|cd|ls|rm|cp|mv|mkdir|curl|wget|docker|kubectl|brew|apt|sudo|echo|cat|grep|chmod|ssh)\s+[\w./~:@-]+(?:\s+[\w./~:@-]+)*\s*$/m,
  /\b[a-zA-Z_$][\w$]+\.[a-zA-Z_$][\w$]*\([^)\n]*\)/,
];

/** 单独出现不足以判定代码的符号，需要凑够两个 */
const CODE_WEAK: RegExp[] = [
  /;\s*$/m,
  /\{\s*$/m,
  /^\s*\}\s*$/m,
  /^\s{2,}\S/m,
  /^\t+\S/m,
  /===|!==|&&|\|\||\+=|-=|\?\?/,
  /\/\/|\/\*|--\s|^\s*#\s/m,
  /[a-zA-Z_$][\w$]*\s*:\s*[^,\n]+[,;]/,
];

/** 代码 / 脚本片段：强特征直接算；否则至少命中两个弱符号 */
export function isCodeClip(text: string): boolean {
  // 只取前 8000 字做特征判断，超长文本（日志、文章）不为此付代价
  const sample = text.length > 8000 ? text.slice(0, 8000) : text;
  if (sample.trim().length < 5) return false;
  if (CODE_STRONG.some((re) => re.test(sample))) return true;
  return CODE_WEAK.filter((re) => re.test(sample)).length >= 2;
}

/** 判断剪贴板文本类型：JSON > 链接 > 代码 > 纯文本 */
export function detectClipKind(text: string): ClipKind {
  if (readJson(text) !== undefined) return 'json';
  if (isUrlClip(text)) return 'url';
  if (isCodeClip(text)) return 'code';
  return 'text';
}
