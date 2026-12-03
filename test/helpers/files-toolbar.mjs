import assert from 'node:assert/strict';

// Check actual geometry, not just scrollWidth: a floating PDF ribbon can fit
// inside the viewport while still being in entirely the wrong place.
export async function assertFilesToolbarLayout(page, label = '') {
  await page.waitForFunction(() => {
    const state = window.fileboxViewer.fileViewerController?.getState();
    const root = document.querySelector('.fb-file-viewer-host')?.shadowRoot;
    // PDF mounts progressively: core `ready` precedes the worker loading the
    // document. Audit the final controls, not the temporary loading toolbar.
    const pdfLoading = root?.querySelector('.pdf-state');
    return state?.ready && !state.loading && (!pdfLoading || pdfLoading.hidden);
  }, {}, { timeout: 60000 });
  // Theme changes reload the renderer and then restore view state, which can
  // rebuild the controls again just after `ready`. Wait for that layout turn.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const layout = await page.locator('#fbViewerBody [part~="toolbar"]').evaluate(toolbar => {
    const rect = el => {
      const { x, y, width, height, right, bottom } = el.getBoundingClientRect();
      return { x, y, width, height, right, bottom };
    };
    const root = toolbar.getRootNode();
    const actions = toolbar.querySelector('.fb-file-viewer-actions');
    return {
      position: toolbar.dataset.toolbarPosition,
      toolbar: rect(toolbar), host: rect(root.host),
      content: rect(root.querySelector('[part~="content"]')),
      title: rect(toolbar.querySelector('.fb-file-viewer-title')),
      close: rect(toolbar.querySelector('.fb-file-viewer-close')),
      titles: toolbar.querySelectorAll('.fb-file-viewer-title').length,
      closes: toolbar.querySelectorAll('.fb-file-viewer-close').length,
      groups: toolbar.querySelectorAll('.fb-file-viewer-actions').length,
      overflow: toolbar.scrollWidth > toolbar.clientWidth,
      actionRects: actions ? Array.from(actions.children, rect) : [],
      controls: Array.from(toolbar.querySelectorAll('button,input')).filter(el => el.getClientRects().length && !el.closest('[role="menu"]')).map(rect),
    };
  });
  const { toolbar, host, content, title, close } = layout;
  const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) <= 2, `${label}: ${message} (${actual} vs ${expected})`);
  assert.equal(layout.position, 'top-center', `${label}: every renderer explicitly uses the top toolbar`);
  near(toolbar.y, host.y, 'toolbar is at top of viewer');
  near(toolbar.x, host.x, 'toolbar starts at viewer edge');
  near(toolbar.width, host.width, 'toolbar spans viewer');
  assert.ok(content.y >= toolbar.bottom - 1, `${label}: toolbar reserves space, never overlays document`);
  assert.ok(content.height > 80, `${label}: document retains usable height`);
  assert.ok(title.width >= 32, `${label}: filename remains visible`);
  near(close.right, toolbar.right - 10, 'close stays at right edge');
  assert.equal(layout.titles, 1);
  assert.equal(layout.closes, 1);
  assert.equal(layout.groups, 1);
  assert.equal(layout.overflow, false, `${label}: no horizontal toolbar scroll`);
  assert.ok(layout.actionRects.length > 0, `${label}: native actions remain available`);
  for (const control of layout.controls) {
    assert.ok(control.x >= toolbar.x - 1 && control.right <= toolbar.right + 1 && control.y >= toolbar.y - 1 && control.bottom <= toolbar.bottom + 1, `${label}: control stays inside toolbar: ${JSON.stringify(control)}`);
  }
  // Flex lines can contain groups and buttons with slightly different heights.
  const rows = [];
  for (const rect of layout.actionRects) {
    const center = rect.y + rect.height / 2;
    let row = rows.find(row => Math.abs(row.center - center) < 2);
    if (!row) rows.push(row = { center, left: rect.x, right: rect.right });
    row.left = Math.min(row.left, rect.x);
    row.right = Math.max(row.right, rect.right);
  }
  for (const row of rows) near((row.left + row.right) / 2, toolbar.x + toolbar.width / 2, 'each row of actions is centered independently of filename');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
}

export async function assertFilesPrintMenu(page, label = '') {
  const toolbar = page.locator('#fbViewerBody [part~="toolbar"]');
  const print = toolbar.locator('[data-viewer-toolbar-key="print"]');
  if (!await print.count() || !await print.isEnabled()) return;
  await print.click();
  const panel = toolbar.locator('[role="menu"]');
  await panel.waitFor({ state: 'visible' });
  const result = await panel.evaluate(el => {
    const root = el.getRootNode(), bounds = el.getBoundingClientRect();
    const shell = root.host.getBoundingClientRect();
    const items = Array.from(el.querySelectorAll('[role="menuitem"]'));
    return {
      inside: bounds.left >= shell.left && bounds.right <= shell.right && bounds.top >= shell.top && bounds.bottom <= shell.bottom,
      // A visible CSS box may still be clipped by a scroll container or covered
      // by document content. Hit-test both menu items to catch that regression.
      reachable: items.every(item => {
        const r = item.getBoundingClientRect();
        return item.contains(root.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }),
    };
  });
  assert.equal(result.inside, true, `${label}: print menu stays inside viewer`);
  assert.equal(result.reachable, true, `${label}: print options are not clipped or covered`);
  await print.click();
  await panel.waitFor({ state: 'hidden' });
}
