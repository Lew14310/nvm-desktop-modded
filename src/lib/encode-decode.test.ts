import { describe, expect, it } from 'vitest';

import {
  CONVERSIONS,
  convert,
  cookieDecode,
  decodeBase64Bytes,
  htmlEntityDecode,
  htmlEntityEncode,
  htmlEntityFullEncode,
  htmlToJs,
  jwtDecode,
  md5,
  sha1,
  stringEscape,
  stringUnescape,
  tolerantUrlDecode,
  uniDecode,
  uniEncode,
  urlParamsDecode,
} from './encode-decode';

/** 固定向量：空串 / 短串 / 长串 / 多字节，覆盖填充与 UTF-8 两条路径 */
const VECTORS: { text: string; md5: string; sha1: string }[] = [
  {
    text: '',
    md5: 'd41d8cd98f00b204e9800998ecf8427e',
    sha1: 'da39a3ee5e6b4b0d3255bfef95601890afd80709',
  },
  {
    text: 'abc',
    md5: '900150983cd24fb0d6963f7d28e17f72',
    sha1: 'a9993e364706816aba3e25717850c26c9cd0d89d',
  },
  {
    text: 'The quick brown fox jumps over the lazy dog',
    md5: '9e107d9d372bb6826bd81d3542a419d6',
    sha1: '2fd4e1c67a2d28fced849ee1bb76e7391b93eb12',
  },
  {
    text: '中文和 emoji 🚀 一起进哈希',
    md5: 'af485864cd31683e2d135eb808954bf8',
    sha1: 'a15bd417ecb3a4d8cee650bc6ee488f203b32dd7',
  },
  {
    text: 'a'.repeat(1000),
    md5: 'cabe45dcc9ae5b66ba86600cca6b8ba8',
    sha1: '291e9a6c66994949b57ba5e650361e98fc36b1ba',
  },
];

describe('md5 / sha1', () => {
  it.each(VECTORS)(
    '哈希与标准向量一致：$text',
    ({ text, md5: expectedMd5, sha1: expectedSha1 }) => {
      expect(md5(text)).toBe(expectedMd5);
      expect(sha1(text)).toBe(expectedSha1);
    },
  );

  it('输出固定长度', () => {
    expect(md5('x')).toHaveLength(32);
    expect(sha1('x')).toHaveLength(40);
  });
});

describe('convert 编解码', () => {
  it('Unicode 编码每个字符都给四位十六进制', () => {
    expect(uniEncode('A中')).toBe('\\u0041\\u4e2d');
    expect(uniDecode('\\u0041\\u4e2d')).toBe('A中');
  });

  it('Unicode 解码认得 %u 与 \\U 两种写法', () => {
    expect(uniDecode('%u4e2d')).toBe('中');
    expect(uniDecode('\\U4e2d')).toBe('中');
  });

  it('URL 编码解码往返一致', async () => {
    const source = 'a b&c=中文/值?1';
    const encoded = await convert('urlEncode', source);
    expect(encoded.output).toBe(encodeURIComponent(source));
    const decoded = await convert('urlDecode', encoded.output);
    expect(decoded.output).toBe(source);
  });

  it('UTF16 编码就是把 % 换成 \\x', async () => {
    const encoded = await convert('utf16Encode', '中');
    expect(encoded.output).toBe('\\xE4\\xB8\\xAD');
    const decoded = await convert('utf16Decode', encoded.output);
    expect(decoded.output).toBe('中');
  });

  it('Base64 按 UTF-8 字节编码，中文不乱码', async () => {
    const encoded = await convert('base64Encode', '中文');
    expect(encoded.output).toBe('5Lit5paH');
    const decoded = await convert('base64Decode', encoded.output);
    expect(decoded.output).toBe('中文');
  });

  it('Base64 解码容忍 URL-safe 与缺失填充', async () => {
    expect((await convert('base64Decode', '5Lit5paH')).output).toBe('中文');
    expect((await convert('base64Decode', 'aGk')).output).toBe('hi');
    expect(decodeBase64Bytes('aGk').length).toBe(2);
  });

  it('Base64 解出来的 JSON 会被缩进', async () => {
    expect((await convert('base64Decode', 'eyJhIjoxfQ==')).output).toBe(
      '{\n  "a": 1\n}',
    );
  });

  it('Hex 编解码按 UTF-8 字节往返', async () => {
    const encoded = await convert('hexEncode', 'A中');
    expect(encoded.output).toBe('41e4b8ad');
    expect((await convert('hexDecode', '41 e4-b8:ad')).output).toBe('A中');
  });

  it('Hex 解码遇到非法字符给出 i18n key', async () => {
    expect((await convert('hexDecode', 'zz')).error).toBe('Codec-Err-Hex');
  });

  it('HTML 实体普通编码只动特殊字符与非 ASCII', () => {
    expect(htmlEntityEncode('<a href="x">中</a>')).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#x4E2D;&lt;/a&gt;',
    );
  });

  it('HTML 实体深度编码把字母也转掉', () => {
    expect(htmlEntityFullEncode('A&')).toBe('&#x41;&amp;');
  });

  it('HTML 实体解码认得命名、十进制与十六进制', () => {
    expect(htmlEntityDecode('&lt;a&gt; &amp; &#20013; &#x4E2D; &nbsp;')).toBe(
      '<a> & 中 中 \u00A0',
    );
    expect(htmlEntityDecode('&unknown;')).toBe('&unknown;');
  });

  it('HTML 转 JS 生成可运行的字符串数组', async () => {
    const code = htmlToJs("<div>\n  it's\n</div>");
    expect(code).toContain("'<div>'");
    expect(code).toContain("'  it\\'s'");
    expect(code.endsWith(".join('\\n');")).toBe(true);
    expect((await convert('html2js', 'a\nb')).output).toContain("'a',");
  });

  it('字符串转义与去转义互逆', () => {
    const source = 'a\nb\t"c"\\d\'e';
    expect(stringUnescape(stringEscape(source))).toBe(source);
    expect(stringEscape('a\n')).toBe('a\\n');
  });

  it('JWT 解码出 header 与 payload', () => {
    const header = 'eyJhbGciOiJIUzI1NiJ9';
    const payload = 'eyJzdWIiOiIxIn0';
    const output = jwtDecode(`${header}.${payload}.sig`);
    expect(output).toContain('// Header');
    expect(output).toContain('"alg": "HS256"');
    expect(output).toContain('"sub": "1"');
    expect(output).toContain('sig');
  });

  it('JWT 段数不够直接报错', () => {
    expect(() => jwtDecode('only-one-part')).toThrow(/Codec-Err-Jwt/);
  });

  it('Cookie 字符串转成 JSON 对象', () => {
    const output = JSON.parse(cookieDecode('a=1; b=%E4%B8%AD ; c')) as Record<
      string,
      string
    >;
    expect(output).toEqual({ a: '1', b: '中', c: '' });
  });

  it('URL 参数解析给出协议域名路径与参数', () => {
    const { detail } = urlParamsDecode('https://a.com/x?k=1&k=2#h');
    expect(detail?.protocol).toBe('https:');
    expect(detail?.hostname).toBe('a.com');
    expect(detail?.pathname).toBe('/x');
    expect(detail?.params).toEqual([
      ['k', '1'],
      ['k', '2'],
    ]);
    expect(urlParamsDecode('x').error).toBe('Codec-Err-Url');
  });

  it('容错 URL 解码遇到残缺百分号不炸', () => {
    // 残缺的尾部按 UTF-8 解不了，显示成替换符；完整部分照常还原
    expect(tolerantUrlDecode('%E4%B8%AD%E6')).toBe('中\uFFFD');
    expect(tolerantUrlDecode('a+b')).toBe('a b');
  });

  it('gzip 往返', async () => {
    const encoded = await convert('gzipEncode', '重复内容 repeated content');
    expect(encoded.error).toBeNull();
    const decoded = await convert('gzipDecode', encoded.output);
    expect(decoded.output).toBe('重复内容 repeated content');
  });

  it('空输入直接返回空结果', async () => {
    const result = await convert('md5', '');
    expect(result).toEqual({ output: '', url: null, error: null });
  });
});

describe('方法清单', () => {
  it('每个方法都有唯一 id，且 label 是 i18n key', () => {
    const ids = CONVERSIONS.map((option) => option.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(
      CONVERSIONS.every((option) => option.label.startsWith('Codec-')),
    ).toBe(true);
  });

  it('编码 12 个、解码 11 个', () => {
    expect(
      CONVERSIONS.filter((option) => option.side === 'encode'),
    ).toHaveLength(12);
    expect(
      CONVERSIONS.filter((option) => option.side === 'decode'),
    ).toHaveLength(11);
  });
});
