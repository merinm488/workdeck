// Real Files modal + real, selectively bundled File Viewer renderers. File bytes
// come from local fictional fixtures through the existing authenticated endpoint.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, stat, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { assertFilesToolbarLayout, assertFilesPrintMenu } from './helpers/files-toolbar.mjs';
const playwright = await import(process.env.PLAYWRIGHT_PATH || 'playwright');
const browserType = process.env.FILES_VIEWER_BROWSER || 'chromium';
const root = path.resolve(process.env.WORKDECK_UI_BUILD || '/tmp/workdeck-holm-release', 'web');
const fixtures = path.resolve('holm/preview/public/samples');
const types = { '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css', '.html':'text/html', '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.wasm':'application/wasm', '.woff2':'font/woff2' };
const content = { docx:'welcome.docx', odt:'welcome.odt', eml:'welcome.eml', mbox:'welcome.mbox', zip:'welcome.zip', tar:'welcome.tar', tgz:'welcome.tgz', gz:'welcome.gz', txt:'A very long filename <safe> & readable '.repeat(5) + '.txt', md:'welcome.md', broken:'broken.docx' };
const inline = { txt:Buffer.from('A private text preview.'), md:Buffer.from('# Markdown preview\n\nA short note.'), broken:Buffer.from('PK\u0003\u0004broken') };
const jsonSamples = {
  json: ['sample.json', 'application/json', '{"name":"JSON file preview","enabled":true,"count":3,"html":"<img src=x onerror=alert(1)>"}'],
  jsonupper: ['sample.JSON', 'application/octet-stream', '{"name":"Uppercase JSON preview"}'],
  jsonc: ['settings.jsonc', 'application/json', '// JSON with comments\n{"name":"JSONC file preview"}'],
  json5: ['settings.json5', 'application/json5', "{name:'JSON5 file preview',}"],
  invalidjson: ['unfinished.json', 'application/json', '{"name":"Unfinished JSON preview",'],
};
for (const [key, [name, , source]] of Object.entries(jsonSamples)) {
  content[key] = name;
  inline[key] = Buffer.from(source);
}
if (process.env.FILES_VIEWER_EXTRA_FIXTURES) Object.assign(content, { doc:'test.doc', msg:'sample.msg' });
const files = Object.fromEntries(Object.keys(content).map(ext => [`file_${ext}_abcdef`, {
  id:`file_${ext}_abcdef`, name: content[ext] || `welcome.${ext}`, mime: jsonSamples[ext]?.[1] || (ext === 'eml' ? 'message/rfc822' : ext === 'zip' ? 'application/zip' : 'application/octet-stream'),
  size: 1, tags:[], updatedAt:'2026-12-02T00:00:00.000Z', createdAt:'2026-12-02T00:00:00.000Z',
}]));
const server = createServer(async (req,res) => {
  try {
    const url = new URL(req.url,'http://local');
    if (url.pathname === '/api/me' || url.pathname === '/api/workdeck' || url.pathname === '/api/filebox') return res.writeHead(500).end('Browser test must intercept API');
    let file = path.join(root,url.pathname);
    if (!file.startsWith(root+'/')) throw Error('Invalid path');
    if ((await stat(file)).isDirectory()) file=path.join(file,'index.html');
    // Match production: static, same-origin workers are allowed; blob workers are not.
    res.setHeader('Content-Security-Policy',"worker-src 'self'");
    res.setHeader('Content-Type',types[path.extname(file)] || 'application/octet-stream');
    res.end(await readFile(file));
  } catch { res.writeHead(404).end('Missing'); }
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=process.env.WORKDECK_UI_ORIGIN || `http://127.0.0.1:${server.address().port}`;
const browser=await playwright[browserType].launch({headless:true});
const screenshots = '/tmp/workdeck-files-toolbar';
await mkdir(screenshots,{recursive:true});
try {
  const scenarios = [[1280,'docx','A project brief'],[390,'odt','A simple note'],[1280,'eml','A team update'],[390,'mbox','An MBOX update'],[1280,'zip','Read me.txt'],[390,'tar','Read me.txt'],[1280,'tgz','Read me.txt'],[390,'txt','A private text preview.'],[1280,'txt','A private text preview.'],[1280,'md','Markdown preview']];
  scenarios.push([1280,'json','JSON file preview'],[390,'json','JSON file preview'],[1280,'jsonupper','Uppercase JSON preview'],[390,'jsonc','JSONC file preview'],[1280,'json5','JSON5 file preview'],[390,'invalidjson','Unfinished JSON preview']);
  const selected = process.env.FILES_VIEWER_FORMAT;
  const cases = selected ? scenarios.filter(([, ext]) => ext === selected) : scenarios;
  for (const [width, ext, needle] of cases) {
    const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
    const theme = ext === 'md' || (ext === 'json' && width === 390) ? 'light' : 'dark';
    await context.addInitScript(theme => localStorage.setItem('workdeck_theme',theme), theme);
    await context.route('**/api/**', async route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/me') return route.fulfill({json:{member:{id:'files-viewer-test',theme}}});
      if (url.pathname === '/api/workdeck') return route.fulfill({json:{success:true,data:{files:Object.values(files),folders:[],tags:[],settings:{theme}}}});
      if (url.pathname === '/api/filebox') {
        const record = files[url.searchParams.get('fileId')];
        if (!record) return route.fulfill({status:404,body:'Missing'});
        const fileRoot = /^(test\.doc|sample\.msg)$/.test(record.name) ? process.env.FILES_VIEWER_EXTRA_FIXTURES : fixtures;
        const key = record.id.split('_')[1];
        const bytes = inline[key] || await readFile(path.join(fileRoot,record.name));
        return route.fulfill({contentType:record.mime,body:bytes});
      }
      return route.fulfill({status:404,body:'Missing API'});
    });
    const page=await context.newPage(), errors=[], requests=[];
    page.on('pageerror',error => {
      // Email is deliberately rendered in a no-same-origin sandbox. Browsers
      // report blocked storage/security operations from that isolated document;
      // these are expected only after the sanitized email itself renders.
      if (!/localStorage.*sandboxed.*allow-same-origin|The operation is insecure\.|service.?worker.*sandboxed.*allow-same-origin/i.test(error.message)) errors.push(error.message);
    });
    page.on('request',request=>requests.push(request.url()));
    await page.route('**/api/users?thumbs=*', route => route.abort('failed'));
    try {
      await page.goto(`${origin}/files/?id=file_${ext}_abcdef`,{waitUntil:'domcontentloaded',timeout:60000});
      await page.locator('#fbViewer').waitFor({state:'visible',timeout:60000});
      assert.equal(await page.locator('#fbViewerTitle').textContent(),files[`file_${ext}_abcdef`].name);
      await page.locator('#fbViewerBody').getByText(needle,{exact:false}).first().waitFor({timeout:45000});
      const integrated = true;
      const toolbar = page.locator('#fbViewerBody [part~="toolbar"]').first();
      if (integrated) {
        await toolbar.locator('.fb-file-viewer-title').waitFor();
        assert.equal(await toolbar.locator('.fb-file-viewer-title').textContent(),files[`file_${ext}_abcdef`].name);
        assert.equal(await page.locator('#fbViewerTitle').isVisible(),false,'no separate filename bar');
        assert.equal(await page.locator('#fbViewerDownload').isVisible(),false,'no duplicate download button');
        assert.equal(await toolbar.getByRole('button',{name:'Download',exact:true}).count(),1);
        assert.equal(await toolbar.getByRole('button',{name:'Close preview',exact:true}).count(),1);
        if (ext === 'txt') {
          assert.equal(await toolbar.locator('.fb-file-viewer-title').locator('*').count(),0,'filename is plain text');
          assert.equal(await toolbar.locator('.fb-file-viewer-title').evaluate(el => el.scrollWidth > el.clientWidth),true,'long filename truncates');
        }
        if (jsonSamples[ext]) {
          assert.equal(await page.locator('#fbViewerBody .code-viewer').count(),1,'JSON uses the File Viewer code renderer');
          assert.equal(await page.locator('#fbViewerBody .fb-code-wrap').count(),0,'legacy highlighter is not used');
          assert.equal(await page.locator('#fbViewerBody .code-viewer img').count(),0,'JSON content is not interpreted as HTML');
        }
        if (['docx','md','txt'].includes(ext) || jsonSamples[ext]) {
          const zoom = toolbar.getByRole('button',{name:'Zoom in',exact:true});
          if (await zoom.isVisible()) await zoom.click();
          await toolbar.getByRole('button',{name:`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`,exact:true}).click();
          await toolbar.locator('.fb-file-viewer-title').waitFor();
          assert.equal(await toolbar.locator('.fb-file-viewer-title').count(),1,'filename survives toolbar rerenders');
          const downloadEvent = page.waitForEvent('download');
          await toolbar.getByRole('button',{name:'Download',exact:true}).click();
          const download = await downloadEvent;
          const actual = await readFile(await download.path());
          assert.deepEqual(actual,inline[ext] || await readFile(path.join(fixtures,content[ext])),'native download preserves original bytes');
        }
        await assertFilesToolbarLayout(page, ext);
        await assertFilesPrintMenu(page, ext);
        assert.equal(await toolbar.evaluate(el => el.scrollWidth <= el.clientWidth),true,'toolbar does not overflow');
      } else {
        assert.equal(await page.locator('#fbViewerTitle').isVisible(),true);
        assert.equal(await page.locator('#fbViewerDownload').isVisible(),true,'fallback still offers download');
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
      if (['zip', 'tar', 'tgz'].includes(ext)) {
        await page.locator('#fbViewerBody').getByText('Read me.txt',{exact:true}).first().click();
        const contents = ext === 'zip' ? 'You are looking inside a ZIP archive.' : 'Workdeck archive sample';
        await page.locator('#fbViewerBody').getByText(contents,{exact:false}).first().waitFor();
      }
      assert.ok(requests.some(url=>url.includes(`/api/filebox?fileId=file_${ext}_abcdef`)));
      assert.equal(requests.some(url=>url.includes('/api/workdeck') && url.includes('fileId=')),false);
      // Files retains its established CDN-backed renderers. The new File Viewer
      // module itself and its DOCX/archive worker/WASM assets must be local.
      assert.deepEqual(requests.filter(url => /file-viewer|flyfish/i.test(url) && new URL(url).origin !== origin), [], 'File Viewer assets are self-hosted');
      assert.ok(requests.some(url=>url.includes('/files/file-viewer/files-viewer.js')));
      if (['zip', 'tar', 'tgz'].includes(ext)) assert.ok(requests.some(url=>url.includes('/files/file-viewer/file-viewer/vendor/libarchive/worker-bundle.js')));
      if (['docx','txt','md','json'].includes(ext)) await page.screenshot({path:`${screenshots}/${browserType}-${ext}-${width}.png`});
      if (integrated) await toolbar.getByRole('button',{name:'Close preview',exact:true}).click();
      else await page.locator('#fbViewerClose').click();
      assert.equal(await page.locator('#fbViewer').isVisible(),false);
      assert.equal(await page.locator('#fbViewerBody').locator('.fb-file-viewer-host').count(),0);
      assert.deepEqual(errors,[]);
      console.log(`PASS Files ${ext} ${width}px: unified toolbar or download fallback, original bytes and clean close`);
    } catch (error) {
      console.error('PREVIEW:',await page.locator('#fbViewerBody').innerText());
      throw error;
    } finally { await context.close(); }
  }
} finally { await browser.close(); await new Promise(resolve=>server.close(resolve)); }
