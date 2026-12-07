import { toString as qrToString } from 'qrcode';
import type { QRCodeErrorCorrectionLevel } from 'qrcode';

/** 二维码内容上限参考：字节模式下 version 40 + L 级约 2953 字节，留点余量 */
export const MAX_QR_TEXT = 2_000;

export interface BarcodeFormat {
  /** JsBarcode 的格式名，也是 Select 的 value */
  id: 'CODE128' | 'CODE39' | 'CODE93' | 'EAN13' | 'EAN8' | 'UPC' | 'ITF14';
  /** i18n key */
  label: string;
  sample: string;
  pattern: RegExp;
  /** 内容要求的 i18n key */
  hint: string;
}

/**
 * 一维码格式表。
 * pattern 只做「能不能出图」的粗筛，真正的位数校验（校验位、字符集）
 * 交给 JsBarcode，它抛的错再原样回给用户。
 */
export const BARCODE_FORMATS: BarcodeFormat[] = [
  {
    id: 'CODE128',
    label: 'Qr-Format-Code128',
    sample: 'NVMD-2024-0001',
    pattern: /^[\x20-\x7E]+$/,
    hint: 'Qr-Hint-Code128',
  },
  {
    id: 'CODE39',
    label: 'Qr-Format-Code39',
    sample: 'NVMD-39',
    pattern: /^[0-9A-Z\-. $/+%]+$/,
    hint: 'Qr-Hint-Code39',
  },
  {
    id: 'CODE93',
    label: 'Qr-Format-Code93',
    sample: 'NVMD-93',
    pattern: /^[\x20-\x7E]+$/,
    hint: 'Qr-Hint-Code93',
  },
  {
    id: 'EAN13',
    label: 'Qr-Format-Ean13',
    sample: '690123456789',
    pattern: /^\d{12,13}$/,
    hint: 'Qr-Hint-Ean13',
  },
  {
    id: 'EAN8',
    label: 'Qr-Format-Ean8',
    sample: '1234567',
    pattern: /^\d{7,8}$/,
    hint: 'Qr-Hint-Ean8',
  },
  {
    id: 'UPC',
    label: 'Qr-Format-Upc',
    sample: '12345678901',
    pattern: /^\d{11,12}$/,
    hint: 'Qr-Hint-Upc',
  },
  {
    id: 'ITF14',
    label: 'Qr-Format-Itf14',
    sample: '1234567890123',
    pattern: /^\d{13,14}$/,
    hint: 'Qr-Hint-Itf14',
  },
];

export const QR_ERROR_LEVELS: {
  id: QRCodeErrorCorrectionLevel;
  label: string;
  hint: string;
}[] = [
  { id: 'L', label: 'Qr-Ecc-L', hint: '7%' },
  { id: 'M', label: 'Qr-Ecc-M', hint: '15%' },
  { id: 'Q', label: 'Qr-Ecc-Q', hint: '25%' },
  { id: 'H', label: 'Qr-Ecc-H', hint: '30%' },
];

export interface QrSvgOptions {
  text: string;
  /** 输出 SVG 的 width/height，只影响默认显示尺寸，viewBox 保持模块坐标 */
  size: number;
  /** 静区宽度，单位是模块数 */
  margin: number;
  dark: string;
  light: string;
  level: QRCodeErrorCorrectionLevel;
}

/** 校验一维码内容，返回 i18n key（null 表示通过） */
export function validateBarcode(
  formatId: BarcodeFormat['id'],
  value: string,
): string | null {
  const text = value.trim();
  if (!text) return 'Qr-Err-Empty';
  const format = BARCODE_FORMATS.find((item) => item.id === formatId);
  if (!format) return 'Qr-Err-Format';
  return format.pattern.test(text) ? null : format.hint;
}

/**
 * 生成二维码 SVG。
 * 走 SVG 而不是 PNG：矢量图放大不糊，也不用把 canvas 拖进来。
 */
export async function buildQrSvg(options: QrSvgOptions): Promise<string> {
  const text = options.text;
  if (!text) throw new Error('Qr-Err-Empty');
  if (text.length > MAX_QR_TEXT) throw new Error('Qr-Err-Too-Long');

  return qrToString(text, {
    type: 'svg',
    errorCorrectionLevel: options.level,
    margin: options.margin,
    width: options.size,
    color: { dark: options.dark, light: options.light },
  });
}

/** SVG 的 viewBox 边长（= 模块数 + 两侧静区），拿不到就退 0 */
export function svgViewBoxSide(svg: string): number {
  const matched = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  if (!matched) return 0;
  const width = Number(matched[1]);
  const height = Number(matched[2]);
  if (!Number.isFinite(width) || !Number.isFinite(height)) return 0;
  return Math.min(width, height);
}

/**
 * 往二维码中心塞一个图标。
 * 二维码是 path 画的，直接插 `<image>` 就是叠一层——中间的白色圆角底
 * 是为了让图标和模块之间留出对比，别让码点糊在图标边上。
 */
export function injectCenterLogo(
  svg: string,
  dataUrl: string,
  ratio = 0.22,
): string {
  if (!dataUrl) return svg;
  const side = svgViewBoxSide(svg);
  if (side <= 0) return svg;

  const box = Math.round(side * Math.min(Math.max(ratio, 0.1), 0.3));
  const offset = (side - box) / 2;
  const pad = Math.max(1, Math.round(box * 0.08));
  const rect = `<rect x="${offset - pad}" y="${offset - pad}" width="${box + pad * 2}" height="${box + pad * 2}" rx="${Math.round(box * 0.18)}" fill="#ffffff"/>`;
  const image = `<image x="${offset}" y="${offset}" width="${box}" height="${box}" href="${dataUrl}" preserveAspectRatio="xMidYMid meet"/>`;

  const closed = svg.lastIndexOf('</svg>');
  if (closed < 0) return svg;
  return `${svg.slice(0, closed)}${rect}${image}${svg.slice(closed)}`;
}

/** SVG 源码 → 可以直接塞给 <img src> 的 data URI */
export function svgToDataUri(svg: string): string {
  if (!svg) return '';
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * 把容器里的 <svg> 序列化成独立文件能用的字符串。
 * jsbarcode 是 `createElementNS` 建的节点，`outerHTML` 不保证带 xmlns，
 * 缺了它单独打开这个文件就是一片白。
 */
export function serializeSvgElement(element: SVGSVGElement): string {
  const clone = element.cloneNode(true) as SVGSVGElement;
  if (!clone.getAttribute('xmlns')) {
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  }
  return new XMLSerializer().serializeToString(clone);
}

type JsBarcodeCallable = (
  element: Element | object,
  data: string,
  options?: Record<string, unknown>,
) => void;

/**
 * jsbarcode 是 `export =` 的 CJS 包，项目没开 esModuleInterop，
 * 默认导入过不了类型检查，只能动态 import 后自己挑 default。
 */
export async function loadJsBarcode(): Promise<JsBarcodeCallable> {
  const loaded: unknown = await import('jsbarcode');
  const resolved = loaded as
    | JsBarcodeCallable
    | { default?: JsBarcodeCallable };
  if (typeof resolved === 'function') return resolved;
  if (resolved.default) return resolved.default;
  throw new Error('JsBarcode 加载失败');
}

export interface BarcodeOptions {
  format: BarcodeFormat['id'];
  lineColor: string;
  background: string;
  displayValue: boolean;
  /** 单条模块宽度，JsBarcode 里叫 width */
  barWidth: number;
  height: number;
  fontSize: number;
  margin: number;
}

export function toJsBarcodeOptions(
  options: BarcodeOptions,
): Record<string, unknown> {
  return {
    format: options.format,
    lineColor: options.lineColor,
    background: options.background,
    displayValue: options.displayValue,
    width: options.barWidth,
    height: options.height,
    fontSize: options.fontSize,
    margin: options.margin,
    font: 'monospace',
    textMargin: 2,
  };
}

/** 用离屏 SVG 元素让 JsBarcode 画一次，再把结果当字符串返回 */
export async function buildBarcodeSvg(
  value: string,
  options: BarcodeOptions,
): Promise<string> {
  const invalid = validateBarcode(options.format, value);
  if (invalid) throw new Error(invalid);

  const JsBarcode = await loadJsBarcode();
  const element = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  JsBarcode(element, value.trim(), toJsBarcodeOptions(options));
  return serializeSvgElement(element as SVGSVGElement);
}
