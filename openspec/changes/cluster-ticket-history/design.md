# Design

## Endpoint

`GET /api/clusters/ticket-history` sits under the existing `/api/clusters` path rule, so it requires `access_clusters` like the overview. It returns `{ items }`, where `items` are `ClusterTaskDto` rows in state `ENDED`, sorted by `ended_at` descending. Ticket visibility reuses `visibilityFor`: tickets the viewer may not see in full are left out entirely, as the overview already does for ended tickets.

The per-ticket mapping in `mapTasks` is factored into one `taskDto` helper so the overview and the history cannot drift apart.

The ticket store is a local SQLite file whose rows are small; the whole ended list is returned and paged in the browser. If the store grows large, server-side paging can be added behind the same response shape.

## UI

The previous "Ended in the last 24 h" collapsible becomes "Ended · N in the last 24 h", still collapsed by default. Opening it enables a TanStack query (`queryKeys.clusterTicketHistory()`) that fetches the history once and refreshes with the default stale time. Inside it, two shadcn `Select`s filter by Project and node (options come from the loaded rows), followed by the stock ticket table and a "Show more" button that adds 50 rows.
