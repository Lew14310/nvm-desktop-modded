import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // 官网最终放在仓库根目录的 Pages 上，资源用相对路径更稳
  base: './',
});
