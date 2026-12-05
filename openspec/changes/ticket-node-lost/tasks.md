## 1. Broker and store

- [x] 1.1 Add `LOST` to the ticket status types (server and DTO) and let the store finish a ticket as `LOST`
- [x] 1.2 End granted tickets on unregistered or expired-hold nodes as `LOST` on each tick, before the expiry pass, without contacting the node; record `PUSH_FAILED` with an explanation when the ticket had a checkout
- [x] 1.3 End a release of such a ticket as `LOST` instead of "release pending"

## 2. Surfaces

- [x] 2.1 Show `LOST` as a failure badge on the cluster dashboard
- [x] 2.2 Document `LOST` in `packages/skills/memon-research/gpu-tickets.md`

## 3. Verification

- [x] 3.1 Broker tests: node removed, hold ended early (node returns and is granted again), release of a lost ticket
- [x] 3.2 Typecheck the web app and validate the change
