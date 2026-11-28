# Tasks

## 1. Config and resolver (core)
- [x] 1.1 Add `gpu_clusters.<c>.file_agent {connection, project, source_identity}` to the schema, types and loader. Reject unknown connections and missing fields, and add loader tests.
- [x] 1.2 Register cluster checkout roots in `configureFileAgentAdapters` with source group `cluster:<c>`.
- [x] 1.3 Add `locateRunFile` / `withClusterCheckout` (local first; Run directory from local `run.json`; one-cluster check; agent root or unconfigured), with unit tests for local, cluster, no-resources, unconfigured and conflicting clusters.

## 2. Backend surfaces
- [x] 2.1 Make `FilesystemStreamService` resolve log files and scan log directories through the resolver. Map cluster errors to `SOURCE_UNAVAILABLE`/`RESOURCE_NOT_FOUND` with the cluster named, and test this against a fake agent root.
- [x] 2.2 Make `getRunFiles` merge the cluster tree (local wins, shared cap) and report `cluster` state, and test it.

## 3. Web
- [x] 3.1 In `doc-assets`, add the cluster fallback for Run-directory paths, the Run-directory content types (text as `text/plain`, others octet-stream, never executable), and 503/404 messages. Add route tests.
- [x] 3.2 Add per-cluster File Agent status to the clusters API (accounts with cluster access; no endpoints or credentials; bounded and cached) and a compact badge on the Clusters page. Verify the rendered page.
- [x] 3.3 Map `SOURCE_UNAVAILABLE` from the stream and run-files routes to 503 with the cluster message.

## 4. CLI and skills
- [x] 4.1 Make `withTicketResource` refuse a second cluster with `BAD_REQUEST` before writing, and add tests.
- [x] 4.2 Update `memon-research/gpu-tickets.md` with the one-cluster rule and with referencing Run outputs from Reports/Wikis (relative links and `/api/doc-assets/...`).

## 5. Verification
- [x] 5.1 Run the change-relevant tests and `openspec validate cluster-run-files --type change`.
- [x] 5.2 Live check on the deployed central with the cluster File Agent configured:
  - a cluster-only log of a real Run lists, reads and follows on the Run page;
  - a Report link to a cluster-only file opens;
  - stopping the agent gives 503 naming the cluster, and the Clusters page shows it as unreachable.
