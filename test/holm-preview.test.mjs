import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { MAX_FILE_BYTES, validateFile, formatSize } from '../holm/preview/policy.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('Preview validates the explicit beta formats and sizes before parsing', () => {
  for (const ext of ['zip', 'eml', 'msg', 'doc', 'docx', 'odt', 'txt', 'md']) {
    assert.equal(validateFile({name:'sample.' + ext.toUpperCase(), size:123}), null);
  }
  for (const name of ['file.pdf', 'file.exe', 'file.dwg', 'file.ppt', 'file.html', 'file.svg', 'file']) assert.match(validateFile({name,size:123}), /This beta opens/);
  assert.match(validateFile(null), /Choose a file/);
  assert.match(validateFile({name:'empty.txt',size:0}), /empty/);
  assert.match(validateFile({name:'big.zip',size:MAX_FILE_BYTES+1}), /too large/);
  assert.equal(validateFile({name:'limit.zip',size:MAX_FILE_BYTES}), null);
  assert.equal(formatSize(123), '1 KB');
  assert.equal(formatSize(1024*1024), '1.0 MB');
});

test('Preview pins selected renderers, blocks external document resources and disables persistence', () => {
  const pkg = JSON.parse(read('holm/preview/package.json'));
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), ['core', 'renderer-archive', 'renderer-email', 'renderer-image', 'renderer-media', 'renderer-pdf', 'renderer-ppt', 'renderer-pptx', 'renderer-spreadsheet', 'renderer-text', 'renderer-word', 'web'].map(name => '@file-viewer/' + name));
  assert.ok(Object.values(pkg.dependencies).every(version => version === '3.3.7'));
  const lock = JSON.parse(read('holm/preview/package-lock.json'));
  assert.doesNotMatch(Object.keys(lock.packages).join('\n'), /@file-viewer\/(?:web-full|assets-cad|renderer-cad|preset-all)\b/);
  const engine = read('holm/preview/engine.js');
  assert.doesNotMatch(engine, /renderer-(pdf|ppt|spreadsheet|image|media)/, 'local Preview retains its deliberately smaller assembly');
  assert.match(engine, /cache: false/);
  assert.match(engine, /maxEntryPreviewSize: 10 \* 1024 \* 1024/);
  assert.match(engine, /externalResourcePolicy: 'block', externalLinkPolicy: 'block'/);
  assert.match(engine, /styleIsolation: 'shadow'/);
  assert.doesNotMatch(engine, /^\s*wasmUrl\s*:/m, 'use the static archive worker; explicit WASM URLs cause blob workers');
  assert.doesNotMatch(read('holm/preview/app.js'), /\/api\/|indexedDB|sessionStorage|\.setItem\((?!'workdeck_theme')/);
  const html = read('holm/preview/index.html');
  assert.match(html, /connect-src 'self' blob:/);
  assert.match(html, /worker-src 'self';/);
  assert.match(html, /object-src 'none'/);
  assert.match(html, /ODT currently shows text/);
});

test('the Holm release ships the Preview app, samples, matching workers and license notices only', () => {
  const web = resolve(process.env.WORKDECK_UI_BUILD || '/tmp/workdeck-holm-release', 'web');
  const directory = join(web, 'preview');
  const files = readdirSync(directory, {recursive:true});
  assert.ok(files.length > 10);
  assert.doesNotMatch(files.join('\n'), /node_modules|package-lock|\.env|\.map$|\.test\./m);
  for (const asset of ['index.html','icon.svg','notices.txt','samples/welcome.docx','samples/welcome.odt','samples/welcome.eml','samples/welcome.zip','file-viewer/vendor/libarchive/worker-bundle.js','file-viewer/vendor/libarchive/libarchive.wasm','file-viewer/vendor/docx/docx.worker.js','file-viewer/vendor/docx/jszip.min.js']) assert.ok(existsSync(join(directory,asset)), asset);
  const html = readFileSync(join(directory,'index.html'),'utf8');
  assert.match(html, /Preview — Workdeck/);
  assert.match(html, /\/preview\/assets\/index-.*\.js/);
  const catalogue = readFileSync(join(web,'apps.html'),'utf8');
  assert.match(catalogue, /data-icon="preview"/);
  assert.match(catalogue, /href="\/preview\/">Open Preview/);
  assert.equal((catalogue.match(/class="lp-app-card"/g)||[]).length,12);
  const notices = readFileSync(join(directory,'notices.txt'),'utf8');
  assert.match(notices, /@file-viewer\/web@3\.3\.7/);
  assert.match(notices, /libarchive\.js@2\.0\.2/);
  assert.match(notices, /Permission is hereby granted/);
});
