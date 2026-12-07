import { describe, expect, it } from 'vitest';

import {
  BARCODE_FORMATS,
  MAX_QR_TEXT,
  QR_ERROR_LEVELS,
  buildQrSvg,
  injectCenterLogo,
  svgToDataUri,
  svgViewBoxSide,
  toJsBarcodeOptions,
  validateBarcode,
} from './qr-code';

describe('validateBarcode', () => {
  it('空内容先拦住', () => {
    expect(validateBarcode('CODE128', '   ')).toBe('Qr-Err-Empty');
  });

  it('CODE39 不收小写', () => {
    expect(validateBarcode('CODE39', 'ABC-39')).toBeNull();
    expect(validateBarcode('CODE39', 'abc')).toBe('Qr-Hint-Code39');
  });

  it('EAN13 只收 12/13 位数字', () => {
    expect(validateBarcode('EAN13', '690123456789')).toBeNull();
    expect(validateBarcode('EAN13', '6901234567890')).toBeNull();
    expect(validateBarcode('EAN13', '69012345678')).toBe('Qr-Hint-Ean13');
    expect(validateBarcode('EAN13', '69012345678a')).toBe('Qr-Hint-Ean13');
  });

  it('ITF14 只收 13/14 位数字', () => {
    expect(validateBarcode('ITF14', '1234567890123')).toBeNull();
    expect(validateBarcode('ITF14', '123456789012')).toBe('Qr-Hint-Itf14');
  });

  it('未知格式照样报错而不是放行', () => {
    // 故意传一个不在表里的格式，模拟调用方拼错
    expect(validateBarcode('CODE11' as never, '123')).toBe('Qr-Err-Format');
  });

  it('每个格式自带的示样都能过自己的校验', () => {
    for (const format of BARCODE_FORMATS) {
      expect(validateBarcode(format.id, format.sample)).toBeNull();
    }
  });

  it('格式 id 不重复', () => {
    const ids = BARCODE_FORMATS.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('buildQrSvg', () => {
  it('生成带 viewBox 的 SVG', async () => {
    const svg = await buildQrSvg({
      text: 'https://example.com',
      size: 256,
      margin: 2,
      dark: '#111827',
      light: '#ffffff',
      level: 'M',
    });
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('viewBox="0 0 ');
    expect(svg).toContain('width="256"');
    expect(svg).toContain('#111827');
  });

  it('内容为空直接抛错误码', async () => {
    await expect(
      buildQrSvg({
        text: '',
        size: 256,
        margin: 2,
        dark: '#000000',
        light: '#ffffff',
        level: 'M',
      }),
    ).rejects.toThrow('Qr-Err-Empty');
  });

  it('超过上限抛 Qr-Err-Too-Long', async () => {
    await expect(
      buildQrSvg({
        text: 'a'.repeat(MAX_QR_TEXT + 1),
        size: 256,
        margin: 2,
        dark: '#000000',
        light: '#ffffff',
        level: 'M',
      }),
    ).rejects.toThrow('Qr-Err-Too-Long');
  });

  it('静区越大 viewBox 越大', async () => {
    const small = await buildQrSvg({
      text: 'nvmd',
      size: 256,
      margin: 0,
      dark: '#000000',
      light: '#ffffff',
      level: 'M',
    });
    const large = await buildQrSvg({
      text: 'nvmd',
      size: 256,
      margin: 4,
      dark: '#000000',
      light: '#ffffff',
      level: 'M',
    });
    expect(svgViewBoxSide(large)).toBe(svgViewBoxSide(small) + 8);
  });

  it('容错级别越高模块越密', async () => {
    const low = await buildQrSvg({
      text: 'https://example.com/very/long/path',
      size: 256,
      margin: 2,
      dark: '#000000',
      light: '#ffffff',
      level: 'L',
    });
    const high = await buildQrSvg({
      text: 'https://example.com/very/long/path',
      size: 256,
      margin: 2,
      dark: '#000000',
      light: '#ffffff',
      level: 'H',
    });
    expect(svgViewBoxSide(high)).toBeGreaterThan(svgViewBoxSide(low));
  });
});

describe('svgViewBoxSide', () => {
  it('取短边', () => {
    expect(svgViewBoxSide('<svg viewBox="0 0 33 33"></svg>')).toBe(33);
  });

  it('拿不到就退 0', () => {
    expect(svgViewBoxSide('<svg></svg>')).toBe(0);
    expect(svgViewBoxSide('<svg viewBox="0 0 x 33"></svg>')).toBe(0);
  });
});

describe('injectCenterLogo', () => {
  const svg = '<svg viewBox="0 0 100 100" width="100"></svg>';

  it('塞进白底和图片', () => {
    const patched = injectCenterLogo(svg, 'data:image/png;base64,AAAA', 0.2);
    expect(patched).toContain('<rect');
    expect(patched).toContain('data:image/png;base64,AAAA');
    expect(patched.indexOf('<rect')).toBeLessThan(patched.indexOf('<image'));
    // </svg> 必须还是最后一个标签
    expect(patched.endsWith('</svg>')).toBe(true);
  });

  it('图标边长按比例算，且不超过 30%', () => {
    const patched = injectCenterLogo(svg, 'data:x', 0.9);
    expect(patched).toContain('width="30"');
  });

  it('没有图标就原样返回', () => {
    expect(injectCenterLogo(svg, '')).toBe(svg);
  });

  it('viewBox 解析不出来时不动它', () => {
    const broken = '<svg></svg>';
    expect(injectCenterLogo(broken, 'data:x')).toBe(broken);
  });
});

describe('svgToDataUri', () => {
  it('把 # 和引号编码掉', () => {
    const uri = svgToDataUri('<svg fill="#fff"></svg>');
    expect(uri.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    expect(uri).toContain('%23fff');
    expect(uri).not.toContain('#');
  });

  it('空串给空串，别给半截 data URI', () => {
    expect(svgToDataUri('')).toBe('');
  });
});

describe('toJsBarcodeOptions', () => {
  it('把内部字段映射成 jsbarcode 的字段名', () => {
    const options = toJsBarcodeOptions({
      format: 'CODE128',
      lineColor: '#000000',
      background: '#ffffff',
      displayValue: true,
      barWidth: 2,
      height: 80,
      fontSize: 14,
      margin: 8,
    });
    expect(options).toMatchObject({
      format: 'CODE128',
      lineColor: '#000000',
      background: '#ffffff',
      displayValue: true,
      width: 2,
      height: 80,
      fontSize: 14,
      margin: 8,
    });
    // jsbarcode 不认 barWidth，别把这个内部名漏出去
    expect(options).not.toHaveProperty('barWidth');
  });
});

describe('QR_ERROR_LEVELS', () => {
  it('四级都在，且顺序由低到高', () => {
    expect(QR_ERROR_LEVELS.map((item) => item.id)).toEqual([
      'L',
      'M',
      'Q',
      'H',
    ]);
  });
});
