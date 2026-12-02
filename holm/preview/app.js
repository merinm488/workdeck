import { MAX_FILE_BYTES, validateFile, formatSize } from './policy.js';

const $ = id => document.getElementById(id);
let controller = null;
let currentFile = null;
let generation = 0;
let loadTimer;
let enginePromise;
let sampleRequest;

const theme = () => document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
const syncThemeButton = () => {
  $('theme').textContent = theme() === 'dark' ? 'Light theme' : 'Dark theme';
  $('theme').setAttribute('aria-label', `Switch to ${theme() === 'dark' ? 'light' : 'dark'} theme`);
};
syncThemeButton();
$('theme').addEventListener('click', () => {
  document.documentElement.dataset.theme = theme() === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('workdeck_theme', theme()); } catch { /* private mode */ }
  syncThemeButton();
  controller?.update({ options: { theme: theme() } }).catch(() => {});
});

function dispose() {
  clearTimeout(loadTimer);
  sampleRequest?.abort();
  sampleRequest = null;
  try { controller?.destroy(); } catch { /* already disposed */ }
  controller = null;
  $('viewer').replaceChildren();
  $('viewer').hidden = true;
  $('workspace').removeAttribute('aria-busy');
}

function reset() {
  generation++;
  dispose();
  currentFile = null;
  $('file').value = '';
  $('filename').textContent = 'Your preview space';
  $('filename').removeAttribute('title');
  $('filemeta').textContent = 'Read-only · local files';
  $('status').textContent = 'Choose a file or try a sample to get started.';
  $('clear').hidden = true;
  $('empty').hidden = false;
  $('error').hidden = true;
  document.title = 'Preview — Workdeck';
}

function fail(message, retryable = true) {
  dispose();
  $('empty').hidden = true;
  $('error').hidden = false;
  $('error-message').textContent = message;
  $('retry').hidden = !currentFile || !retryable;
  $('clear').hidden = false;
  $('status').textContent = 'Preview unavailable. Your file has not been uploaded or changed.';
}

function engine() {
  if (!enginePromise) {
    enginePromise = import('./engine.js').catch(error => {
      enginePromise = null;
      throw error;
    });
  }
  return enginePromise;
}

async function openFile(file) {
  const job = ++generation;
  dispose();
  currentFile = null;
  const validation = validateFile(file);
  if (validation) {
    $('filename').textContent = file?.name || 'File unavailable';
    $('filename').removeAttribute('title');
    $('filemeta').textContent = 'Not opened · Nothing uploaded';
    document.title = 'Preview — Workdeck';
    fail(validation);
    return;
  }
  currentFile = file;
  $('filename').textContent = file.name;
  $('filename').title = file.name;
  $('filemeta').textContent = `${file.name.split('.').pop().toUpperCase()} · ${formatSize(file.size)} · Not saved to Workdeck`;
  document.title = `${file.name} — Preview — Workdeck`;
  $('clear').hidden = false;
  $('empty').hidden = true;
  $('error').hidden = true;
  $('status').textContent = 'Opening locally…';
  $('workspace').setAttribute('aria-busy', 'true');
  loadTimer = setTimeout(() => {
    if (job !== generation) return;
    generation++;
    fail('The preview took too long. Try a smaller file, or try again.');
  }, 45000);
  try {
    const { mount } = await engine();
    if (job !== generation) return;
    const host = document.createElement('div');
    $('viewer').replaceChildren(host);
    $('viewer').hidden = false;
    controller = mount(host, file, theme(), state => {
      if (job !== generation) return;
      if (state.error) {
        // Queue teardown: mount may synchronously emit before returning its controller.
        queueMicrotask(() => {
          if (job !== generation) return;
          generation++;
          fail('This file could not be rendered. It may be damaged, encrypted, or use features this beta doesn’t support.');
        });
      } else if (state.ready && !state.loading) {
        clearTimeout(loadTimer);
        $('workspace').removeAttribute('aria-busy');
        $('status').textContent = 'Preview ready · Read-only · Nothing uploaded';
      }
    });
    if (matchMedia('(max-width: 640px)').matches) $('workspace').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch {
    if (job !== generation) return;
    generation++;
    fail('The preview engine could not load. Check your connection, then reload this page.', false);
  }
}

$('choose').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', () => {
  const file = $('file').files?.[0];
  $('file').value = '';
  if (file) openFile(file);
});
$('clear').addEventListener('click', () => { reset(); $('choose').focus(); });
$('retry').addEventListener('click', () => { if (currentFile) openFile(currentFile); });

for (const button of document.querySelectorAll('[data-sample]')) {
  button.addEventListener('click', async () => {
    reset();
    const job = generation;
    $('status').textContent = 'Loading the sample…';
    const request = new AbortController();
    sampleRequest = request;
    try {
      const response = await fetch(`/preview/samples/${button.dataset.sample}`, { signal: request.signal, credentials: 'omit' });
      if (!response.ok) throw new Error('Sample unavailable');
      const blob = await response.blob();
      if (job !== generation) return;
      sampleRequest = null;
      await openFile(new File([blob], button.dataset.sample, { type: blob.type }));
    } catch (error) {
      if (job === generation && error.name !== 'AbortError') fail('The sample could not load. Try choosing a file from your device instead.');
    }
  });
}

let dragDepth = 0;
const isFileDrag = event => [...(event.dataTransfer?.types || [])].includes('Files');
window.addEventListener('dragenter', event => {
  if (!isFileDrag(event)) return;
  event.preventDefault();
  dragDepth++;
  $('drop-overlay').hidden = false;
});
window.addEventListener('dragover', event => { if (isFileDrag(event)) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; } });
window.addEventListener('dragleave', event => {
  if (!isFileDrag(event)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) $('drop-overlay').hidden = true;
});
window.addEventListener('drop', event => {
  if (!isFileDrag(event)) return;
  event.preventDefault();
  dragDepth = 0;
  $('drop-overlay').hidden = true;
  if (event.dataTransfer.files.length !== 1) {
    reset();
    fail('Please drop one file at a time.');
    return;
  }
  openFile(event.dataTransfer.files[0]);
});
window.addEventListener('pagehide', reset);
// Keep the limit visible to tests without making the renderer or file globally accessible.
$('file').dataset.maxBytes = String(MAX_FILE_BYTES);
