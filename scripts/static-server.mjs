/**
 * 零依赖静态文件服务，供本地跑参考游戏 / 内置游戏用。
 * 只监听 127.0.0.1，带目录穿越防护，不走 Vite 的 SPA 回退。
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.ico': 'image/x-icon',
};

export function startStaticServer(rootDir, port, { onBusy } = {}) {
  const ROOT = resolve(rootDir);

  const server = createServer(async (req, res) => {
    const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
    const target = resolve(
      join(ROOT, url.endsWith('/') ? `${url}index.html` : url),
    );

    // 目录穿越防护：解析后的路径必须仍在 root 内
    if (target !== ROOT && !target.startsWith(ROOT + sep)) {
      res.writeHead(403).end('forbidden');
      return;
    }

    try {
      const buf = await readFile(target);
      res.writeHead(200, {
        'content-type':
          MIME[extname(target).toLowerCase()] ?? 'application/octet-stream',
        'cache-control': 'no-cache',
      });
      res.end(buf);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(`404 ${url}`);
    }
  });

  // 端口被占用交给调用方决定：CLI 退出，dev 插件只提示（可能上一轮 dev 还没退干净）
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      onBusy?.(port);
      return;
    }
    throw err;
  });

  server.listen(port, '127.0.0.1');
  return server;
}
