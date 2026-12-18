import { describe, expect, it } from 'vitest';

import { imageMimeForPath, isImagePath } from './ide-media';

describe('ide-media', () => {
  it('recognizes common image formats and svg', () => {
    expect(imageMimeForPath('/proj/src/logo.PNG')).toBe('image/png');
    expect(imageMimeForPath('C:\\proj\\assets\\hero.jpeg')).toBe('image/jpeg');
    expect(imageMimeForPath('/proj/icon.svg')).toBe('image/svg+xml');
    expect(imageMimeForPath('/proj/anim.webp')).toBe('image/webp');
    expect(isImagePath('/proj/a.avif')).toBe(true);
  });

  it('ignores text files and dot files', () => {
    expect(imageMimeForPath('/proj/src/main.ts')).toBeNull();
    expect(isImagePath('/proj/.png')).toBe(false);
    expect(isImagePath('/proj/readme')).toBe(false);
  });
});
