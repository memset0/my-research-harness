# Tasks

## 1. Access and storage

- [x] 1.1 Add `edit_own_preferences` to every level and gate `/manage/preferences`, `/api/ui-preferences` and `/manage` with it in `capabilities.ts`; append the Preferences admin section; update capability tests.
- [x] 1.2 Key `/api/ui-preferences` rows by account (`auth.username` for the super admin, `account:<id>` otherwise), refuse requests without an account or owner role; extend route tests for user accounts, isolation and share viewers.
- [x] 1.3 Add the account `id` to the serialized session account.

## 2. Browser cache

- [x] 2.1 Namespace local preference keys by account in `use-user-preference-state.ts` (unprefixed for id 1 and no account) and notify other hook instances of the same key in this tab and across tabs; extend hook tests.

## 3. Sidebar and Preferences page

- [x] 3.1 Add `lib/sidebar-project-preferences.ts` (order, hidden, move, hide) and use it in the sidebar; omit hidden Projects except the current one; tests.
- [x] 3.2 Rename the admin area to Settings in the `/manage` layout and account menu, and show the entry to every account.
- [x] 3.3 Add `/manage/preferences` with draggable rows, up/down buttons and a visibility Switch; component tests.

## 4. Verification

- [x] 4.1 Run the change-relevant tests and `pnpm typecheck`.
- [x] 4.2 Build a preview and check `/manage/preferences` and the sidebar in headless Chrome (reorder, hide, reload from cache).
