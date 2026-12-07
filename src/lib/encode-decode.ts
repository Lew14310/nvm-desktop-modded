/**
 * 信息编解码：一套「输入 + 选一种方法 → 输出」的转换器。
 *
 * 移植自 FeHelper 同名工具，方法集合与行为对齐；实现全部重写为纯函数，
 * 不碰 DOM，方便单测。gzip 需要 CompressionStream，因此 convert 是异步的。
 */

export type ConversionSide = 'encode' | 'decode';

export type ConversionId =
  | 'uniEncode'
  | 'urlEncode'
  | 'utf16Encode'
  | 'base64Encode'
  | 'md5'
  | 'sha1'
  | 'hexEncode'
  | 'htmlEntityEncode'
  | 'htmlEntityFullEncode'
  | 'html2js'
  | 'stringEscape'
  | 'gzipEncode'
  | 'uniDecode'
  | 'urlDecode'
  | 'utf16Decode'
  | 'base64Decode'
  | 'hexDecode'
  | 'htmlEntityDecode'
  | 'urlParamsDecode'
  | 'jwtDecode'
  | 'cookieDecode'
  | 'stringUnescape'
  | 'gzipDecode';

export interface ConversionOption {
  id: ConversionId;
  side: ConversionSide;
  /** i18n key */
  label: string;
  /** 一眼能看懂的格式提示，例如「\u 开头」 */
  hint: string;
  /** 只对解码结果做 JSON 美化 */
  prettify?: boolean;
}

export const CONVERSIONS: ConversionOption[] = [
  {
    id: 'uniEncode',
    side: 'encode',
    label: 'Codec-Uni-Encode',
    hint: '\\u 开头',
  },
  {
    id: 'urlEncode',
    side: 'encode',
    label: 'Codec-Url-Encode',
    hint: '% 开头',
  },
  {
    id: 'utf16Encode',
    side: 'encode',
    label: 'Codec-Utf16-Encode',
    hint: '\\x 开头',
  },
  {
    id: 'base64Encode',
    side: 'encode',
    label: 'Codec-Base64-Encode',
    hint: 'A-Za-z0-9+/',
  },
  { id: 'md5', side: 'encode', label: 'Codec-Md5', hint: '32 位小写' },
  { id: 'sha1', side: 'encode', label: 'Codec-Sha1', hint: '40 位小写' },
  {
    id: 'hexEncode',
    side: 'encode',
    label: 'Codec-Hex-Encode',
    hint: 'UTF-8 字节',
  },
  {
    id: 'htmlEntityEncode',
    side: 'encode',
    label: 'Codec-Html-Entity',
    hint: '&amp;lt;',
  },
  {
    id: 'htmlEntityFullEncode',
    side: 'encode',
    label: 'Codec-Html-Entity-Full',
    hint: '全部转义',
  },
  {
    id: 'html2js',
    side: 'encode',
    label: 'Codec-Html2Js',
    hint: '拼成 JS 字符串',
  },
  {
    id: 'stringEscape',
    side: 'encode',
    label: 'Codec-String-Escape',
    hint: '\\n \\t \\" ',
  },
  {
    id: 'gzipEncode',
    side: 'encode',
    label: 'Codec-Gzip-Encode',
    hint: 'Base64 结果',
  },
  {
    id: 'uniDecode',
    side: 'decode',
    label: 'Codec-Uni-Decode',
    hint: '\\u 开头',
    prettify: true,
  },
  {
    id: 'urlDecode',
    side: 'decode',
    label: 'Codec-Url-Decode',
    hint: '% 开头',
    prettify: true,
  },
  {
    id: 'utf16Decode',
    side: 'decode',
    label: 'Codec-Utf16-Decode',
    hint: '\\x 开头',
    prettify: true,
  },
  {
    id: 'base64Decode',
    side: 'decode',
    label: 'Codec-Base64-Decode',
    hint: '支持 URL-safe',
    prettify: true,
  },
  {
    id: 'hexDecode',
    side: 'decode',
    label: 'Codec-Hex-Decode',
    hint: 'Hex → 文本',
    prettify: true,
  },
  {
    id: 'htmlEntityDecode',
    side: 'decode',
    label: 'Codec-Html-Entity-Decode',
    hint: '&amp;lt; → <',
  },
  {
    id: 'urlParamsDecode',
    side: 'decode',
    label: 'Codec-Url-Params',
    hint: '拆协议/域名/参数',
  },
  {
    id: 'jwtDecode',
    side: 'decode',
    label: 'Codec-Jwt',
    hint: 'Header + Payload',
  },
  {
    id: 'cookieDecode',
    side: 'decode',
    label: 'Codec-Cookie',
    hint: 'Cookie → JSON',
  },
  {
    id: 'stringUnescape',
    side: 'decode',
    label: 'Codec-String-Unescape',
    hint: '\\n → 换行',
  },
  {
    id: 'gzipDecode',
    side: 'decode',
    label: 'Codec-Gzip-Decode',
    hint: 'Base64 输入',
  },
];

export interface UrlDetail {
  url: string;
  protocol: string;
  hostname: string;
  pathname: string;
  params: [string, string][];
}

export interface ConversionResult {
  output: string;
  /** URL 参数解析才有 */
  url: UrlDetail | null;
  error: string | null;
}

/* ------------------------------------------------------------------ */
/* 基础工具                                                            */
/* ------------------------------------------------------------------ */

const utf8Bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

/** Blob 只认 ArrayBuffer 支撑的视图，这里复制一份，顺手把类型收干净 */
const toArrayBuffer = (bytes: Uint8Array): ArrayBuffer =>
  bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;

const utf8Text = (bytes: Uint8Array): string =>
  new TextDecoder('utf-8', { fatal: false }).decode(bytes);

const bytesToBinary = (bytes: Uint8Array): string => {
  let binary = '';
  // 一次 apply 太多参数会爆栈，分块拼
  const CHUNK = 0x80_00;
  for (let index = 0; index < bytes.length; index += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(index, index + CHUNK));
  }
  return binary;
};

const binaryToBytes = (binary: string): Uint8Array => {
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1)
    bytes[index] = binary.charCodeAt(index);
  return bytes;
};

const bytesToHex = (bytes: Uint8Array): string =>
  [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');

const hexToBytes = (input: string): Uint8Array => {
  const clean = input.replaceAll(/0x/gi, '').replaceAll(/[\s,;:_-]/g, '');
  if (!clean) return new Uint8Array(0);
  if (/[^0-9a-f]/i.test(clean)) throw new Error('Codec-Err-Hex');
  const normalized = clean.length % 2 === 0 ? clean : `0${clean}`;
  const bytes = new Uint8Array(normalized.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(
      normalized.slice(index * 2, index * 2 + 2),
      16,
    );
  }
  return bytes;
};

/** 容错的 URL 解码：整体解不了就一段一段解，再不行按字节转字符 */
export const tolerantUrlDecode = (input: string): string => {
  const text = input.replaceAll('+', '%20');
  try {
    return decodeURIComponent(text);
  } catch {
    return text.replaceAll(/(?:%[\dA-F]{2})+/gi, (chunk) => {
      try {
        return decodeURIComponent(chunk);
      } catch {
        // 残缺的百分号编码：按字节还原后交给 UTF-8 解码，坏字节显示成替换符而不是乱码
        const bytes = new Uint8Array(
          [...chunk.matchAll(/%([\dA-F]{2})/gi)].map((hit) =>
            Number.parseInt(hit[1], 16),
          ),
        );
        return utf8Text(bytes);
      }
    });
  }
};

/** 解出来像 JSON 就自动缩进，省得再手动格式化 */
export const prettifyJson = (text: string): string => {
  const trimmed = text.trim();
  if (!/^[{[]/.test(trimmed)) return text;
  try {
    return JSON.stringify(JSON.parse(trimmed), null, 2);
  } catch {
    return text;
  }
};

/* ------------------------------------------------------------------ */
/* MD5 / SHA-1                                                         */
/* ------------------------------------------------------------------ */

const MD5_SHIFTS = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5,
  9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11,
  16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15,
  21,
];

const MD5_K = Array.from(
  { length: 64 },
  (_, index) => Math.floor(Math.abs(Math.sin(index + 1)) * 4_294_967_296) >>> 0,
);

const rotateLeft = (value: number, count: number): number =>
  (value << count) | (value >>> (32 - count));

const wordToHexLE = (word: number): string => {
  let hex = '';
  for (let index = 0; index < 4; index += 1) {
    hex += ((word >>> (index * 8)) & 0xff).toString(16).padStart(2, '0');
  }
  return hex;
};

export const md5 = (text: string): string => {
  const source = utf8Bytes(text);
  const blocks = new Uint8Array((((source.length + 8) >> 6) + 1) << 6);
  blocks.set(source);
  blocks[source.length] = 0x80;
  const view = new DataView(blocks.buffer);
  view.setUint32(blocks.length - 8, (source.length * 8) >>> 0, true);
  view.setUint32(
    blocks.length - 4,
    Math.floor(source.length / 536_870_912),
    true,
  );

  let a0 = 0x67_45_23_01;
  let b0 = 0xef_cd_ab_89;
  let c0 = 0x98_ba_dc_fe;
  let d0 = 0x10_32_54_76;

  for (let offset = 0; offset < blocks.length; offset += 64) {
    const words = Array.from({ length: 16 }, (_, index) =>
      view.getUint32(offset + index * 4, true),
    );
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;

    for (let index = 0; index < 64; index += 1) {
      let mixed: number;
      let slot: number;
      if (index < 16) {
        mixed = (b & c) | (~b & d);
        slot = index;
      } else if (index < 32) {
        mixed = (d & b) | (~d & c);
        slot = (5 * index + 1) % 16;
      } else if (index < 48) {
        mixed = b ^ c ^ d;
        slot = (3 * index + 5) % 16;
      } else {
        mixed = c ^ (b | ~d);
        slot = (7 * index) % 16;
      }
      const previous = d;
      d = c;
      c = b;
      const sum = (a + mixed + MD5_K[index] + words[slot]) >>> 0;
      b = (b + rotateLeft(sum, MD5_SHIFTS[index])) >>> 0;
      a = previous;
    }

    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }

  return wordToHexLE(a0) + wordToHexLE(b0) + wordToHexLE(c0) + wordToHexLE(d0);
};

export const sha1 = (text: string): string => {
  const source = utf8Bytes(text);
  const blocks = new Uint8Array((((source.length + 8) >> 6) + 1) << 6);
  blocks.set(source);
  blocks[source.length] = 0x80;
  const view = new DataView(blocks.buffer);
  view.setUint32(
    blocks.length - 8,
    Math.floor((source.length * 8) / 4_294_967_296),
    false,
  );
  view.setUint32(blocks.length - 4, (source.length * 8) >>> 0, false);

  let h0 = 0x67_45_23_01;
  let h1 = 0xef_cd_ab_89;
  let h2 = 0x98_ba_dc_fe;
  let h3 = 0x10_32_54_76;
  let h4 = 0xc3_d2_e1_f0;

  for (let offset = 0; offset < blocks.length; offset += 64) {
    const words = Array.from({ length: 80 }, (_, index) =>
      index < 16 ? view.getUint32(offset + index * 4, false) : 0,
    );
    for (let index = 16; index < 80; index += 1) {
      const value =
        words[index - 3] ^
        words[index - 8] ^
        words[index - 14] ^
        words[index - 16];
      words[index] = rotateLeft(value, 1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;

    for (let index = 0; index < 80; index += 1) {
      let f: number;
      let k: number;
      if (index < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a_82_79_99;
      } else if (index < 40) {
        f = b ^ c ^ d;
        k = 0x6e_d9_eb_a1;
      } else if (index < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f_1b_bc_dc;
      } else {
        f = b ^ c ^ d;
        k = 0xca_62_c1_d6;
      }
      const temp = (rotateLeft(a, 5) + f + e + k + words[index]) >>> 0;
      e = d;
      d = c;
      c = rotateLeft(b, 30) >>> 0;
      b = a;
      a = temp;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
  }

  return [h0, h1, h2, h3, h4]
    .map((word) => word.toString(16).padStart(8, '0'))
    .join('');
};

/* ------------------------------------------------------------------ */
/* HTML 实体                                                           */
/* ------------------------------------------------------------------ */

/** 编码时优先用命名实体，其余走数字实体 */
const NAMED_ENTITIES: Record<string, string> = {
  '&': 'amp',
  '<': 'lt',
  '>': 'gt',
  '"': 'quot',
  "'": 'apos',
  '\u00A0': 'nbsp',
  '©': 'copy',
  '®': 'reg',
  '™': 'trade',
  '€': 'euro',
  '£': 'pound',
  '¥': 'yen',
  '¢': 'cent',
  '§': 'sect',
  '¶': 'para',
  '°': 'deg',
  '±': 'plusmn',
  '×': 'times',
  '÷': 'divide',
  '·': 'middot',
  '•': 'bull',
  '…': 'hellip',
  '—': 'mdash',
  '–': 'ndash',
  '‘': 'lsquo',
  '’': 'rsquo',
  '“': 'ldquo',
  '”': 'rdquo',
  '«': 'laquo',
  '»': 'raquo',
  '‹': 'lsaquo',
  '›': 'rsaquo',
  '†': 'dagger',
  '‡': 'Dagger',
  '‰': 'permil',
  '←': 'larr',
  '↑': 'uarr',
  '→': 'rarr',
  '↓': 'darr',
  '↔': 'harr',
  '⇐': 'lArr',
  '⇒': 'rArr',
  α: 'alpha',
  β: 'beta',
  γ: 'gamma',
  δ: 'delta',
  ε: 'epsilon',
  ζ: 'zeta',
  η: 'eta',
  θ: 'theta',
  λ: 'lambda',
  μ: 'mu',
  π: 'pi',
  ρ: 'rho',
  σ: 'sigma',
  τ: 'tau',
  φ: 'phi',
  χ: 'chi',
  ψ: 'psi',
  ω: 'omega',
  Ω: 'Omega',
  Σ: 'Sigma',
  Δ: 'Delta',
  Π: 'Pi',
  '∞': 'infin',
  '≠': 'ne',
  '≤': 'le',
  '≥': 'ge',
  '≈': 'asymp',
  '√': 'radic',
  '∑': 'sum',
  '∏': 'prod',
  '∫': 'int',
  '∂': 'part',
  '♥': 'hearts',
  '♦': 'diams',
  '♣': 'clubs',
  '♠': 'spades',
  '✓': 'check',
  '✗': 'cross',
  '★': 'starf',
  '☆': 'star',
};

const ENTITY_BY_NAME: Record<string, string> = Object.fromEntries(
  Object.entries(NAMED_ENTITIES).map(([char, name]) => [name, char]),
);

const numericEntity = (char: string): string =>
  `&#x${char.codePointAt(0)?.toString(16).toUpperCase()};`;

/** 普通编码：只动 HTML 特殊字符和非 ASCII */
export const htmlEntityEncode = (text: string): string =>
  Array.from(text)
    .map((char) => {
      const code = char.codePointAt(0) ?? 0;
      if (code < 128 && !(char in NAMED_ENTITIES)) return char;
      const name = NAMED_ENTITIES[char];
      return name ? `&${name};` : numericEntity(char);
    })
    .join('');

/** 深度编码：每个字符都转义（字母数字也不放过） */
export const htmlEntityFullEncode = (text: string): string =>
  Array.from(text)
    .map((char) => {
      const name = NAMED_ENTITIES[char];
      return name ? `&${name};` : numericEntity(char);
    })
    .join('');

/** 解码：数字实体、十六进制实体、命名实体一把梭；认不出的原样保留 */
export const htmlEntityDecode = (text: string): string =>
  text.replaceAll(
    /&(#x[\dA-F]+|#\d+|[a-z][\da-z]*);/gi,
    (whole, body: string) => {
      if (body.startsWith('#x') || body.startsWith('#X')) {
        const code = Number.parseInt(body.slice(2), 16);
        return Number.isNaN(code) ? whole : String.fromCodePoint(code);
      }
      if (body.startsWith('#')) {
        const code = Number.parseInt(body.slice(1), 10);
        return Number.isNaN(code) ? whole : String.fromCodePoint(code);
      }
      return ENTITY_BY_NAME[body] ?? whole;
    },
  );

/* ------------------------------------------------------------------ */
/* 其它单次转换                                                        */
/* ------------------------------------------------------------------ */

export const uniEncode = (text: string): string =>
  Array.from({ length: text.length }, (_, index) => text.charCodeAt(index))
    .map((code) => `\\u${code.toString(16).padStart(4, '0')}`)
    .join('');

export const uniDecode = (text: string): string =>
  text.replaceAll(/(?:\\|%|\\\\)u([\dA-F]{4})/gi, (_, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );

/** HTML 片段 → 可直接拼进 JS 的字符串数组 */
export const htmlToJs = (text: string): string => {
  const lines = text.split('\n');
  const quoted = lines
    .filter((line) => line !== '')
    .map(
      (line) => `  '${line.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`,
    );
  if (!quoted.length) return "const html = '';";
  return `const html = [\n${quoted.join(',\n')},\n].join('\\n');`;
};

export const stringEscape = (text: string): string =>
  text
    .replaceAll('\\', '\\\\')
    .replaceAll('\n', '\\n')
    .replaceAll('\r', '\\r')
    .replaceAll('\t', '\\t')
    .replaceAll('\f', '\\f')
    .replaceAll('"', '\\"')
    .replaceAll("'", "\\'");

export const stringUnescape = (text: string): string =>
  text.replaceAll(/\\(n|r|t|f|\\|"|'|u[\dA-F]{4})/gi, (whole, body: string) => {
    switch (body) {
      case 'n': {
        return '\n';
      }
      case 'r': {
        return '\r';
      }
      case 't': {
        return '\t';
      }
      case 'f': {
        return '\f';
      }
      case '\\': {
        return '\\';
      }
      case '"': {
        return '"';
      }
      case "'": {
        return "'";
      }
      default: {
        return body.toLowerCase().startsWith('u')
          ? String.fromCharCode(Number.parseInt(body.slice(1), 16))
          : whole;
      }
    }
  });

const normalizeBase64 = (input: string): string => {
  const clean = tolerantUrlDecode(input)
    .trim()
    .replace(/^data:[^,]+,/, '')
    .replaceAll(/\s+/g, '')
    .replaceAll('-', '+')
    .replaceAll('_', '/');
  return clean + '='.repeat((4 - (clean.length % 4)) % 4);
};

export const decodeBase64Bytes = (input: string): Uint8Array =>
  binaryToBytes(atob(normalizeBase64(input)));

export const urlParamsDecode = (
  text: string,
): { detail: UrlDetail | null; error: string | null } => {
  try {
    const url = new URL(text.trim());
    return {
      detail: {
        url: url.href,
        protocol: url.protocol,
        hostname: url.hostname,
        pathname: url.pathname,
        params: [...url.searchParams.entries()],
      },
      error: null,
    };
  } catch {
    return { detail: null, error: 'Codec-Err-Url' };
  }
};

export const jwtDecode = (text: string): string => {
  const parts = text.trim().split('.');
  if (parts.length < 2) throw new Error('Codec-Err-Jwt');
  const decodePart = (part: string) =>
    prettifyJson(utf8Text(decodeBase64Bytes(part)));
  const header = decodePart(parts[0]);
  const payload = decodePart(parts[1]);
  const signature = parts[2]
    ? `\n\n// Signature（不校验，仅原样展示）\n${parts[2]}`
    : '';
  return `// Header\n${header}\n\n// Payload\n${payload}${signature}`;
};

export const cookieDecode = (text: string): string => {
  const pairs: Record<string, string> = {};
  for (const chunk of text.split(';')) {
    const trimmed = chunk.trim();
    if (!trimmed) continue;
    const at = trimmed.indexOf('=');
    const key = at === -1 ? trimmed : trimmed.slice(0, at);
    const value = at === -1 ? '' : trimmed.slice(at + 1);
    pairs[tolerantUrlDecode(key)] = tolerantUrlDecode(value);
  }
  return prettifyJson(JSON.stringify(pairs));
};

/* ------------------------------------------------------------------ */
/* gzip                                                                */
/* ------------------------------------------------------------------ */

const gzipEncode = async (text: string): Promise<string> => {
  if (typeof CompressionStream === 'undefined')
    throw new Error('Codec-Err-NoGzip');
  const stream = new Blob([toArrayBuffer(utf8Bytes(text))])
    .stream()
    .pipeThrough(new CompressionStream('gzip'));
  const buffer = await new Response(stream).arrayBuffer();
  return btoa(bytesToBinary(new Uint8Array(buffer)));
};

const gzipDecode = async (text: string): Promise<string> => {
  if (typeof DecompressionStream === 'undefined')
    throw new Error('Codec-Err-NoGzip');
  const source = decodeBase64Bytes(text);
  const stream = new Blob([toArrayBuffer(source)])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'));
  return utf8Text(new Uint8Array(await new Response(stream).arrayBuffer()));
};

/* ------------------------------------------------------------------ */
/* 统一入口                                                            */
/* ------------------------------------------------------------------ */

const EMPTY: ConversionResult = { output: '', url: null, error: null };

export const convert = async (
  id: ConversionId,
  raw: string,
): Promise<ConversionResult> => {
  if (!raw) return EMPTY;
  try {
    switch (id) {
      case 'uniEncode': {
        return { ...EMPTY, output: uniEncode(raw) };
      }
      case 'uniDecode': {
        return { ...EMPTY, output: prettifyJson(uniDecode(raw)) };
      }
      case 'urlEncode': {
        return { ...EMPTY, output: encodeURIComponent(raw) };
      }
      case 'urlDecode': {
        return { ...EMPTY, output: prettifyJson(tolerantUrlDecode(raw)) };
      }
      case 'utf16Encode': {
        return {
          ...EMPTY,
          output: encodeURIComponent(raw).replaceAll('%', '\\x'),
        };
      }
      case 'utf16Decode': {
        return {
          ...EMPTY,
          output: prettifyJson(tolerantUrlDecode(raw.replaceAll('\\x', '%'))),
        };
      }
      case 'base64Encode': {
        return { ...EMPTY, output: btoa(bytesToBinary(utf8Bytes(raw))) };
      }
      case 'base64Decode': {
        return {
          ...EMPTY,
          output: prettifyJson(utf8Text(decodeBase64Bytes(raw))),
        };
      }
      case 'md5': {
        return { ...EMPTY, output: md5(raw) };
      }
      case 'sha1': {
        return { ...EMPTY, output: sha1(raw) };
      }
      case 'hexEncode': {
        return { ...EMPTY, output: bytesToHex(utf8Bytes(raw)) };
      }
      case 'hexDecode': {
        return { ...EMPTY, output: prettifyJson(utf8Text(hexToBytes(raw))) };
      }
      case 'htmlEntityEncode': {
        return { ...EMPTY, output: htmlEntityEncode(raw) };
      }
      case 'htmlEntityFullEncode': {
        return { ...EMPTY, output: htmlEntityFullEncode(raw) };
      }
      case 'htmlEntityDecode': {
        return { ...EMPTY, output: htmlEntityDecode(raw) };
      }
      case 'html2js': {
        return { ...EMPTY, output: htmlToJs(raw) };
      }
      case 'stringEscape': {
        return { ...EMPTY, output: stringEscape(raw) };
      }
      case 'stringUnescape': {
        return { ...EMPTY, output: stringUnescape(raw) };
      }
      case 'urlParamsDecode': {
        const { detail, error } = urlParamsDecode(raw);
        return { ...EMPTY, url: detail, error };
      }
      case 'jwtDecode': {
        return { ...EMPTY, output: jwtDecode(raw) };
      }
      case 'cookieDecode': {
        return { ...EMPTY, output: cookieDecode(raw) };
      }
      case 'gzipEncode': {
        return { ...EMPTY, output: await gzipEncode(raw) };
      }
      case 'gzipDecode': {
        return { ...EMPTY, output: await gzipDecode(raw) };
      }
      default: {
        return EMPTY;
      }
    }
  } catch (error) {
    return {
      ...EMPTY,
      error: error instanceof Error ? error.message : String(error),
    };
  }
};
