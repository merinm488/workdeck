// Build the Files integration and the separate local Preview beta. No credentials,
// test data or node_modules are copied to the Holm package.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { applyFilesViewerPatches } from './patch-files-viewer.mjs';

const sourceFor = root => join(root, 'holm/preview');
const viteFor = root => join(sourceFor(root), 'node_modules/vite/bin/vite.js');
function requireVite(root) {
  const vite = viteFor(root);
  if (!existsSync(vite)) throw new Error('Install File Viewer dependencies first: npm ci --prefix holm/preview --ignore-scripts');
  return vite;
}
function required(destination, assets, label) {
  for (const asset of assets) if (!existsSync(join(destination, asset))) throw new Error(`Missing ${label} runtime: ${asset}`);
}
function buildNotices(root) {
  const source = sourceFor(root);
  const lock = JSON.parse(readFileSync(join(source, 'package-lock.json'), 'utf8'));
  const notices = ['Workdeck File Viewer notices\n\nFlyfish File Viewer 3.3.7\nhttps://github.com/flyfish-dev/file-viewer\n\nFiles uses Word, Spreadsheet, PDF, OpenXML and binary PowerPoint, Image, Media, Email, Archive and Text renderers. The separate Preview beta uses Word, Email, Archive and Text only.\nNo CAD, full preset, or specialist engines are included.\nFor dual-licensed dependencies, this distribution uses Apache-2.0 for DOMPurify and MIT for JSZip.\n'];
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (!path || entry.dev) continue;
    const dir = join(source, path);
    if (!existsSync(dir)) throw new Error(`Missing File Viewer dependency: ${path}`);
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    const files = readdirSync(dir, { withFileTypes: true }).filter(item => item.isFile() && /license|notice|copying/i.test(item.name)).map(item => item.name);
    if (!files.length && pkg.name === 'isarray') files.push('README.md');
    if (!files.length) throw new Error(`Missing license text for ${pkg.name}`);
    notices.push(`\n${'='.repeat(72)}\n${pkg.name}@${pkg.version} — ${pkg.license}\n`);
    for (const file of files) notices.push(`\n--- ${file} ---\n${readFileSync(join(dir, file), 'utf8')}`);
  }
  return notices.join('\n');
}

export function buildPreview(root, destination) {
  const source = sourceFor(root);
  applyFilesViewerPatches(root);
  execFileSync(process.execPath, [requireVite(root), 'build', '--outDir', destination, '--emptyOutDir'], {
    cwd: source, timeout: 120_000, maxBuffer: 10_000_000,
  });
  const notices = buildNotices(root);
  writeFileSync(join(destination, 'notices.txt'), notices);
  required(destination, ['file-viewer/vendor/docx/docx.worker.js', 'file-viewer/vendor/docx/jszip.min.js', 'file-viewer/vendor/libarchive/worker-bundle.js', 'file-viewer/vendor/libarchive/libarchive.wasm'], 'Preview');
}

export function buildFilesViewer(root, destination) {
  const source = sourceFor(root);
  applyFilesViewerPatches(root);
  execFileSync(process.execPath, [requireVite(root), 'build', '--config', 'vite.files.config.js', '--outDir', destination, '--emptyOutDir'], {
    cwd: source, timeout: 120_000, maxBuffer: 10_000_000,
  });
  // The PPT package ships both compiled bundles and its unbundled source tree.
  // Only these two standalone bundles execute in the browser. Avoid publishing
  // ~90 unused modules/declarations (also keeps Holm's route inventory bounded).
  const pptDist = join(destination, 'file-viewer/vendor/ppt/dist');
  for (const entry of readdirSync(pptDist)) {
    if (!['pptjs.mjs', 'pptjs.worker.js'].includes(entry)) rmSync(join(pptDist, entry), { recursive: true, force: true });
  }
  const notices = buildNotices(root);
  writeFileSync(join(destination, 'notices.txt'), notices);
  required(destination, ['files-viewer.js', 'file-viewer/vendor/docx/docx.worker.js', 'file-viewer/vendor/docx/jszip.min.js', 'file-viewer/vendor/libarchive/worker-bundle.js', 'file-viewer/vendor/libarchive/libarchive.wasm', 'file-viewer/vendor/pdf/pdf.worker.mjs', 'file-viewer/vendor/xlsx/sheet.worker.js', 'file-viewer/vendor/pptx/pptx.worker.js', 'file-viewer/vendor/ppt/dist/pptjs.mjs', 'file-viewer/vendor/ppt/dist/pptjs.worker.js'], 'Files Viewer');
}
