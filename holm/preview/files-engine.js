// Shared File Viewer integration for every Workdeck Files preview.
// The caller supplies an authenticated File from `/api/filebox`; File Viewer
// never fetches a user-controlled URL and never owns persistence.
import { mountViewer } from '@file-viewer/web';
import { setDefaultFileViewerAssetBaseUrl } from '@file-viewer/core/assets';
import { filesRenderers, resolveFilesFormat } from './files-renderers.js';
import { addFilesToolbar } from './files-toolbar.js';

const MAX_ARCHIVE_ENTRY_BYTES = 10 * 1024 * 1024;
const ASSETS = '/files/file-viewer/file-viewer/';
setDefaultFileViewerAssetBaseUrl(ASSETS);

export function mountFilesViewer(host, file, theme, onStateChange, chrome) {
  // e-virt-table's canvas palette is keyed to :host(.dark). The spreadsheet
  // wrapper also carries its data attribute, but the host class is essential
  // for the vendor canvas theme (otherwise it paints dark text in dark mode).
  host.classList.toggle('dark', theme === 'dark');
  const format = resolveFilesFormat(file);
  if (!format.renderer) {
    const error = new Error(format.reason);
    error.code = 'FILES_UNSUPPORTED';
    throw error;
  }
  const controller = mountViewer(host, {
    file, filename: file.name, type: format.type,
    options: {
      locale: 'en-US', theme, styleIsolation: 'shadow', rendererMode: 'replace',
      renderers: filesRenderers,
      // 'top-right' is not a supported position: it silently floats PDFs at
      // bottom-right. Use the explicit shared top placement for every renderer.
      toolbar: { position: 'top-center' },
      pdf: { assetBaseUrl: ASSETS },
      // Spreadsheet's worker creates a blob module worker internally, which is
      // prohibited by Holm's production CSP. Its bounded main-thread parser is
      // deterministic and preserves the same File Viewer interface.
      spreadsheet: { worker: false },
      presentation: {
        workerUrl: ASSETS + 'vendor/pptx/pptx.worker.js',
        pptModuleUrl: ASSETS + 'vendor/ppt/dist/pptjs.mjs',
        pptWorkerUrl: ASSETS + 'vendor/ppt/dist/pptjs.worker.js',
        pptCache: false,
      },
      archive: {
        cache: false, maxArchiveSize: file.size,
        maxEntryPreviewSize: Math.min(file.size, MAX_ARCHIVE_ENTRY_BYTES),
        // Keep a same-origin static Worker. An explicit wasmUrl would make the
        // archive renderer create a blob Worker, prohibited by Holm's CSP.
        workerUrl: '/files/file-viewer/file-viewer/vendor/libarchive/worker-bundle.js',
      },
      docx: {
        workerUrl: '/files/file-viewer/file-viewer/vendor/docx/docx.worker.js',
        workerJsZipUrl: '/files/file-viewer/file-viewer/vendor/docx/jszip.min.js',
        useWorker: false,
        externalResourcePolicy: 'block', externalLinkPolicy: 'block',
      },
    },
    onStateChange: state => {
      if (state.error && !state.loading) onStateChange?.(state);
    },
  });
  let removeToolbar;
  try {
    removeToolbar = addFilesToolbar(host, file.name, chrome);
  } catch (error) {
    controller.destroy();
    throw error;
  }
  // Keep the host class synchronized when File Viewer's own toolbar toggles the
  // theme. Spreadsheet's vendor canvas uses :host(.dark), unlike the other
  // renderers which inherit the shell's data-viewer-theme attribute.
  const shell = host.shadowRoot?.querySelector('.file-viewer-web-shell');
  const syncHostTheme = () => host.classList.toggle('dark', shell?.dataset.viewerTheme === 'dark');
  syncHostTheme();
  const themeObserver = shell && new MutationObserver(syncHostTheme);
  themeObserver?.observe(shell, { attributes: true, attributeFilter: ['data-viewer-theme'] });
  const destroy = controller.destroy.bind(controller);
  controller.destroy = () => {
    themeObserver?.disconnect();
    removeToolbar();
    destroy();
  };
  return controller;
}
