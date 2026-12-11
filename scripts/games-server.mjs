/**
 * 三个参考游戏的本地静态服务（零依赖）。
 * 用法：pnpm games   或   node scripts/games-server.mjs
 * 游戏源码放在 refs/ 下，已被 .gitignore 忽略，不会进构建产物。
 */
import { startStaticServer } from './static-server.mjs';

const PORT = Number(process.env.GAMES_PORT ?? 4321);

const GAMES = [
  ['/xixing-yunyou/', '西行云游（西游 · 回合挂机）'],
  ['/xiuxian-idle/', '修仙挂机（单文件极简）'],
  ['/diablo-idle/', '暗黑挂机（2.5D 地牢）'],
];

startStaticServer('refs', PORT, {
  onBusy: () => {
    console.log(
      `端口 ${PORT} 已被占用，可能已有实例在跑：http://127.0.0.1:${PORT}/`,
    );
    process.exit(0);
  },
}).on('listening', () => {
  console.log(`\n三个参考游戏已启动：http://127.0.0.1:${PORT}\n`);
  for (const [path, name] of GAMES) {
    console.log(`  ${name.padEnd(26, ' ')} http://127.0.0.1:${PORT}${path}`);
  }
  console.log('\nCtrl+C 停止。源码在 refs/ 下，不受主项目构建影响。\n');
});
