/**
 * 正则测试引擎。
 *
 * 用户的每一下敲键都会跑一遍，所以这里做了两道闸：文本长度上限、
 * 匹配条数上限。否则一句 `(a+)+$` 就能把渲染进程钉死（同步正则没法中途打断）。
 */

/** 参与高亮的文本长度上限，超出就直接拒绝跑 */
export const MAX_REGEX_TEXT = 200_000;
/** 单次最多收集的匹配数，超了标 truncated */
export const MAX_REGEX_MATCHES = 2_000;

export interface RegexMatch {
  /** 匹配起点（含） */
  index: number;
  /** 匹配终点（不含） */
  end: number;
  value: string;
  /** 捕获组，未参与匹配的是 undefined */
  groups: (string | undefined)[];
  /** 命名捕获组 */
  named: Record<string, string | undefined>;
}

export interface RegexSegment {
  text: string;
  /** 命中第几个匹配；null 表示普通文本 */
  matchIndex: number | null;
}

export interface RegexRunResult {
  /** 编译/运行错误，有值时 matches 为空 */
  error: string | null;
  matches: RegexMatch[];
  /** 文本或匹配条数触顶 */
  truncated: boolean;
  /** 命中的目标字符串长度（不含不能高亮的尾部） */
  scanned: number;
  segments: RegexSegment[];
}

const EMPTY_RESULT: RegexRunResult = {
  error: null,
  matches: [],
  truncated: false,
  scanned: 0,
  segments: [],
};

/** `/^a$/gi` 这种字面量写法拆成 body + flags；不是字面量就整体当 body */
export function splitRegexLiteral(input: string): {
  body: string;
  flags: string;
} {
  const text = input.trim();
  const match = /^\/(.+)\/([a-z]*)$/s.exec(text);
  if (!match) return { body: input, flags: '' };
  return { body: match[1], flags: match[2] };
}

/** 去重并按固定顺序排列 flags，非法 flag 交给 RegExp 自己报错 */
export function normalizeFlags(value: string): string {
  const order = 'dgimsuvy';
  return [...new Set(value.replaceAll(/[^a-z]/g, ''))]
    .filter((flag) => order.includes(flag))
    .sort((a, b) => order.indexOf(a) - order.indexOf(b))
    .join('');
}

export interface CompiledRegex {
  regex: RegExp | null;
  error: string | null;
}

export function compileRegex(body: string, flags: string): CompiledRegex {
  if (!body) return { regex: null, error: null };
  try {
    return { regex: new RegExp(body, normalizeFlags(flags)), error: null };
  } catch (error) {
    return {
      regex: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

const collectNamed = (groups: RegExpMatchArray | RegExpExecArray) => {
  const named: Record<string, string | undefined> = {};
  const values = groups.groups;
  if (!values) return named;
  for (const [key, value] of Object.entries(values)) named[key] = value;
  return named;
};

/**
 * 跑一次正则。
 *
 * `regex` 必须是已经编译好的（要不要全局由调用方决定），这里只负责把
 * 匹配、捕获组、高亮分段一次性算出来。
 */
export function runRegex(regex: RegExp | null, text: string): RegexRunResult {
  if (!regex || !text) return EMPTY_RESULT;
  if (text.length > MAX_REGEX_TEXT) {
    return {
      ...EMPTY_RESULT,
      error: `文本超过 ${Math.round(MAX_REGEX_TEXT / 1000)} 千字符，为避免卡住不再执行`,
    };
  }

  const matches: RegexMatch[] = [];
  const segments: RegexSegment[] = [];
  let truncated = false;
  let cursor = 0;
  let scanned = 0;

  const scoped = regex.global
    ? regex
    : new RegExp(regex.source, `${regex.flags}g`);
  scoped.lastIndex = 0;

  for (;;) {
    const hit = scoped.exec(text);
    if (!hit) break;
    // 零宽匹配不会推进 lastIndex，手动 +1 防止死循环
    if (hit.index === scoped.lastIndex && hit[0] === '') scoped.lastIndex += 1;

    if (matches.length >= MAX_REGEX_MATCHES) {
      truncated = true;
      break;
    }

    const start = hit.index;
    const end = start + hit[0].length;
    if (start > cursor)
      segments.push({ text: text.slice(cursor, start), matchIndex: null });
    segments.push({ text: hit[0], matchIndex: matches.length });
    cursor = end;
    scanned = end;

    matches.push({
      index: start,
      end,
      value: hit[0],
      groups: hit.slice(1).map((group) => group),
      named: collectNamed(hit),
    });

    // 非全局只看第一个
    if (!regex.global) break;
  }

  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), matchIndex: null });
  }

  return { error: null, matches, truncated, scanned, segments };
}

/** 输入 → 结果，页面用它一步搞定 */
export function testRegex(
  input: string,
  flags: string,
  text: string,
): RegexRunResult {
  const literal = splitRegexLiteral(input);
  const { regex, error } = compileRegex(literal.body, flags || literal.flags);
  if (error) return { ...EMPTY_RESULT, error };
  return runRegex(regex, text);
}

/** 展示捕获组：整段命中之外，从 1 开始编号 */
export function matchGroupEntries(
  match: RegexMatch,
): { label: string; value: string | undefined }[] {
  const entries = match.groups.map((value, index) => ({
    label: `$${index + 1}`,
    value,
  }));
  for (const [key, value] of Object.entries(match.named)) {
    entries.push({ label: `$<${key}>`, value });
  }
  return entries;
}

export interface CodeSnippet {
  language: 'JavaScript' | 'Python' | 'PHP' | 'Java';
  code: string;
}

const PY_FLAGS: Record<string, string> = {
  i: 're.I',
  m: 're.M',
  s: 're.S',
  u: 're.U',
  y: 're.X',
};
const JAVA_FLAGS: Record<string, string> = {
  i: 'Pattern.CASE_INSENSITIVE',
  m: 'Pattern.MULTILINE',
  s: 'Pattern.DOTALL',
  u: 'Pattern.UNICODE_CASE',
};

/** 同一套 pattern 在四种语言里的写法。g / y 是驱动方式，Python 和 Java 侧不参与编译 */
export function codeSnippets(body: string, flags: string): CodeSnippet[] {
  const ordered = normalizeFlags(flags);
  const pythonModifiers = Array.from(ordered)
    .filter((flag) => flag in PY_FLAGS)
    .map((flag) => PY_FLAGS[flag]);
  const javaModifiers = Array.from(ordered)
    .filter((flag) => flag in JAVA_FLAGS)
    .map((flag) => JAVA_FLAGS[flag]);
  const quoted = (text: string) =>
    text.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
  // PHP 单引号字符串里只有 \\ 和 \' 是转义，正则的 \\d 原样保留即可，只需处理定界符 /
  const phpQuoted = body.replaceAll('/', '\\/').replaceAll("'", "\\'");
  return [
    { language: 'JavaScript', code: `const re = /${body}/${ordered};` },
    {
      language: 'Python',
      code: `pattern = re.compile(r"${body.replaceAll('"', '\\"')}"${pythonModifiers.length ? `, ${pythonModifiers.join(' | ')}` : ''})`,
    },
    { language: 'PHP', code: `$pattern = '/${phpQuoted}/${ordered}';` },
    {
      language: 'Java',
      code: `Pattern.compile("${quoted(body)}"${javaModifiers.length ? `, ${javaModifiers.join(' | ')}` : ''});`,
    },
  ];
}
