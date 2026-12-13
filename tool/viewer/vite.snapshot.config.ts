import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// 导出用：把 JS / CSS 全部内联进一个 HTML，双击就能看。
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  build: {
    outDir: 'dist-snapshot',
    emptyOutDir: true,
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
  },
});
