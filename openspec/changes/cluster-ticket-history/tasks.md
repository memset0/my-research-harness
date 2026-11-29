# Tasks

## 1. Server

- [x] 1.1 Factor the per-ticket mapping in `task-view.ts` into `taskDto` and add `mapTicketHistory` (ended, fully visible, newest first) with unit tests
- [x] 1.2 Add `listTicketHistory` in `lib/server/cluster/tasks.ts` and `GET /api/clusters/ticket-history` with a route test (403 without `access_clusters`)

## 2. Web

- [x] 2.1 Add `fetchTicketHistory` and `queryKeys.clusterTicketHistory()` (snapshot test)
- [x] 2.2 Replace the 24 h ended collapsible with the lazily loaded history: Project and node filters, 50-row paging, and a component test
- [x] 2.3 Verify the rendered Tasks tab in headless Chrome against a build with old ended tickets
