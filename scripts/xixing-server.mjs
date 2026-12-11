/**
 * 《西行云游》独立静态服务。
 *
 * 为什么不放在 Vite 的 public 下直接访问：Vite 的 SPA 回退以 root='src' 判定，
 * /games/... 不在 src 内，浏览器（Accept: text/html）请求会被回退成应用自己的
 * index.html，iframe 里看到的就是主界面。所以让它单独占一个端口。
 *
 * 用法：node scripts/xixing-server.mjs   （端口用 XIXING_PORT 覆盖，默认 4319）
 * 开发时由 vite.config.ts 里的插件自动拉起，无需手动执行。
 */
import { startStaticServer } from './static-server.mjs';

const PORT = Number(process.env.XIXING_PORT ?? 4319);
const ROOT = 'public/games/xixing-yunyou';

startStaticServer(ROOT, PORT, {
  onBusy: () => {
    console.log(
      `端口 ${PORT} 已被占用，可能已有实例在跑：http://127.0.0.1:${PORT}/`,
    );
    process.exit(0);
  },
}).on('listening', () => {
  console.log(`西行云游：http://127.0.0.1:${PORT}/`);
});
