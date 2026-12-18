/**
 * 图片资源识别：这些后缀不按文本打开 Monaco，而是走图片预览标签。
 */
import { extensionOf } from './web-ide';

const IMAGE_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  svg: 'image/svg+xml',
  avif: 'image/avif',
};

export function imageMimeForPath(path: string): string | null {
  return IMAGE_MIME[extensionOf(path)] ?? null;
}

export function isImagePath(path: string): boolean {
  return imageMimeForPath(path) !== null;
}
