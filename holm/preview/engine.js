import { mountViewer } from '@file-viewer/web';
import { archiveRenderer } from '@file-viewer/renderer-archive';
import { emailRenderer } from '@file-viewer/renderer-email';
import { wordRenderer } from '@file-viewer/renderer-word';
import { textRenderer } from '@file-viewer/renderer-text';
import { MAX_FILE_BYTES } from './policy.js';

export function mount(host, file, theme, onStateChange) {
  return mountViewer(host, {
    file, filename: file.name,
    options: {
      locale: 'en-US', theme, styleIsolation: 'shadow', rendererMode: 'replace',
      renderers: [archiveRenderer, emailRenderer, wordRenderer, textRenderer],
      toolbar: { position: 'top-right' },
      archive: {
        cache: false, maxArchiveSize: MAX_FILE_BYTES, maxEntryPreviewSize: 10 * 1024 * 1024,
        // Worker and WASM are siblings. Do not set wasmUrl: Flyfish then
        // rewrites the worker into a blob URL, which Holm's CSP blocks.
        workerUrl: '/preview/file-viewer/vendor/libarchive/worker-bundle.js',
      },
      docx: {
        workerUrl: '/preview/file-viewer/vendor/docx/docx.worker.js',
        workerJsZipUrl: '/preview/file-viewer/vendor/docx/jszip.min.js',
        externalResourcePolicy: 'block', externalLinkPolicy: 'block',
      },
    },
    onStateChange,
  });
}
