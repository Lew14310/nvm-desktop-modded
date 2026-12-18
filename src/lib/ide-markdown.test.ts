import { describe, expect, it } from 'vitest';

import {
  isExternalMarkdownSrc,
  normalizeLocalPath,
  resolveMarkdownAssetPath,
} from './ide-markdown';

describe('ide-markdown', () => {
  it('distinguishes remote urls, data urls, anchors and local paths', () => {
    expect(isExternalMarkdownSrc('https://example.com/a.png')).toBe(true);
    expect(isExternalMarkdownSrc('http://example.com/a.png')).toBe(true);
    expect(isExternalMarkdownSrc('//cdn.example.com/a.png')).toBe(true);
    expect(isExternalMarkdownSrc('data:image/png;base64,xx')).toBe(true);
    expect(isExternalMarkdownSrc('#section')).toBe(true);
    expect(isExternalMarkdownSrc('')).toBe(true);
    expect(isExternalMarkdownSrc('./docs/images/fork/versions.jpg')).toBe(
      false,
    );
    expect(isExternalMarkdownSrc('../a.png')).toBe(false);
    expect(isExternalMarkdownSrc('C:\\docs\\a.png')).toBe(false);
  });

  it('normalizes . and .. segments with forward slashes', () => {
    expect(normalizeLocalPath('C:\\proj\\src/./a/../b.png')).toBe(
      'C:/proj/src/b.png',
    );
    expect(normalizeLocalPath('/proj/docs/../img/a.png')).toBe(
      '/proj/img/a.png',
    );
    expect(normalizeLocalPath('C:\\proj\\..\\b.png')).toBe('C:/b.png');
  });

  it('resolves relative markdown images against the markdown directory', () => {
    expect(
      resolveMarkdownAssetPath(
        'C:\\proj\\README.md',
        './docs/images/fork/versions.jpg',
        'C:\\proj',
      ),
    ).toBe('C:/proj/docs/images/fork/versions.jpg');
    expect(
      resolveMarkdownAssetPath(
        'C:\\proj\\docs\\guide.md',
        '../images/a.png',
        'C:\\proj',
      ),
    ).toBe('C:/proj/images/a.png');
    expect(
      resolveMarkdownAssetPath('/work/proj/README.md', './docs/a.png'),
    ).toBe('/work/proj/docs/a.png');
  });

  it('resolves root-relative paths against the workspace root', () => {
    expect(
      resolveMarkdownAssetPath(
        'C:\\proj\\README.md',
        '/docs/a.png',
        'C:\\proj',
      ),
    ).toBe('C:/proj/docs/a.png');
    expect(resolveMarkdownAssetPath('C:\\proj\\README.md', '/docs/a.png')).toBe(
      null,
    );
  });

  it('strips query / hash and decodes uri escapes', () => {
    expect(
      resolveMarkdownAssetPath(
        '/work/proj/README.md',
        './docs/a.png?raw=1#preview',
      ),
    ).toBe('/work/proj/docs/a.png');
    expect(
      resolveMarkdownAssetPath(
        '/work/proj/README.md',
        './docs/%E4%B8%AD%E6%96%87.png',
      ),
    ).toBe('/work/proj/docs/中文.png');
  });

  it('ignores remote urls and empty paths', () => {
    expect(
      resolveMarkdownAssetPath(
        '/work/proj/README.md',
        'https://example.com/a.png',
      ),
    ).toBeNull();
    expect(
      resolveMarkdownAssetPath(
        '/work/proj/README.md',
        'data:image/png;base64,x',
      ),
    ).toBeNull();
    expect(resolveMarkdownAssetPath('/work/proj/README.md', '')).toBeNull();
    expect(resolveMarkdownAssetPath('', './a.png')).toBeNull();
  });
});
