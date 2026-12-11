/**
 * 三个参考游戏的本地静态服务（零依赖）。
 * 用法：pnpm games   或   node scripts/games-server.mjs
 * 游戏源码放在 refs/ 下，已被 .gitignore 忽略，不会进构建产物。
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';

const ROOT = resolve('refs');
const PORT = Number(process.env.GAMES_PORT ?? 4321);

const GAMES = [
  ['/xixing-yunyou/', '西行云游（西游 · 回合挂机）'],
  ['/xiuxian-idle/', '修仙挂机（单文件极简）'],
  ['/diablo-idle/', '暗黑挂机（2.5D 地牢）'],
];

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

createServer(async (req, res) => {
  const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
  const target = resolve(
    join(ROOT, url.endsWith('/') ? `${url}index.html` : url),
  );
  // 目录穿越防护：解析后的路径必须仍在 refs/ 内
  if (
    target !== ROOT &&
    !target.startsWith(ROOT + (process.platform === 'win32' ? '\\' : '/'))
  ) {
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
}).listen(PORT, '127.0.0.1', () => {
  console.log(`\n三个参考游戏已启动：http://127.0.0.1:${PORT}\n`);
  for (const [path, name] of GAMES) {
    console.log(`  ${name.padEnd(26, ' ')} http://127.0.0.1:${PORT}${path}`);
  }
  console.log('\nCtrl+C 停止。源码在 refs/ 下，不受主项目构建影响。\n');
});
