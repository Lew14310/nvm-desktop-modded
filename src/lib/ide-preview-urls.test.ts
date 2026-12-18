import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  clearIdePreviewUrls,
  findLocalPreviewUrls,
  getIdePreviewUrls,
  recordTerminalPreviewOutput,
  stripTerminalAnsi,
  subscribeIdePreviewUrls,
} from './ide-preview-urls';

const PROJECT = '/tmp/demo-project';
const OTHER = '/tmp/other-project';

afterEach(() => {
  clearIdePreviewUrls(PROJECT);
  clearIdePreviewUrls(OTHER);
});

describe('ide-preview-urls', () => {
  it('strips ANSI escape sequences', () => {
    expect(stripTerminalAnsi('\u001b[32mLocal\u001b[0m')).toBe('Local');
  });

  it('finds local dev server urls and ignores LAN / invalid ports', () => {
    const found = findLocalPreviewUrls(
      [
        '  VITE v5.0.0  ready in 300 ms',
        '  ➜  Local:   \u001b[36mhttp://localhost:5173/\u001b[0m',
        '  ➜  Network: http://192.168.1.8:5173/',
        '  ·  http://127.0.0.1:3000/app,',
        '  ·  http://0.0.0.0:8080/',
        '  ·  http://localhost:80/',
        '  ·  http://localhost:99999/',
      ].join('\n'),
    );
    expect(found).toEqual([
      { url: 'http://localhost:5173', host: 'localhost:5173' },
      { url: 'http://127.0.0.1:3000/app', host: '127.0.0.1:3000' },
      { url: 'http://localhost:8080', host: 'localhost:8080' },
    ]);
  });

  it('handles urls split across terminal chunks and keeps latest last', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeIdePreviewUrls(listener);
    recordTerminalPreviewOutput(PROJECT, '  ➜  Local:   http://localhost:51');
    expect(getIdePreviewUrls(PROJECT)).toEqual([]);
    recordTerminalPreviewOutput(PROJECT, '73/\r\n');
    expect(getIdePreviewUrls(PROJECT)).toEqual([
      { url: 'http://localhost:5173', host: 'localhost:5173' },
    ]);
    expect(listener).toHaveBeenCalledTimes(1);
    // 重复输出同一地址不重复通知
    recordTerminalPreviewOutput(PROJECT, 'ready\r\n');
    expect(listener).toHaveBeenCalledTimes(1);
    recordTerminalPreviewOutput(PROJECT, '  Local: http://localhost:3000/');
    expect(getIdePreviewUrls(PROJECT).map((item) => item.url)).toEqual([
      'http://localhost:5173',
      'http://localhost:3000',
    ]);
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    // 其它项目互不影响
    expect(getIdePreviewUrls(OTHER)).toEqual([]);
  });
});
