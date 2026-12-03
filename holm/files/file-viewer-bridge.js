// Lazy ESM bridge for all self-hosted Files previews. Thumbnail dependencies
// remain separate; opening a file never selects a legacy preview implementation.

let load;

async function engine() {
  if (!load) load = import('/files/file-viewer/files-viewer.js').catch(error => {
    load = null;
    throw error;
  });
  return load;
}

window.FileboxFileViewer = {
  // Start the small viewer bootstrap in parallel with the authenticated byte
  // request. Previously `mount()` was reached only after every file byte had
  // arrived, adding a full module round-trip to every first preview.
  preload() { return engine(); },

  async mount(host, file, theme, onError, chrome) {
    const module = await engine();
    return module.mountFilesViewer(host, file, theme, (state) => {
      if (state.error) {
        console.error('[FILES] File Viewer could not render:', state.error);
        if (typeof onError === 'function') onError(state);
      }
    }, chrome);
  }
};
