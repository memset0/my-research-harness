# Design

## Context

- `useUserPreferenceState` already does browser-first state with SQLite reconciliation. It renders the localStorage value, fetches `/api/ui-preferences`, and keeps a dirty marker so an unsaved local change wins and is retried.
- The route is owner-only and keys rows by `config.yml` `auth.username`.
- The sidebar already orders Projects by `memon:sidebar:project-order` and supports drag in the sidebar itself (`moveProject`, `orderProjects`).
- Accounts (`super_admin`, `admin`, `user`, `guest`) arrive in middleware as `identity.account`. Capability-gated paths (`PATH_RULES`) pass the middleware for any account that holds the capability, and the handlers scope further.
- `/manage` is the capability-gated admin area with a top navbar (`ADMIN_SECTIONS`).

## Goals / Non-Goals

**Goals:**
- One preference mechanism for every account, server-backed and browser-cached.
- A Preferences page that edits the sidebar order and visibility.

**Non-Goals:**
- Changing which Projects an account may see. Hiding is only a navigation preference.
- Caching the Project list itself. It keeps the TanStack Query `staleTime`.
- A separate SQLite table, or migrating existing rows.

## Decisions

### A capability every level holds

Add the capability `edit_own_preferences` to every level, including guest. `PATH_RULES` gains:
- `/manage/preferences` and `/api/ui-preferences`, requiring `edit_own_preferences`.
- `edit_own_preferences` added to the `/manage` rule's `any`.

The existing middleware branch "gated and capable → pass" therefore admits every signed-in account. A request without an account fails the gate and gets 401, which the hook already treats as browser-only. This reuses the established gate instead of adding another bespoke middleware exception like `isOwnTokens`.

`hasAdminArea` becomes true for every account. `ADMIN_SECTIONS` appends Preferences last, so admins still land on Clusters and users land on Preferences.

### Row owner key

The handler takes the account from the request:
- account id 1 (the super admin), or an owner request without an account: `runtime.auth.username`, so existing rows stay in use;
- any other account: `account:<id>`.

`:` is outside `USERNAME_PATTERN`, so these keys can never collide with a username. The table and its limits are unchanged.

### Namespaced browser keys

`SessionAccount` gains `id`.
- The hook prefixes localStorage keys, and their sync metadata, with `memon:account:<id>:` for any account other than id 1.
- Id 1 and sessions without an account keep today's unprefixed keys, so the owner's cache survives the upgrade.
- Server keys are not prefixed, since rows are already per account.
- The module-level write chains are keyed by the prefixed key.

### One sidebar-preferences hook

`lib/sidebar-project-preferences.ts` exports a hook. It:
- reads `{order, hidden}` through two `useUserPreferenceState` calls;
- exposes `orderProjects`, `moveProject`, `moveBy(identity, delta)` and `setHidden(identity, hidden)`.

The sidebar and the Preferences page both use it. Each hook instance reads localStorage independently, so the sidebar mounted beside the Preferences page must update when the page writes. The hook will broadcast changes within the tab with a `memon:preference` window event, and across tabs through the `storage` event, so the other instance re-reads the local value.

### Page composition

`/manage/preferences` shows one compact list of stock shadcn primitives. Each row holds:
- a grip handle using native HTML5 drag, with the same drop logic as the sidebar;
- the Project name and its Host;
- ghost icon Buttons for up and down;
- a `Switch` labelled "Show in sidebar".

A hidden count sits in the header. The sidebar keeps its own row drag.

## Risks / Trade-offs

- [Guest accounts gain a writable route] → Each account writes only its own rows, within the existing 512-character key and 256 KiB value limits.
- [Existing non-owner accounts lose nothing] → They had no server rows; their browser values stay under the old unprefixed keys and are not migrated. Those values were shared with the owner's keys in any case.
- [Native HTML5 drag does not work on touch screens] → The up and down buttons cover touch and keyboard.
