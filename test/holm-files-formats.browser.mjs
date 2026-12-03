// Audit every old preview family against real, self-hosted File Viewer engines.
// All APIs use fictional in-memory records, including when checking production.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, stat, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { assertFilesToolbarLayout, assertFilesPrintMenu } from './helpers/files-toolbar.mjs';
import { filesPreviewFixtures } from './fixtures/files-preview.mjs';
const playwright = await import(process.env.PLAYWRIGHT_PATH || 'playwright');
const engine = process.env.FILES_VIEWER_BROWSER || 'chromium';
const fixtures = await filesPreviewFixtures();
const root = path.resolve(process.env.WORKDECK_UI_BUILD || '/tmp/workdeck-holm-release','web');
const types = {'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.wasm':'application/wasm','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
const server = createServer(async (req,res) => {
  try {
    const url = new URL(req.url,'http://local');
    if (url.pathname.startsWith('/api/')) throw Error('APIs must be intercepted');
    let file = path.join(root,url.pathname);
    if (!file.startsWith(root+'/')) throw Error('Invalid path');
    if ((await stat(file)).isDirectory()) file = path.join(file,'index.html');
    res.setHeader('Content-Type',types[path.extname(file)] || 'application/octet-stream');
    res.setHeader('Content-Security-Policy',"worker-src 'self'");
    res.end(await readFile(file));
  } catch { res.writeHead(404).end('Missing'); }
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const origin = process.env.WORKDECK_UI_ORIGIN || `http://127.0.0.1:${server.address().port}`;
const browser = await playwright[engine].launch({headless:true});
await mkdir('/tmp/workdeck-format-audit',{recursive:true});
try {
  for (const width of (process.env.FILES_AUDIT_WIDTHS || '1280,390').split(',').map(Number)) {
    const theme = width === 1280 ? 'light' : 'dark';
    const context = await browser.newContext({viewport:{width,height:Number(process.env.FILES_AUDIT_HEIGHT || 900)},serviceWorkers:'block'});
    await context.addInitScript(() => {
      const Worker = window.Worker;
      window.Worker = class SafeWorker extends Worker {
        constructor(url, options) {
          if (String(url).startsWith('blob:')) throw new DOMException('Blob Workers are blocked by production CSP.');
          super(url, options);
        }
      };
    });
    await context.addInitScript(theme => localStorage.setItem('workdeck_theme',theme),theme);
    const records = fixtures.map(({bytes,family,text,...file}) => file);
    await context.route('**/api/**',async route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/me') return route.fulfill({json:{member:{id:'format-audit-fictional',theme}}});
      if (url.pathname === '/api/workdeck') return route.fulfill({json:{success:true,data:{files:records,folders:[],tags:[],settings:{theme}}}});
      if (url.pathname === '/api/filebox') {
        const fixture = fixtures.find(file => file.id === url.searchParams.get('fileId'));
        if (fixture) return route.fulfill({body:fixture.bytes,contentType:fixture.mime});
      }
      return route.fulfill({status:404,body:'Missing'});
    });
    const page = await context.newPage();
    const errors=[],failed=[],requests=[];
    page.on('pageerror',error => {
      if (!/localStorage.*sandboxed.*allow-same-origin|The operation is insecure\.|service.?worker.*sandboxed.*allow-same-origin|Failed to read the 'serviceWorker' property|^ResizeObserver loop/i.test(error.message)) errors.push(error.message);
    });
    page.on('response',response => { if (response.status()>=400 && response.url().includes('/files/file-viewer/')) failed.push(response.url()); });
    page.on('request',request => requests.push(request.url()));
    await page.route('**/api/users?thumbs=*', route => route.abort('failed'));
    page.on('console',message => { if (['error','warning'].includes(message.type())) console.error('BROWSER:',message.type(),message.text()); });
    try {
      await page.goto(origin+'/files/',{waitUntil:'domcontentloaded',timeout:60000});
      await page.waitForFunction(() => window.fileboxViewer?.state,{timeout:60000});
      const selected = process.env.FILES_AUDIT_FORMAT;
      const cases = selected ? fixtures.filter(file => file.name.endsWith('.'+selected) || file.family===selected) : fixtures;
      for (const fixture of cases) {
        console.log(`CHECK ${engine} ${width}px ${fixture.name}`);
        await page.evaluate(file => window.fileboxViewer.open(file),records.find(file => file.id===fixture.id));
        if (fixture.family === 'fallback') {
          await page.locator('#fbViewerBody .fb-viewer-fallback').waitFor({timeout:45000});
          assert.equal(await page.locator('#fbViewerDownload').isVisible(),true);
          assert.equal(await page.locator('#fbViewerBody .fb-file-viewer-host').count(),0);
          await page.locator('#fbViewerClose').click();
          continue;
        }
        const body=page.locator('#fbViewerBody'), toolbar=body.locator('[part~="toolbar"]').first();
        await toolbar.locator('.fb-file-viewer-title').waitFor({timeout:60000});
        assert.equal(await toolbar.locator('.fb-file-viewer-title').textContent(),fixture.name);
        assert.equal(await page.locator('#fbViewerTitle').isVisible(),false);
        assert.equal(await page.locator('#fbViewerDownload').isVisible(),false);
        assert.equal(await body.locator('.fb-code-wrap,.fb-table-wrap,.fb-pdf-stack,.pptx-preview-slide-wrapper,.video-js').count(),0,'no legacy renderer markup');
        assert.equal(await page.locator('.pswp').count(),0,'no PhotoSwipe overlay');
        if (fixture.family==='sheet') {
          await body.locator('.excel-wrapper').waitFor({timeout:30000});
          const canvasCount = await body.locator('.excel-wrapper canvas').count();
          assert.ok(canvasCount > 0,'spreadsheet table canvas rendered');
          const contrast = await page.evaluate(() => {
            const root = document.querySelector('.fb-file-viewer-host')?.shadowRoot;
            const canvas = root?.querySelector('.excel-wrapper canvas');
            if (!canvas) return null;
            const context = canvas.getContext('2d', {willReadFrequently:true});
            const pixels = context.getImageData(0,0,canvas.width,canvas.height).data;
            let light=0,dark=0;
            for (let i=0;i<pixels.length;i+=4) {
              const alpha=pixels[i+3], lum=(pixels[i]*299+pixels[i+1]*587+pixels[i+2]*114)/1000;
              if (alpha>200 && lum>185) light++;
              if (alpha>200 && lum<95) dark++;
            }
            return {
              width:canvas.width,height:canvas.height,hostDark:root.host.classList.contains('dark'),
              theme:root.querySelector('.excel-wrapper')?.dataset.spreadsheetTheme,
              rootBackground:getComputedStyle(root.querySelector('.excel-wrapper')).backgroundColor,
              bodyText:getComputedStyle(root.querySelector('.excel-wrapper')).getPropertyValue('--evt-body-text-color').trim(),
              bodyBackground:getComputedStyle(root.querySelector('.excel-wrapper')).getPropertyValue('--evt-body-bg-color').trim(),
              headerText:getComputedStyle(root.querySelector('.excel-wrapper')).getPropertyValue('--evt-header-text-color').trim(),
              headerBackground:getComputedStyle(root.querySelector('.excel-wrapper')).getPropertyValue('--evt-header-bg-color').trim(),
            };
          });
          assert.equal(contrast.hostDark,theme==='dark');
          assert.equal(contrast.theme,theme);
          assert.equal(contrast.theme,theme);
          assert.notEqual(contrast.bodyText,contrast.bodyBackground,'spreadsheet body foreground contrasts with its background');
          const explicitLegacyStyle = await page.evaluate(() => {
            const root = document.querySelector('.fb-file-viewer-host')?.shadowRoot;
            const cache = window.fileboxViewer.fileViewerController?.getApi?.();
            const canvas = root?.querySelector('.excel-wrapper canvas');
            return {canvas:!!canvas, hostDark:root?.host.classList.contains('dark'), api:!!cache};
          });
          if (fixture.name.endsWith('.xls') && theme==='dark') assert.deepEqual(explicitLegacyStyle,{canvas:true,hostDark:true,api:true});
          await page.waitForFunction(async () => {
            const result = await window.fileboxViewer.fileViewerController.searchDocument('First row');
            return result?.total > 0;
          },{},{timeout:20000});
          const second = body.locator('.sheet-tab').filter({hasText:'Second sheet'});
          if (await second.count()) {
            await second.click();
            await page.waitForFunction(() => window.fileboxViewer.fileViewerController.getViewState()?.spreadsheet?.sheetId===1);
          }
          assert.equal(requests.some(url=>url.includes('/vendor/xlsx/sheet.worker.js')),false,'no blob worker is attempted under Holm CSP');
        } else if (fixture.family==='html') {
          await page.frameLocator('#fbViewerBody iframe').getByText(fixture.text).waitFor();
          assert.equal(await page.evaluate(() => document.body.dataset.compromised),undefined);
          assert.equal(requests.some(url=>url.includes('tracking.example.invalid')),false);
        } else if (fixture.family==='image') {
          await body.locator('img').first().waitFor();
          assert.equal(await body.locator('img').first().evaluate(img=>img.complete && img.naturalWidth>0),true);
        } else if (fixture.family==='audio' || fixture.family==='video') {
          const media = body.locator(fixture.family);
          await media.waitFor();
          await page.waitForFunction(() => {
            const root=document.querySelector('.fb-file-viewer-host')?.shadowRoot;
            return root?.querySelector('audio,video')?.readyState>=1;
          },{},{timeout:30000});
          assert.equal(await media.evaluate(el=>el.duration>0),true);
        } else if (fixture.text && fixture.family!=='pdf') await body.getByText(fixture.text,{exact:false}).first().waitFor();
        if (fixture.family==='pdf') assert.ok(requests.some(url=>url.includes('/vendor/pdf/pdf.worker.mjs')));
        if (fixture.name.endsWith('.pptx')) assert.ok(requests.some(url=>url.includes('/vendor/pptx/pptx.worker.js')));
        await assertFilesToolbarLayout(page, fixture.name);
        await assertFilesPrintMenu(page, fixture.name);
        if (fixture.family === 'pdf') {
          const search = toolbar.locator('input[type="search"]');
          await search.fill('Format audit');
          await search.press('Enter');
          await page.waitForFunction(() => window.fileboxViewer.fileViewerController.getSearchState()?.total > 0);
          assert.equal(await search.evaluate(el => el.getRootNode().activeElement === el), true, 'search retains focus after regrouping');
          const zoom = toolbar.getByRole('button', {name:'Zoom in', exact:true});
          if (await zoom.isEnabled()) {
            const before = await page.evaluate(() => window.fileboxViewer.fileViewerController.getZoomState()?.scale);
            await zoom.click();
            await page.waitForFunction(before => window.fileboxViewer.fileViewerController.getZoomState()?.scale !== before, before);
          }
          await assertFilesToolbarLayout(page, fixture.name + ' after search/zoom');
          const scrolled = await body.locator('.pdf-wrapper').evaluate(el => {
            el.scrollTop = 200;
            return el.scrollTop;
          });
          assert.ok(scrolled > 0, 'multi-page PDF actually scrolls');
          await assertFilesToolbarLayout(page, fixture.name + ' after scroll');
          // Resizing the same open viewer must not lose controls or change its
          // toolbar placement, even across the desktop/mobile layout boundary.
          const viewport = page.viewportSize();
          for (const resizeWidth of [320, 1101]) {
            await page.setViewportSize({ ...viewport, width: resizeWidth });
            await assertFilesToolbarLayout(page, fixture.name + ' resized to ' + resizeWidth);
          }
          await page.setViewportSize(viewport);
        }
        // Native download must be original bytes, not a reformatted export.
        if ((fixture.family!=='code' || fixture.name==='source.js') && fixture.family!=='slides') {
          const event=page.waitForEvent('download');
          await toolbar.getByRole('button',{name:'Download',exact:true}).click();
          const download=await event;
          assert.equal(download.suggestedFilename(),fixture.name === 'Budget without extension' ? fixture.name + '.xlsx' : fixture.name);
          assert.deepEqual(await readFile(await download.path()),fixture.bytes);
        }
        const hostTheme = () => page.evaluate(() => {
          const host = document.querySelector('.fb-file-viewer-host');
          const root = host?.shadowRoot;
          return { dark: host?.classList.contains('dark'), theme: root?.querySelector('.file-viewer-web-shell')?.dataset.viewerTheme };
        });
        assert.deepEqual(await hostTheme(),{dark:theme==='dark',theme});
        const themeButton=toolbar.getByRole('button',{name:/Switch to (dark|light) mode/});
        if (await themeButton.count()) {
          const nextTheme = theme === 'dark' ? 'light' : 'dark';
          await themeButton.click();
          await page.waitForFunction(next => {
            const host = document.querySelector('.fb-file-viewer-host');
            const root = host?.shadowRoot;
            return root?.querySelector('.file-viewer-web-shell')?.dataset.viewerTheme === next && host?.classList.contains('dark') === (next === 'dark');
          },nextTheme);
          assert.deepEqual(await hostTheme(),{dark:nextTheme==='dark',theme:nextTheme});
        }
        await toolbar.locator('.fb-file-viewer-title').waitFor();
        await assertFilesToolbarLayout(page, fixture.name + ' after theme change');
        await assertFilesPrintMenu(page, fixture.name + ' after theme change');
        assert.equal(await toolbar.evaluate(el=>el.scrollWidth<=el.clientWidth),true,'toolbar fits viewport');
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
        if (['Budget.xlsx','report.pdf','sample-presentation.pptx','pixel.png'].includes(fixture.name)) await page.screenshot({path:`/tmp/workdeck-format-audit/${engine}-${width}-${fixture.name}.png`});
        await toolbar.getByRole('button',{name:'Close preview',exact:true}).click();
        assert.equal(await page.locator('#fbViewer').isVisible(),false);
        assert.equal(await body.locator('.fb-file-viewer-host').count(),0);
        console.log(`PASS ${fixture.name}: unified toolbar, actual ${fixture.family} renderer, original download, clean close`);
      }
      assert.deepEqual(failed,[],'no missing self-hosted renderer assets');
      assert.deepEqual(requests.filter(url=>/\/files\/file-viewer\//.test(url) && new URL(url).origin!==origin),[]);
      assert.deepEqual(errors,[]);
      console.log(`PASS ${engine} ${width}px: ${cases.length} format cases`);
    } finally { await context.close(); }
  }
} finally { await browser.close(); await new Promise(resolve=>server.close(resolve)); }
