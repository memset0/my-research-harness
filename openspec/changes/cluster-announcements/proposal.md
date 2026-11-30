# Proposal

## Why

Operators change the shared GPU-cluster infrastructure while others depend on
it. They restart a node's core, change ticket sync behavior, or deploy central
while tickets are live. Today the only record is the operator's private notes,
so a collaborator or an agent on another device can't learn what happened, or
why their ticket's line dropped. memon needs one official cluster announcement
feed. The super admin posts to it after such actions, and every cluster user
can ask "what is new since I last looked".

## What Changes

- Central keeps an ordered feed of **cluster announcements** in a new embedded
  SQLite file beside the other central state. Each announcement has an
  increasing id, a title, a Markdown body, a kind (`maintenance`, `incident`,
  `release`, `notice`), its author, and creation and edit times.
- Announcements concern the GPU clusters only. Reading them requires
  `access_clusters` (admins and the super admin). Posting, editing and deleting
  require a new `post_announcements` capability, held by `super_admin` only.
  Users, guests and share viewers can't reach the feed.
- **Read cursors.** Central remembers, per reader, the newest announcement id
  that reader has seen. Each Bearer token is its own reader, so each device or
  agent has its own cursor. A browser session uses its account's cursor. Listing
  never moves a cursor. Readers mark seen explicitly.
- **HTTP API** under `/api/announcements`: list (`after` / `since` / `limit`),
  unread, mark seen, and post/edit/delete.
- **Website:**
  - a new Announcements section in the admin area at `/manage/announcements`;
  - an Announcements entry in the sidebar footer under Clusters, with an
    unread count badge.

  Opening the page marks what it shows as seen. The super admin posts and edits
  there through shadcn dialogs.
- **CLI:**
  - `memon news` prints unread announcements, then advances this credential's
    cursor. `--peek`, `--all`, `--since`, `--limit` and `--json` are also
    available.
  - `memon news post|edit|delete` are for the super admin.
- **Bundled skills:** the GPU tickets guide tells agents to run `memon news`
  before ticket work and to take reported maintenance into account.
- Not included: an MCP server (the API is shaped so one can wrap it), delivery
  channels (email, push), audiences beyond `access_clusters`, and automatic
  posting by deploy scripts (an operator script can call `memon news post`).

## Capabilities

### New Capabilities

- `cluster-announcements`: the announcement feed, its storage, access, per-reader
  cursors, HTTP API, website page and `memon news` commands.

### Modified Capabilities

- `user-accounts`: the capability table gains `post_announcements` (super admin
  only), and `access_clusters` now covers reading cluster announcements.

## Impact

- New central store `apps/web/lib/server/announcements-store.ts` (SQLite). The
  AGENTS.md storage hard rule lists it.
- New routes `apps/web/app/api/announcements/**` and page
  `apps/web/app/manage/announcements/`. Changes to the admin navbar sections,
  the sidebar footer and the capability path rules.
- The token lookup also reports which token authenticated, so cursors can be
  kept per token. Revoking a token drops its cursor.
- CLI command `packages/cli/src/commands/news.ts`, and the
  `memon-research/gpu-tickets.md` skill text.
- Release: the CLI and skills change, so this is a MINOR release; central needs
  redeploying.
