import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { createHtmlPlugin } from 'vite-plugin-html';

import { startStaticServer } from './scripts/static-server.mjs';

// 《西行云游》独立端口：它不能走 Vite 的静态目录，否则会被 SPA 回退吃成主应用。
// 端口写在 scripts/xixing-server.mjs 与 src/pages/xixing/index.tsx 两处，默认 4319。
const XIXING_ROOT = resolve(__dirname, 'public/games/xixing-yunyou');
const XIXING_PORT = Number(process.env.XIXING_PORT ?? 4319);

/**
 * 开发期在 dev server 进程内起一个独立静态服务（不是子进程，避免 config 热重载时
 * 子进程被父进程的退出钩子杀掉）。生产包不跑这个服务，页面用随包分发的相对路径。
 */
function xixingGameServer(): Plugin {
  return {
    name: 'xixing-game-server',
    apply: 'serve',
    configureServer(server) {
      const game = startStaticServer(XIXING_ROOT, XIXING_PORT, {
        // config 热重载时旧实例可能还没释放端口，稍后重试一次
        onBusy: () => {
          server.config.logger.warn(
            `[xixing] ${XIXING_PORT} 被占用，300ms 后重试`,
          );
          setTimeout(() => game.listen(XIXING_PORT, '127.0.0.1'), 300);
        },
      });
      game.on('listening', () =>
        server.config.logger.info(
          `[xixing] 西行云游 http://127.0.0.1:${XIXING_PORT}/`,
        ),
      );
      server.httpServer?.on('close', () => game.close());
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(async ({ mode }) => ({
  root: 'src',
  publicDir: '../public',

  plugins: [
    react(),
    babel({
      presets: [reactCompilerPreset()],
    }),
    createHtmlPlugin({
      inject: {
        data: {
          NODE_ENV: mode,
        },
      },
    }),
    tailwindcss(),
    xixingGameServer(),
  ],

  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
    },
  },

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      // 3. tell vite to ignore watching `src-tauri`
      ignored: ['**/src-tauri/**'],
    },
  },

  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },

  define: {
    OS_ARCH: `"${process.arch}"`,
    OS_PLATFORM: `"${process.platform}"`,
  },
}));
