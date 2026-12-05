# Workdeck

Workdeck brings your everyday tools into one personal workspace: one sign-in, one dashboard, and links between your files. [Open Workdeck](https://mer-workdeck.fazt.sh/).

## What is Holm?

[Holm](https://holmhq.com/) is a self-hosted application platform for individuals and small teams. One server hosts static assets and runs server-side JavaScript; a SQLite database holds the node's state. Holm provides built-in sign-in, app-wide and member-private storage, and a consent-based gateway for AI clients. Workdeck uses those services in production instead of its former Vercel/TextDB backend. See the [official Holm reference](https://holmhq.com/llms-full.txt) for details.

## Using Workdeck

Sign in through Holm to open `/home`. From there, use **New** to create a file or open an app, search by title, browse recent files, filter by app or tag, and switch between grid and list views. Your theme, view and recent files follow your account. Use **Settings → Your sign-ins** to manage linked sign-in methods. The old Workdeck access keys and account data were not carried over.

| App | What it does |
| --- | --- |
| Docs | Write Markdown or plain text, search and archive documents, and link to other workspace files with mentions and backlinks. |
| Sheets | Edit Univer spreadsheets and import or export CSV/XLSX. |
| Forms | Build forms with form-js, collect responses through public links, review summaries and sync responses to Sheets. |
| Slides | Build slide decks with templates and a Fabric.js editor, then present or share them. |
| Draw | Sketch on an infinite canvas and share a read-only drawing. |
| Files | Upload files, organize them in nested folders, apply tags, and preview supported documents, spreadsheets, presentations, PDFs, images, media, email and archives. |
| Todo | Organize tasks in lists with priorities and due dates. |
| Calendar | Manage multiple calendars, recurring events, reminders, linked files, Todo overlays and ICS import/export. |
| Kanban | Track cards with columns, swimlanes, checklists, and comments on a SortableJS board. |
| Minutes | Capture meeting notes, decisions and actions; link Calendar events, create linked Todo tasks, and review or print meeting minutes. Approval names are self-reported; there is no audio transcription or real-time co-editing. |
| Blog | Draft posts in Quill and explicitly publish selected posts at public `/<slug>` URLs. Unpublishing disables the page but reserves its address for that post. |
| Preview (beta) | Open supported local documents, emails and archives without uploading them or creating a workspace record. It is separate from Files. |

Docs, Sheets, Slides and Draw offer read-only public links. Public Forms links accept responses without sign-in. Otherwise, workspace records stay private to the signed-in member. Deleting a tag also deletes items in single-tag apps that carry it; Files and folders instead keep their contents and lose only the deleted tag. Deleting a folder removes its descendants and their contents.

**Files upload limit:** 300 KiB per file by default, reported by `GET /api/filebox?limits=1`. Operators can set `FILES_MAX_FILE_SIZE` in Holm's app environment. Workdeck accepts values up to 12 MiB; the node's own limits can still constrain uploads. The separate AI connector limit is 100 KiB per file.

## Connect an AI client

Open **Settings → Connect AI**, select a client, and use the remote Streamable HTTP MCP endpoint at [`https://mer-workdeck.fazt.sh/_holm/mcp`](https://mer-workdeck.fazt.sh/_holm/mcp). Sign in and review the requested tools on Holm's OAuth consent page. Use **Manage Connections** in the same menu to revoke access. Never give a client a Workdeck access key, Holm session cookie, or operator credential.

The connector exposes scoped workspace and editing tools for Docs, Sheets, Forms, Slides, Draw, Files, Todo, Calendar, Kanban and Blog drafts. It does not expose Minutes, account settings, deletion or publishing. A remote client cannot open a path on your device; it must supply the bytes for an upload, or you can upload through Files. See the [agent reference](public/llms.txt) and [Holm migration notes](holm/MIGRATION.md#aimcp-on-holm) for tool and consent details.

## Architecture

- [`holm/auth/`](holm/auth/) contains the Fetch entry point, the dashboard and shared UI, profile and workspace handlers, and the MCP contracts. `holm/<app>/` contains the production app adapters and handlers; the React Docs overlay is in [`holm/docs-src/`](holm/docs-src/).
- Private records are stored in Holm's **member-private document store (DS)**. Shared preferences such as theme, dashboard view and recency live in **member-private key-value storage (KV)**. File metadata, content and thumbnails are separate records, as are Sheets metadata, workbooks and thumbnails. Public shares and published posts use explicit snapshots in the **app-wide document store**, not direct access to a member's private records.
- [`scripts/build-holm-landing.mjs`](scripts/build-holm-landing.mjs) assembles the Holm v1 package. It combines the Holm adapters with retained frontend assets from `public/` and the top-level app directories, compiles the React Docs overlay, and builds both viewer bundles from [`holm/preview/`](holm/preview/). The package has a public `web/` directory and a private `api/` directory with the Fetch handler, templates and operation contract.
- Root [`api/`](api/), [`server/dev-server.js`](server/dev-server.js), [`vercel.json`](vercel.json), and [`scripts/build-dist.mjs`](scripts/build-dist.mjs) belong to the legacy Express/Vercel stack. `npm run dev` and `npm run build` still target that stack, not the production Holm app. The legacy local server uses local JSON in development and its Vercel configuration uses TextDB. Neither that storage adapter nor `.env.example` is used by the Holm release.

## Build, test and deploy

Use Node.js 22+, npm, and the [Holm CLI](https://holmhq.com/llms-full.txt). For an end-to-end local run, follow Holm's local-node setup and deploy to a disposable instance with test identities. The Workdeck package itself does not require a TextDB credential, legacy access key, or custom MCP OAuth secret.

```sh
npm ci --ignore-scripts
npm ci --prefix docs-src --ignore-scripts
npm ci --prefix holm/preview --ignore-scripts
node scripts/build-holm-landing.mjs /tmp/workdeck-holm-release
holm app validate --spec-v1 /tmp/workdeck-holm-release
node --test --test-concurrency=1 test/*.test.mjs
```

The automated suite includes Holm and legacy regression tests. Run it serially: package-build tests share locally patched viewer dependencies. For browser checks, see the [consistency review](holm/CONSISTENCY-REVIEW.md#reproduction) and [Preview checks](holm/preview/README.md#checks). For the existing production app, follow the deployment and live verification instructions in [`AGENTS.md`](AGENTS.md). Keep credentials, account data and test fixtures out of the release.

## License

MIT. Bundled third-party components retain their own licenses.
