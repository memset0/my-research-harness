# Design

## Context

- File Agent projects are addressed by logical roots `memon-file:/<connection>/<project>`.
- `configureFileAgentAdapters` registers one adapter per root, with its source-identity pin and budgets.
- The `projectFs` facade routes every path under such a root to its adapter, inside an active `withProjectFileContext` whose `root` must contain the path.
- Read handles (`read-handles-v1`) already back `open`/`createReadStream` and `LineIndex` for agent paths, so logs and byte ranges work over an agent today (as for agent-backed Projects).
- `gpu_clusters` (from `remote-gpu-tickets`) maps a cluster to the Project's checkout path there. Nothing reads files through it yet.
- A Run's tracked `run.json` reaches central through Git, and with it `resources` (see proposal).

## Goals / Non-Goals

- Goals:
  - read-through of untracked Run files on the Run's cluster, reusing the existing File Agent client, budgets, metrics and containment;
  - one resolver shared by every Run-file surface.
- Non-Goals:
  - writes to cluster checkouts;
  - listing or searching cluster-only Runs whose `run.json` has not been pushed (a Run must be in Git to be addressable);
  - copying or caching raw outputs on disk;
  - service forwarding from cluster checkouts (already covered by File Agent `servicePorts`).

## Decisions

### Cluster checkouts are ordinary agent roots
`configureFileAgentAdapters` also registers `memon-file:/<connection>/<project>` for every `gpu_clusters.<c>.file_agent`. The registration's source group is `cluster:<c>`, so the traffic page attributes it to the cluster. Several Projects on one cluster can share one connection, with one agent project ID each.

*Alternative considered:* a separate client stack for cluster reads. Rejected, because it would duplicate credentials refresh, budgets and metrics.

### One resolver: `locateRunFile(project, resource)`
It lives in `@memon/core` and works as follows:
1. Find the Run directory containing `resource`: the nearest ancestor under the Project's `run_dirs` that has a local `run.json`.
2. If there is none, or the local path exists, return the local location.
3. Otherwise read `resources`. If the entries name no cluster, the result is local, and the read ends in `404`. If they name several clusters, the result is a `RUN_CLUSTER_CONFLICT` error, answered as `409`. If they name one cluster, the result is `{cluster, root: <agent root>, path: <agent root>/<resource>}`, or `{cluster, root: null}` when the cluster declares no File Agent.

Callers run cluster operations inside `withProjectFileContext({root: <agent root>, readOnly: true, cachePolicy: 'memory'})`, through a small helper `withClusterCheckout`, which also maps agent failures to the cluster being unavailable. Local-first means a pushed `result.csv` or `run.json` is never read from the cluster.

*Alternative considered:* routing by `resources.at(-1)` without the one-cluster rule. This was replaced by the owner's rule that a Run runs on one cluster.

### Error mapping
The resolver and its callers map failures as follows:
- An agent `SOURCE_UNAVAILABLE`, `UNAUTHORIZED`, `FORBIDDEN` or pin mismatch becomes `503 SOURCE_UNAVAILABLE`, with `cluster` in the details and the message "Run files are on cluster <c>, which is unreachable".
- A cluster with no File Agent becomes `404 RESOURCE_NOT_FOUND`, with the message "… exists only on cluster <c>, which has no File Agent".

These are thrown as `BackendProjectServiceError` / `BackendStreamServiceError` codes the existing route mappers already translate. `SOURCE_UNAVAILABLE` is added to the stream error union.

### Surfaces
- `getRunFiles`:
  - walk the local tree;
  - when the Run has a cluster File Agent, also walk the agent root's same directory (depth-limited and with the same 200-entry cap), then merge by resource with local winning;
  - an unreachable cluster yields the local tree plus `cluster: {name, state: 'unavailable'}` in the response, not a failure, so the page still shows tracked files;
  - the response gains optional `cluster: {name, state: 'available'|'unavailable'|'unconfigured'}` (additive DTO field).
- `FilesystemStreamService.resolveContained` falls back through the resolver for `file` lookups.
- `scanLogDirectory` merges the cluster directory as above.
- `LineIndex` keys include the root, so local and cluster indexes never collide.
- `doc-assets`: after the local `realpath` fails with `ENOENT` and the path is inside a Run directory, the route resolves through the cluster and serves the agent handle with the same validators and range code. The etag hashes the logical agent path.
- The Run page's file tree shows the cluster state beside its heading.

### Run-directory content types in `doc-assets`
The route keeps its asset table. For paths inside a Run directory it adds a text extension set served as `text/plain; charset=utf-8`, and `application/octet-stream` for everything else. `.html`/`.js`/`.css` under a Run directory are text. Cache JSON keeps `no-store`, and other Run files use `private, no-cache`. Share checks are unchanged: `document-scope` already maps doc-assets paths and experiment shares cover `logs/<E>/`.

### One-cluster rule in the CLI
`withTicketResource(existing, env)` compares `env.MEMON_CLUSTER` with the clusters already in `resources`. On a mismatch it throws a `BAD_REQUEST` CLI error before any write. `run create` cannot conflict.

### Cluster File Agent status
`GET /api/clusters` (accounts with cluster access) adds per cluster `file_agents: [{project, state, code?}]`. It contains no endpoint or credential. It is computed by a stat of each registered cluster root, which negotiates the protocol and checks the pin, with a 3 s timeout and a 30 s in-memory cache. The Clusters page shows a compact badge per Project.

### Operations (machine-local)
- One agent per cluster on the login node, which sees the shared filesystem holding the checkouts:
  - listening on loopback;
  - a dedicated CA, a server certificate for `127.0.0.1`/`localhost`, and a read-only client certificate for central;
  - `mountType`/`mountSource` set so a missing network mount is an outage, not an empty tree.
- Kept alive by the same `ensure.sh` + `run.sh` supervisor as existing agents. Where the login node has no cron, central re-runs `ensure.sh` over SSH from a systemd timer.
- Central reaches it with a systemd `ssh -N -L 127.0.0.1:<local>:127.0.0.1:<agent>` unit originated on central. No tunnel goes from the cluster to any other host.

## Risks / Trade-offs

- [A Run directory renamed on the cluster but not in Git] → its files resolve by the Git path only, so they are not found. This is acceptable: pushed `run.json` defines the address.
- [Large cluster listings over a ~200 ms RTT link] → keep the depth limit and the 200-entry cap, and walk the cluster only when the Run records a cluster.
- [An agent grant broader than the checkout] → each agent project root is exactly the declared checkout, and the grant is `read`.
- [The cluster checkout is mid-pull while being read] → reads are per file with validators, so there is no snapshot guarantee (same as other agents).

## Migration Plan

Additive config and DTO fields need no data migration. Rollback means removing `file_agent` from `gpu_clusters`, which restores the local-only behavior. The File Agent install and tunnel are separate operator steps and can be stopped independently.
