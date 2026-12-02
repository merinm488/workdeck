// Exercise the shipped engine, not a renderer mock. No account or file APIs.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, stat, mkdir } from 'node:fs/promises';
import path from 'node:path';
const playwright = await import(process.env.PLAYWRIGHT_PATH || 'playwright');
const root = path.resolve(process.env.WORKDECK_UI_BUILD || '/tmp/workdeck-holm-release', 'web');
const types = { '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css', '.html':'text/html', '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.wasm':'application/wasm', '.woff2':'font/woff2' };
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://local');
    if (url.pathname === '/api/me') {
      res.setHeader('Content-Type','application/json');
      res.end(JSON.stringify({member:null,loginURL:'/auth/login'}));
      return;
    }
    let file = path.join(root, url.pathname === '/apps' ? '/apps.html' : url.pathname);
    if (!file.startsWith(root + '/')) throw Error('Invalid path');
    if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
    // Holm's production policy allows same-origin workers, not blob workers.
    res.setHeader('Content-Security-Policy', "worker-src 'self'");
    res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    res.end(await readFile(file));
  } catch { res.writeHead(404).end('Missing'); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = process.env.WORKDECK_UI_ORIGIN || `http://127.0.0.1:${server.address().port}`;
const engine = process.env.PREVIEW_BROWSER || 'chromium';
const browser = await playwright[engine].launch({ headless:true });
const output = '/tmp/workdeck-preview-browser';
await mkdir(output, { recursive:true });
try {
  for (const [width, theme] of [[1280,'light'], [390,'dark']]) {
    const context = await browser.newContext({ viewport:{width,height:900} });
    await context.addInitScript(theme => { try { if (window === window.top) localStorage.setItem('workdeck_theme', theme); } catch {} }, theme);
    const page = await context.newPage();
    const errors = [], requests = [], failures = [], layoutWarnings = [];
    page.on('pageerror', error => {
      // WebKit can defer one resize delivery while Flyfish fits a new document.
      // This browser notification is non-fatal; still assert rendered content
      // and a non-overflowing viewport below, and fail on all other errors.
      if (/^ResizeObserver loop (?:completed with undelivered notifications\.|limit exceeded)$/.test(error.message)) layoutWarnings.push(error.message);
      else errors.push(error.message);
    });
    page.on('request', request => requests.push({ url:request.url(), method:request.method() }));
    page.on('response', response => { if (response.status() >= 400) failures.push(`${response.status()} ${response.url()}`); });
    // Log diagnostics before assertions fail so worker/CSP problems are actionable.
    page.on('console', message => { if (message.type() === 'error') console.error('BROWSER:', message.text()); });
    try {
      await page.goto(origin + '/apps');
      await page.locator('.lp-app-card').filter({has:page.getByRole('heading',{name:'Preview',exact:true})}).getByRole('link',{name:'Open Preview'}).click();
      await page.waitForURL('**/preview/');
      assert.equal(await page.title(), 'Preview — Workdeck');
      await page.screenshot({path:`${output}/${engine}-${width}-empty.png`,fullPage:true});
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'no horizontal overflow');
      const ready = () => page.locator('#status').filter({hasText:'Preview ready'}).waitFor({timeout:50000});
      for (const [sample, text] of [['welcome.odt','A simple note'], ['welcome.docx','A project brief'], ['welcome.eml','A team update'], ['welcome.zip','Read me.txt']]) {
        await page.locator(`[data-sample="${sample}"]`).click();
        await ready();
        assert.equal(await page.locator('#filename').textContent(), sample);
        await page.locator('#viewer').getByText(text,{exact:false}).first().waitFor();
        if (sample === 'welcome.zip') {
          await page.locator('#viewer').getByText('Read me.txt',{exact:true}).first().click();
          await page.locator('#viewer').getByText('You are looking inside a ZIP archive.',{exact:false}).first().waitFor();
        }
        await page.screenshot({path:`${output}/${engine}-${width}-${sample}.png`,fullPage:true});
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'preview does not overflow the page');
      }
      if (process.env.PREVIEW_EXTRA_FIXTURES) {
        // Optional upstream public fixtures live outside the repository/release.
        for (const name of ['test.doc', 'sample.msg']) {
          await page.locator('#file').setInputFiles(path.join(process.env.PREVIEW_EXTRA_FIXTURES, name));
          await ready();
          assert.equal(await page.locator('#filename').textContent(), name);
          assert.equal(await page.locator('#error').isVisible(), false);
          assert.ok(await page.locator('#viewer').evaluate(el => {
            const content = el.querySelector('[data-file-viewer-shadow-host]')?.shadowRoot || el.firstElementChild?.shadowRoot || el;
            return content.textContent.length > 20;
          }));
        }
      }
      // HTML email cannot run scripts or fetch tracking images (including our own APIs).
      const unsafeEmail = 'From: Sample <sample@example.invalid>\r\nSubject: Resource policy test\r\nMIME-Version: 1.0\r\nContent-Type: text/html; charset=utf-8\r\n\r\n<h1>Safe email text</h1><img src="https://tracking.example.invalid/pixel"><img src="/api/workdeck"><script>parent.document.body.dataset.compromised="yes"</script>';
      await page.locator('#file').setInputFiles({name:'resource-policy.eml',mimeType:'message/rfc822',buffer:Buffer.from(unsafeEmail)});
      await ready();
      await page.frameLocator('#viewer iframe').getByText('Safe email text').waitFor();
      assert.equal(await page.evaluate(() => document.body.dataset.compromised), undefined);
      await page.evaluate(() => {
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(new File(['Dropped locally'], 'dropped.txt', {type:'text/plain'}));
        window.dispatchEvent(new DragEvent('drop',{dataTransfer,bubbles:true,cancelable:true}));
      });
      await ready();
      await page.locator('#viewer').getByText('Dropped locally',{exact:false}).first().waitFor();
      await page.locator('#file').setInputFiles({name:'local-note.txt',mimeType:'text/plain',buffer:Buffer.from('A private local note for this test.')});
      await ready();
      await page.locator('#viewer').getByText('A private local note for this test.',{exact:false}).first().waitFor();
      await page.locator('#theme').click();
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme === 'light' ? 'dark' : 'light');
      await page.locator('#viewer').getByText('A private local note for this test.',{exact:false}).first().waitFor();
      // Reject oversized/empty/unsupported inputs before touching any parser.
      for (const [name, buffer, expected] of [
        ['unsupported.pdf',Buffer.from('%PDF'),'This beta opens'],
        ['empty.txt',Buffer.alloc(0),'This file is empty'],
        ['large.txt',Buffer.alloc(25*1024*1024+1),'This file is too large'],
        ['broken.docx',Buffer.from('PK\u0003\u0004broken'),'could not be rendered'],
      ]) {
        await page.locator('#file').setInputFiles({name,mimeType:'application/octet-stream',buffer});
        await page.locator('#error-message').filter({hasText:expected}).waitFor({timeout:50000});
        assert.equal(await page.locator('#retry').isVisible(), name === 'broken.docx');
      }
      await page.locator('#clear').click();
      assert.equal(await page.locator('#empty').isVisible(), true);
      assert.equal(await page.locator('#viewer').isVisible(), false);
      // Rapid switches and close during load must not resurrect a previous file.
      await page.locator('[data-sample="welcome.docx"]').click();
      await page.locator('[data-sample="welcome.odt"]').click();
      await ready();
      assert.equal(await page.locator('#filename').textContent(), 'welcome.odt');
      await page.locator('#clear').click();
      await page.waitForTimeout(500);
      assert.equal(await page.locator('#empty').isVisible(), true);
      assert.equal(await page.locator('#viewer').locator('*').count(), 0);
      assert.equal(await page.evaluate(async () => (await indexedDB.databases()).some(db => /archive|viewer/i.test(db.name))), false, 'no archive content persisted');
      // Only app-catalogue session checks are allowed, before entering Preview.
      const previewStart = requests.findIndex(request => new URL(request.url).pathname === '/preview/');
      const previewRequests = requests.slice(previewStart);
      assert.ok(previewRequests.some(request => request.url.includes('/file-viewer/vendor/docx/docx.worker.js')), 'real self-hosted DOCX worker loaded');
      assert.ok(previewRequests.some(request => request.url.includes('/file-viewer/vendor/libarchive/libarchive.wasm')), 'real self-hosted archive WASM loaded');
      assert.deepEqual(previewRequests.filter(request => request.method !== 'GET' && request.method !== 'HEAD'), [], 'no file uploads or API writes');
      assert.deepEqual(previewRequests.filter(request => /^https?:/.test(request.url) && new URL(request.url).origin !== origin), [], 'all runtime resources self-hosted');
      assert.deepEqual(previewRequests.filter(request => new URL(request.url).pathname.startsWith('/api/')), [], 'no access to workspace data');
      assert.deepEqual(failures.filter(item => !item.endsWith('/api/me')), []);
      assert.deepEqual(errors, []);
      if (layoutWarnings.length) console.log(`NOTE ${engine}: ${layoutWarnings.length} non-fatal ResizeObserver delivery notification(s)`);
      console.log(`PASS ${engine} ${width}px: catalogue launch; real DOCX/ODT/email/ZIP/text; local-only requests; limits/errors; reset/theme/lifecycle`);
    } finally { await context.close(); }
  }
  // A blocked engine must leave a usable shell and an honest reload instruction.
  const page = await browser.newPage();
  try {
    await page.route('**/preview/assets/engine-*.js', route => route.abort());
    await page.goto(origin + '/preview/');
    await page.locator('#file').setInputFiles({name:'blocked.txt',mimeType:'text/plain',buffer:Buffer.from('Local text')});
    await page.locator('#error-message').filter({hasText:'reload this page'}).waitFor();
    assert.equal(await page.locator('#retry').isVisible(), false);
    await page.locator('#clear').click();
    assert.equal(await page.locator('#empty').isVisible(), true);
    console.log(`PASS ${engine}: failed engine load recovers to empty state`);
  } finally { await page.close(); }
} finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
