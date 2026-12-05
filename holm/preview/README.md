# Workdeck Preview (beta)

A stateless app at `/preview/`, linked from `/apps` and both Workdeck **New** menus.
It deliberately does not replace Files or create workspace records. There is no
saved-file filter because this app has no saved files. The Files app uses a
separate build from this directory with additional renderers for uploaded files.

## Boundaries

- Local picker/drop: ZIP, EML, MSG, DOC, DOCX, ODT, TXT, Markdown.
- 25 MiB input limit; 10 MiB archive-entry preview limit.
- Four small fictional sample files are authored for Workdeck (MIT); no real
  customer/account data is shipped. The ZIP-based samples are ordinary stored
  ZIP containers with deterministic timestamps.
- No file APIs, uploads, remote-URL input, analytics or browser file persistence.
  Archive IndexedDB caching is explicitly disabled. Only the theme preference
  is saved. Source bytes are released when the viewer is closed.
- Self-hosted scripts, workers and WASM, with restrictive CSP and blocked DOCX
  external links/resources. Email content uses the library's sanitized sandbox.
- ODT is a text preview, not a layout-faithful rendering. Password-protected,
  damaged and unsupported files may fail. No Office editing or conversion.
- No CAD, PPT, Full preset or specialist runtime dependencies. The library is
  pinned to 3.3.7; `package-lock.json` pins the dependency closure. Vite is a
  build-only dependency and is not deployed.

## Build

From the repository root:

```sh
npm ci --prefix docs-src --ignore-scripts
npm ci --prefix holm/preview --ignore-scripts
node scripts/build-holm-landing.mjs /tmp/workdeck-holm-release
holm app validate --spec-v1 /tmp/workdeck-holm-release
```

The Holm builder calls `scripts/build-preview.mjs`. Vite emits hashed lazy
chunks and copies selected renderer assets to `/preview/file-viewer/` for the
local viewer. The separate Files integration is built under `/files/file-viewer/`.
The archive Worker resolves its sibling WASM without a `wasmUrl` override; an
explicit override makes Flyfish create a blob Worker, which Holm blocks. The
browser test server reproduces Holm's same-origin-only Worker policy.
The builder checks required workers/WASM and collects production dependency
licenses into `/preview/notices.txt`. It never deploys this source directory,
`node_modules`, package manifests, private fixtures or credentials.

For a Preview-only build, `npm run build --prefix holm/preview -- --outDir /tmp/preview-only`
works, but the shell expects Workdeck's shared theme, icon and font assets.

## Checks

Build the release first, then:

```sh
node --test test/holm-preview.test.mjs test/holm-new-menu.test.mjs
PLAYWRIGHT_PATH=/path/to/playwright/index.mjs node test/preview.browser.mjs
PREVIEW_BROWSER=webkit PLAYWRIGHT_PATH=/path/to/playwright/index.mjs node test/preview.browser.mjs
PLAYWRIGHT_PATH=/path/to/playwright/index.mjs node test/new-menu.browser.mjs
npm audit --prefix holm/preview
```

Browser checks use real packaged engines on desktop/mobile widths: samples,
ZIP entry navigation, local text/drop, hostile email resources, input limits,
malformed files, theme changes, disposal, race handling, no persistence, no
uploads or workspace API calls, and self-hosted runtime requests. Screenshots
are written outside the repo in `/tmp/workdeck-preview-browser`.

Set `PREVIEW_EXTRA_FIXTURES` to an external directory containing `test.doc` and
`sample.msg` for optional real binary-format checks. These are not production
assets. Upstream public samples used during initial evaluation came from
`apps/viewer-demo/public/example/` at File Viewer commit
`3d8a37c7fd3114b3f85bdc70fdced39765c55bcc`.

Set `WORKDECK_UI_ORIGIN=https://mer-workdeck.fazt.sh` to verify the deployed app;
only fictional/local fixtures are opened, with no workspace writes.
