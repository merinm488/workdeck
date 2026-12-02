import { defineConfig } from 'vite';
import { fileViewerRenderers } from '@file-viewer/vite-plugin';
import { FILES_RENDERER_IDS } from './files-config.js';

export default defineConfig({
  base: '/files/file-viewer/',
  publicDir: false,
  plugins: [fileViewerRenderers({
    renderers: FILES_RENDERER_IDS,
    inject: false,
    copyAssets: { mode: 'build', baseDir: 'file-viewer' },
  })],
  build: {
    target: 'es2022',
    lib: { entry: './files-engine.js', formats: ['es'], fileName: 'files-viewer' },
    rollupOptions: { output: { entryFileNames: 'files-viewer.js' } },
    chunkSizeWarningLimit: 1600,
  },
});
