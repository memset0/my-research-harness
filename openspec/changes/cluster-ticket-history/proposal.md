# Proposal

## Why

The cluster overview's Tasks tab lists only tickets that ended within the last 24 hours. An older ticket vanishes from the dashboard although the ticket store still holds it, so an admin looking at a node a few days later sees "No tickets" and assumes the tickets were lost. The only way to see them is `memon ticket list` or the raw ticket API.

## What Changes

- **Ended ticket history.** The Tasks tab gains an "Ended" section that, when expanded, loads every ended ticket the viewer may see from a new read-only endpoint `GET /api/clusters/ticket-history`, newest first.
- **Filters and paging.** The history can be narrowed to one Project and one node, and shows 50 rows at a time with a "Show more" control.
- **Unchanged overview.** The overview response keeps its 24-hour window for ended tickets (it drives the tab badge and the lanes). The history is fetched only when the section is opened.
- The Tasks tab no longer shows the "No tickets" empty state while history exists; it shows "Nothing running or queued" above the history.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `gpu-tickets`: ended tickets beyond 24 hours are browsable on the cluster dashboard.

## Impact

- `apps/web/lib/server/cluster/task-view.ts`, `tasks.ts`, new route `apps/web/app/api/clusters/ticket-history/route.ts`, `apps/web/lib/clusters-api.ts`, `apps/web/lib/query-keys.ts`, `apps/web/components/cluster-dashboard.tsx`.
- Central Web only: PATCH release. No CLI, skills or file convention change.
