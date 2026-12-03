import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { FILES_FORMAT_LIMITS, FILES_RENDERER_IDS } from '../holm/preview/files-config.js';
import { filesFormats, filesRenderers, resolveFilesFormat } from '../holm/preview/files-renderers.js';
import { applyFilesViewerPatches } from '../scripts/patch-files-viewer.mjs';
import { resolveFileViewerToolbarPosition } from '../holm/preview/node_modules/@file-viewer/core/dist/lifecycle/operations.js';

const root = new URL('..', import.meta.url).pathname;
const read = path => readFileSync(join(root, path), 'utf8');

test('every bundled format uses the same File Viewer registry, never a legacy preview', () => {
  const viewer = read('holm/files/viewer.js');
  assert.match(viewer, /this\.renderFileViewer\(file, body\)/);
  assert.doesNotMatch(viewer, /kindOf|renderPdf|renderXlsx|renderCsv|renderCode|renderMedia|openImage|PhotoSwipe\(|XLSX\.read/);
  assert.equal(filesRenderers.length, FILES_RENDERER_IDS.length);
  assert.ok(Object.keys(filesFormats).length >= 149);
  for (const [extension, renderer] of Object.entries(filesFormats)) {
    for (const name of ['sample.' + extension, 'SAMPLE.' + extension.toUpperCase()]) {
      for (const type of ['', 'application/octet-stream', 'text/plain']) {
        const route = resolveFilesFormat({ name, type });
        if (FILES_FORMAT_LIMITS[extension]) {
          assert.equal(route.reason, FILES_FORMAT_LIMITS[extension]);
          assert.equal(route.renderer, undefined);
        } else assert.equal(route.renderer, renderer, name + ' ' + type);
      }
    }
  }
});

test('Files explicitly pins every format to a supported, centered top toolbar', () => {
  const position = /toolbar: \{ position: '([^']+)' \}/.exec(read('holm/preview/files-engine.js'))?.[1];
  assert.equal(position, 'top-center');
  for (const extension of Object.keys(filesFormats)) {
    assert.equal(resolveFileViewerToolbarPosition({toolbar:{position}}, extension), 'top-center', extension);
  }
  // Why the previous setting appeared to work for everything except PDF.
  assert.equal(resolveFileViewerToolbarPosition({toolbar:{position:'top-right'}}, 'pdf'), 'bottom-right');
});

test('Files handles MIME-only names, aliases, and unsupported formats explicitly', () => {
  for (const [name, type, renderer] of [
    ['book', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'spreadsheet-openxml'],
    ['book', 'application/vnd.ms-excel', 'spreadsheet-openxml'],
    ['report', 'application/pdf', 'pdf'],
    ['notes', 'text/plain; charset=utf-8', 'code'],
    ['events.jsonl', '', 'code'], ['events.ndjson', '', 'code'],
    ['script.js', 'text/javascript', 'code'], ['page.html', 'text/html', 'code'],
    ['deck.ppt', '', 'office-presentation-binary'], ['deck.pptx', '', 'office-presentation'],
    ['photo.jpeg', '', 'image'], ['movie.mov', 'video/quicktime', 'video'],
  ]) assert.equal(resolveFilesFormat({name,type}).renderer,renderer,name);
  for (const name of ['unknown.bin','drawing.dwg','assembly.step','book.pages','table.numbers','slides.key']) {
    const route = resolveFilesFormat({name,type:'application/octet-stream'});
    assert.equal(route.renderer,undefined,name);
    assert.match(route.reason,/No inline preview/,name);
  }
});

test('Spreadsheet dark mode corrects explicit legacy XLS fonts only when contrast fails', async () => {
  applyFilesViewerPatches(root);
  const { normalizeCellStyle } = await import('../holm/preview/node_modules/@file-viewer/renderer-spreadsheet/dist/spreadsheet/view.js');
  assert.equal(normalizeCellStyle({style:{color:'#000000'}},true).color, '#e5e7eb');
  assert.equal(normalizeCellStyle({style:{color:'#cc0000'}},true).color, '#e5e7eb');
  assert.equal(normalizeCellStyle({style:{color:'#ffffff'}},true).color, '#ffffff');
  assert.equal(normalizeCellStyle({style:{color:'#000000'}},false).color, '#000000');
  assert.equal(normalizeCellStyle({style:{color:'#cc0000'}},false).color, '#cc0000');
});

test('Files loads preview bytes and its lazy viewer bootstrap concurrently', () => {
  const bridge = read('holm/files/file-viewer-bridge.js');
  const viewer = read('holm/files/viewer.js');
  assert.match(bridge, /preload\(\) \{ return engine\(\); \}/);
  assert.match(viewer, /const bridge = loadFileViewerBridge\(\);/);
  assert.match(viewer, /const response = await fetch\(fileboxStorage\.fileUrl\(file\.id, false\), \{ signal: request\.signal \}\);/);
  assert.match(viewer, /await bridge;/);
  assert.ok(viewer.indexOf('const bridge') < viewer.indexOf('const response'), 'viewer import begins before byte fetch awaits');
});

test('Files File Viewer uses member-authorized bytes, selected self-hosted renderers and safe lifecycle', () => {
  const bridge = read('holm/files/file-viewer-bridge.js');
  const engine = read('holm/preview/files-engine.js');
  const viewer = read('holm/files/viewer.js');
  assert.match(bridge, /import\('\/files\/file-viewer\/files-viewer\.js'\)/);
  assert.match(engine, /renderers: filesRenderers/);
  assert.match(engine, /type: format\.type/);
  assert.match(engine, /setDefaultFileViewerAssetBaseUrl\(ASSETS\)/);
  assert.match(engine, /spreadsheet: \{ worker: false \}/);
  assert.match(read('scripts/patch-files-viewer.mjs'), /tinycolor\.readability\(foreground, background\) < 4\.5/);
  assert.match(engine, /cache: false/);
  assert.match(engine, /externalResourcePolicy: 'block', externalLinkPolicy: 'block'/);
  assert.doesNotMatch(engine, /^\s*wasmUrl\s*:/m);
  assert.match(viewer, /fileboxStorage\.fileUrl\(file\.id, false\)/);
  assert.match(viewer, /new File\(\[blob\], file\.name/);
  assert.match(viewer, /this\.fileViewerRequest\.abort\(\)/);
  assert.match(viewer, /this\.fileViewerController\.destroy\(\)/);
  assert.match(viewer, /fileViewerHost\.remove\(\)/);
  assert.match(read('files/index.html'), /type="module" src="js\/file-viewer-bridge\.js"/);
  assert.match(read('files/styles.css'), /\.fb-file-viewer-host/);
});

test('Files merges its filename and close control into the native toolbar with lifecycle cleanup', () => {
  const engine = read('holm/preview/files-engine.js');
  const toolbar = read('holm/preview/files-toolbar.js');
  const viewer = read('holm/files/viewer.js');
  assert.match(engine, /addFilesToolbar\(host, file\.name, chrome\)/);
  assert.match(engine, /host\.classList\.toggle\('dark', shell\?\.dataset\.viewerTheme === 'dark'\)/);
  assert.match(engine, /themeObserver\?\.disconnect\(\)/);
  assert.match(engine, /removeToolbar\(\);\s+destroy\(\);/);
  assert.match(toolbar, /title\.textContent = filename/);
  assert.match(toolbar, /observer\.observe\(toolbar, \{ childList: true \}\)/);
  assert.match(toolbar, /observer\.disconnect\(\)/);
  assert.match(toolbar, /aria-label', 'Close preview'/);
  assert.doesNotMatch(toolbar, /innerHTML|createElement\('a'\)|download\s*=/);
  assert.match(viewer, /onClose: \(\) => this\.close\(\)/);
  assert.match(viewer, /classList\.add\('fb-viewer-integrated'\)/);
  assert.match(viewer, /renderFallback\(file, body, message = [^\n]+\{\s+\$\('fbViewer'\)\.classList\.remove\('fb-viewer-integrated'\)/);
});

test('Files home has no legacy preview payload or automatic thumbnail backfill', () => {
  const build = read('scripts/build-holm-landing.mjs');
  const main = read('holm/files/main.js');
  assert.match(build, /Legacy thumbnail\/PDF bundles are no longer loaded by Files/);
  assert.doesNotMatch(build, /\['themes\.js', 'thumbs\.js', 'pwa\.js'\]/);
  assert.doesNotMatch(main, /fileboxThumbs\.ensureMissing/);
  assert.match(main, /thumbs: batch\.join\(','\)/);
  assert.match(main, /while \(ids\.length\)/);
});

test('Holm package builds File Viewer into the existing Files app without source dependencies', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wd-files-viewer-'));
  try {
    execFileSync(process.execPath, [join(root, 'scripts/build-holm-landing.mjs'), dir], { timeout:150000, maxBuffer:500000 });
    const viewerRoot = join(dir, 'web/files/file-viewer');
    for (const asset of ['files-viewer.js','notices.txt','file-viewer/vendor/docx/docx.worker.js','file-viewer/vendor/docx/jszip.min.js','file-viewer/vendor/libarchive/worker-bundle.js','file-viewer/vendor/libarchive/libarchive.wasm','file-viewer/vendor/pdf/pdf.worker.mjs','file-viewer/vendor/xlsx/sheet.worker.js','file-viewer/vendor/pptx/pptx.worker.js','file-viewer/vendor/ppt/dist/pptjs.mjs','file-viewer/vendor/ppt/dist/pptjs.worker.js']) assert.ok(existsSync(join(viewerRoot,asset)),asset);
    const html = readFileSync(join(dir,'web/files/index.html'),'utf8');
    assert.doesNotMatch(html,/<script[^>]+src="js\/(?:vendor-esm|thumbs)\.js"|<script[^>]+src="https:\/\/cdn\.jsdelivr\.net\/npm\/(?:browser-image-compression|docx-preview|xlsx@|papaparse|@highlightjs|video\.js)/);
    assert.doesNotMatch(readFileSync(join(dir,'web/files/js/viewer.js'),'utf8'),/node_modules|https:\/\/.*file-viewer/);
    assert.ok(existsSync(join(dir,'web/files/js/file-viewer-bridge.js')));
    assert.equal(existsSync(join(dir,'web/files/js/thumbs.js')), false);
    assert.equal(existsSync(join(dir,'web/files/js/pdf.min.mjs')), false);
    assert.doesNotMatch(readFileSync(join(dir,'web/files/file-viewer/notices.txt'),'utf8'),/AGPL-3\.0/);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
