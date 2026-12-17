import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { createHtmlPlugin } from 'vite-plugin-html';

import nvmdPreview from './scripts/nvmd-preview-plugin.mjs';

const appVersion = (
  JSON.parse(
    readFileSync(new URL('./package.json', import.meta.url), 'utf-8'),
  ) as {
    version: string;
  }
).version;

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
    // 纯浏览器预览时把 ~/.nvmd 的真实数据以只读 JSON 暴露给前端
    nvmdPreview(),
  ],

  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
      // monaco-textmate 内部 require('onigasm')：指向用 vscode-oniguruma 实现的兼容层
      onigasm: resolve(__dirname, './src/lib/ide-textmate/onig.ts'),
      // vscode-languageclient 内部 require('vscode')：指向 monaco-languageclient 的 Monaco 适配层
      vscode: resolve(
        __dirname,
        './node_modules/monaco-languageclient/lib/vscode-compatibility.js',
      ),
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
    __APP_VERSION__: JSON.stringify(appVersion),
  },
}));
