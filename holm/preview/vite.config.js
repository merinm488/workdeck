import { defineConfig } from 'vite';
import { fileViewerRenderers } from '@file-viewer/vite-plugin';

export default defineConfig({
  base: '/preview/',
  plugins: [fileViewerRenderers({
    renderers: ['word', 'archive', 'email', 'text'],
    inject: false,
    copyAssets: { mode: 'build', baseDir: 'file-viewer' },
  })],
  build: { target: 'es2022', chunkSizeWarningLimit: 1600 },
});
