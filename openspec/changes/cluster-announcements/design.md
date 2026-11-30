# Design

## Context

Central keeps account, token, GPU-pool and UI-preference state in embedded
SQLite files (`account-store.ts`, `gpu-pool/store.ts`, `ui-preferences-store.ts`).
Middleware resolves each request to an identity (`resolveIdentity`) and gates
paths through `PATH_RULES` in `apps/web/lib/server/auth/capabilities.ts`. Bearer
tokens resolve through `accounts.byToken`, which returns the account but not
which token was used. The sidebar footer already shows a Clusters entry for
`access_clusters`. CLI central-facing commands (`memon ticket …`) share one
credential resolver.

## Goals / Non-Goals

**Goals:** one small cluster feed with per-reader "since last fetch", usable
from the website, the HTTP API and the CLI. Posting should be cheap enough that
the operator, or an agent acting as the super admin on central, does it after
every disruptive action.

**Non-Goals:** delivery channels, finer audiences, comments, an MCP server, and
automatic posts from deploy tooling.

## Decisions

1. **Own SQLite file** `memon-announcements.sqlite3` in central's state
   directory, next to the GPU-pool DB. It has two tables:
   - `announcements`: `id INTEGER PRIMARY KEY AUTOINCREMENT` (never reused),
     the fields, and a `deleted_at` tombstone.
   - `cursors`: `reader TEXT PRIMARY KEY`, `seen_through INTEGER`.

   Reader keys are `token:<token key>` and `account:<id>`.
   *Alternative:* tables in the accounts DB. Rejected, because the stores stay
   independently disposable.
2. **Token identity.** `byToken` also reports a token key,
   `<token id>.<created ms>`. It is unique per token ever issued, because a
   token row id can be reused after a delete. It travels in the existing
   account header (middleware already overwrites a forged one), so routes can
   key the cursor. Session and Basic requests use the account key. A revoked
   token's cursor is never matched again. It is left as a few bytes of
   garbage rather than adding a hook from the account store into this one.
3. **Cursor starts at the present** lazily, on the reader's first unread or
   seen call, at the then-max id.
4. **Reads never move cursors; marking seen is explicit.** `memon news` calls
   unread, prints, then `seen {through: lastPrinted}`. Output lost before
   `seen` is shown again rather than skipped.
5. **Gating.** `PATH_RULES` maps `/api/announcements` and
   `/manage/announcements` to `access_clusters`. Write handlers also check
   `post_announcements`.
6. **UI.** The admin navbar gains Announcements after Clusters, and the sidebar
   footer gains an entry under Clusters with a `SidebarMenuBadge` for the unread
   count. The page is a compact list: kind `Badge`, Markdown body through the
   existing renderer, `Dialog` forms for the super admin. The client fetches
   with TanStack Query keys from `lib/query-keys.ts`. After the page loads the
   list, it posts `seen` and invalidates the unread query.

## Risks / Trade-offs

- [The super admin forgets to post] → the operator's notes and memory tell
  agents acting on central to post after restarts and deploys.
- [The body may name hosts] → the feed lives in central's state directory,
  never in Git, and only cluster users read it.

## Migration Plan

Additive. The store file is created on first use. Rollback means redeploying
the previous release, which ignores the file.
