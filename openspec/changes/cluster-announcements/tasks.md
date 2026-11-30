# Tasks

## 1. Store and identity

- [x] 1.1 `apps/web/lib/server/announcements-store.ts`: SQLite tables `announcements` (AUTOINCREMENT ids, tombstone delete) and `cursors`; post/edit/delete, list (after/since/limit), unread, unread count, seen (monotonic), lazy cursor start at the current max id
- [x] 1.2 Store tests: ids never reused, cursor starts at present, seen never lowers, edit keeps unread state, delete hides everywhere
- [x] 1.3 `byToken` reports a per-issue token key (`<id>.<created ms>`); middleware forwards it in the account header (forged header overwritten); tests
- [x] 1.4 `post_announcements` (super admin only) in `capabilities.ts`; `PATH_RULES` gate `/api/announcements` and `/manage/announcements` by `access_clusters`; admin navbar section; middleware tests
- [x] 1.5 List the new SQLite file in the AGENTS.md storage hard rule

## 2. HTTP API

- [x] 2.1 `GET /api/announcements`, `GET /api/announcements/unread`, `POST /api/announcements/seen`, `POST /api/announcements`, `PATCH|DELETE /api/announcements/<id>` with validation (`400` naming the field), `404` for a missing id, DTOs in `lib/dto/`
- [x] 2.2 Route tests: two tokens of one account keep separate cursors; admin write `403`; post/edit/delete round trip

## 3. Website

- [x] 3.1 `/manage/announcements` page: compact list with kind badge and Markdown body, marks the newest shown seen; post/edit/delete dialogs with `post_announcements`
- [x] 3.2 Sidebar footer entry under Clusters with unread `SidebarMenuBadge`; query keys from `lib/query-keys.ts`
- [x] 3.3 Rendered check (§4.3 incl. `scripts/verify-page.mjs`) as the super admin

## 4. CLI and skills

- [x] 4.1 `packages/cli/src/commands/news.ts`: `memon news [--peek|--all|--since <t>] [--limit n] [--json]`, `memon news post|edit|delete`, shared central credentials, `FORBIDDEN` on refusal
- [x] 4.2 CLI tests against a stubbed central: unread then seen, peek, nothing-new line, JSON, post reads stdin, refused post
- [x] 4.3 `memon-research/gpu-tickets.md`: run `memon news` before ticket work and heed maintenance notices

## 5. Verification

- [x] 5.1 `openspec validate cluster-announcements --type change`
- [x] 5.2 Change-relevant tests (store, routes, middleware, sidebar, CLI news, skills) and `pnpm typecheck`; report the list and results
