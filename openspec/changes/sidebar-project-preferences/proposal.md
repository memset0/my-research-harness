# Proposal

## Why

Every signed-in account sees its own list of Projects in the sidebar, but only the owner can store preferences on the server, and nobody can hide a Project they never use. Reordering is possible only by dragging rows in the sidebar itself. Each account wants one place to arrange its sidebar, kept on the server and shown instantly from the browser cache.

## What Changes

- **Per-account server preferences.** `/api/ui-preferences` serves every signed-in account, not only the owner. Rows are keyed by account, so one account never reads another's values. The super admin keeps its existing rows. Anonymous and share-link sessions stay browser-only.
- **Per-account browser cache.** Browser-stored preferences of other accounts are namespaced by account id, so two accounts in one browser never see each other's cached values. The super admin keeps today's keys. As today, a page first renders the cached value and then reconciles it with the server response.
- **Settings area for every account.** The admin area becomes **Settings**. It is still entered from the bottom-left account menu, which now shows it to every signed-in account. A new **Preferences** section, open to all accounts, joins the existing admin sections, which keep their capability gates.
- **Sidebar Projects preference.** The Preferences section lists every Project the account can see, in sidebar order.
  - Rows can be dragged into a new order. Each row also has move up and move down buttons for keyboard and touch.
  - A switch per row controls whether the Project shows in the sidebar.
  - Changes apply to the sidebar immediately and sync to the server.
- **Hidden Projects.** The sidebar leaves out hidden Projects (preference `memon:sidebar:hidden-projects`), except the Project of the current page. Projects new to the account stay visible and follow the saved order in API order.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `web-layout`: the settings preferences page, hidden Projects, and sidebar order edited from settings.
- `auth-system`: the UI-preference route serves every signed-in account, scoped to that account. The settings area opens to every signed-in account.

## Impact

- **Web routes and middleware**: `apps/web/app/api/ui-preferences/route.ts`, capability rules in `lib/server/auth/capabilities.ts`, and the session account DTO (adds the account id).
- **Hooks**: `lib/use-user-preference-state.ts` gains account-namespaced local keys.
- **Components and pages**: `components/app-sidebar.tsx`, `components/sidebar-account.tsx`, the `/manage` layout, and a new `/manage/preferences` page.
- **SQLite**: the existing `memon-ui-preferences.sqlite3` table is unchanged; only the row owner key changes for non-owner accounts.
- **Release**: central Web only, so this is a PATCH release. There is no CLI, skills or filesystem change.
- **Dependency**: builds on the sidebar ordering added by the active `sidebar-navigation` change.
