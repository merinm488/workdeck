# Workdeck on Holm: migration and compatibility

The Workdeck production app runs on Holm at https://mer-workdeck.fazt.sh.
All eleven workspace apps are deployed on Holm: Todo, Kanban, Minutes,
Calendar, Docs, Sheets, Forms, Slides, Draw, Files and Blog. The separate
Preview beta opens local files without creating workspace records.

This was an application migration, **not an account-data migration**. Holm
accounts and their workspaces started fresh. Do not copy legacy account hashes,
access keys, TextDB records or the old `/api/*` handlers into a Holm package.
The original Express/Vercel stack is retained for legacy builds and regression
tests, and some of its frontend assets are inputs to the Holm build. See the
[README](../README.md#build-test-and-deploy) for the current build/test flow.

## What changed

- **Sign-in and routing:** `/` is public for visitors and sends signed-in members
  to `/home`; `/apps` is a public catalogue. `/account` redirects to `/home`.
  The account menu links to Holm's sign-in management. Private handlers use
  Holm's verified member cookie, not a key or hash supplied by the client.
- **Storage and saves:** app records and workspace tags use Holm member-private
  document collections, while suite preferences use member-private KV. Editors
  with version checks reject stale saves. Minutes updates linked Todo actions
  in the same member transaction and can reference Calendar events. Forms can
  link a member-private Sheets workbook and sync responses to it.
- **Sharing and publishing:** explicit tokenized snapshots in app-wide storage
  keep public viewers separate from member data. Docs, Sheets, Slides and Draw
  support read-only links; shared Forms also accept anonymous submissions and
  keep answers private to the owner. Blog publishes a snapshot at a unique root
  slug. Unpublishing disables the snapshot but reserves the slug until the post
  is deleted or the address changes.
- **Workspace and Files:** Home handles suite-wide search, recency, creation and
  tagging. Deleting a tag deletes tagged items in single-tag apps, but only
  removes that tag from Files and folders. File metadata, bytes and thumbnails
  use separate member-private records. Files uses a bundled viewer for supported
  formats; the separate Preview beta does not upload or save source files.

## AI/MCP on Holm

The Holm build combines [`auth/mcp-contract.json`](auth/mcp-contract.json)
with [`auth/mcp-extra-contract.js`](auth/mcp-extra-contract.js) to produce
`api/contract.json`. Handlers live in [`auth/mcp.js`](auth/mcp.js) and
[`auth/mcp-extra.js`](auth/mcp-extra.js). Deploy with `--spec-v1` to a node
that supports named operations and connected agents. Holm owns `/_holm/mcp`;
do not route `/api/mcp` to the legacy handler or configure legacy MCP secrets
for the Holm deployment. `auth: user` does not require membership in a Space.
Handlers use the verified current member's storage, not a client-selected ID.

In **Settings → Connect AI**, copy the displayed URL into a client that supports
remote Streamable HTTP, OAuth and automatic client registration. Sign in and
review the requested tools in Holm. To disconnect, choose **Manage Connections**
or open `/_holm/connect/connections` on the Workdeck host while signed in.
Removing client-side credentials alone does not revoke the server-side grant.

Holm preserves the 29 legacy tool names and adds `docs_create` and `docs_update`.
It restricts file transfers to 100 KiB and does not expose deletion, publishing
or account settings. AI cannot edit shared Docs, Forms, Slides, Draw or Sheets
until the owner unshares them. The `sheet_cells` compatibility tool requests
write consent; use `sheet_read_cells` for read-only access. Tool and risk
changes can require renewed consent. See the [agent reference](../public/llms.txt)
and the [Holm platform reference](https://holmhq.com/llms-full.txt).

For historical deployment and browser-check evidence, see the
[consistency review](CONSISTENCY-REVIEW.md) and [UI audit](UI-CONSISTENCY-AUDIT.md).
