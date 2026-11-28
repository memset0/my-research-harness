# cluster-run-files Specification

## Purpose
Raw Run outputs live only on the GPU cluster where the Run executed. Central reads them there through that cluster's File Agent. This lets Run pages, log views, Reports and Wikis show and link them without copying them.

## Requirements

### Requirement: A Run executes on one cluster
Every entry of a Run's `resources` SHALL name the same `cluster`. `memon run create` and `memon run update` inside a ticket environment SHALL refuse with `BAD_REQUEST`, and leave `run.json` unchanged, when the Run already records a different cluster. Work on another cluster SHALL use a new Run.

#### Scenario: Resume on another cluster is refused
- **GIVEN** Run `R1` records `resources: [{ticket: tk_aaaaaaaaaaaa, cluster: cluster-a, node: node-01}]`
- **WHEN** `memon run update R1` runs inside a ticket task on `cluster-b`
- **THEN** it exits with a `BAD_REQUEST` error naming both clusters, and `run.json` is unchanged

#### Scenario: Resume on the same cluster
- **WHEN** `R1` is updated inside a later ticket task on `cluster-a`
- **THEN** the new entry is appended as before

### Requirement: Clusters declare a File Agent for a Project checkout
A `gpu_clusters` entry MAY declare `file_agent: {connection, project, source_identity}`. `connection` SHALL name a configured `file_agents` entry and `project` SHALL be the agent's project ID serving that cluster checkout. Config loading SHALL reject an unknown connection or a missing field. The declaration SHALL stay central-only and SHALL NOT appear in Project DTOs.

#### Scenario: Unknown connection
- **WHEN** `gpu_clusters.cluster-a.file_agent.connection` names no `file_agents` entry
- **THEN** central refuses the configuration with an error naming the entry

### Requirement: Run files resolve on the Run's cluster
A read of a file inside a Run directory SHALL first use the Project's own checkout. This covers the file tree, logs and document resources. If the file is absent there, central SHALL read the same Project-relative path through the File Agent of the cluster in the Run's tracked `run.json` `resources`. Tracked files SHALL never be read from a cluster. File Agent containment and pins apply.

#### Scenario: Log present only on the cluster
- **GIVEN** Run `R1` in `logs/E0001/V0001/` records cluster `cluster-a` with a File Agent, and `train.log` exists only in `cluster-a`'s checkout
- **WHEN** the Run's log list is requested on central
- **THEN** it includes `train.log`, and reading and following it return the cluster's content

#### Scenario: File tree merges both locations
- **WHEN** the Run file tree of `R1` is requested
- **THEN** it lists the local tracked files and the cluster-only files once each, with the local copy winning on a name present in both

#### Scenario: Run without a cluster
- **GIVEN** a Run whose `run.json` has no `resources`
- **WHEN** a missing file in it is requested
- **THEN** the response is `404` as before, and no File Agent is contacted

### Requirement: Cluster unavailability is distinguishable from absence
A cluster read that cannot reach its File Agent, or fails its credentials or source pin, SHALL answer `503 SOURCE_UNAVAILABLE` with a message naming the cluster. A missing file in a Run whose cluster declares no File Agent SHALL answer `404` with a message naming the cluster. A file missing on both sides SHALL answer `404`.

#### Scenario: Cluster offline
- **WHEN** a cluster-only file of `R1` is requested while `cluster-a`'s File Agent is unreachable
- **THEN** the response is `503` with code `SOURCE_UNAVAILABLE` and a message naming `cluster-a`

### Requirement: Run files have stable document resource URLs
`GET|HEAD /api/doc-assets/<project>/<project-relative path>` SHALL serve any regular file inside a Run directory, with byte ranges and validators. A file without a document-asset type SHALL be `text/plain; charset=utf-8` for text formats (logs, CSV, Markdown, YAML, source) and `application/octet-stream` otherwise, with `nosniff`. HTML and script SHALL NOT be served executable from a Run directory. Share scope rules are unchanged.

#### Scenario: Report links a cluster-only CSV
- **WHEN** an HTML Report fetches `/api/doc-assets/project-a/logs/E0001/V0001/R1/metrics.csv` and the file exists only on `cluster-a`
- **THEN** it receives the cluster's bytes as `text/plain` with an `etag`, and a `Range` request returns `206`

#### Scenario: HTML in a Run directory
- **WHEN** a file `logs/E0001/V0001/R1/plot.html` is requested
- **THEN** it is served as `text/plain`, never as `text/html`

### Requirement: Clusters show File Agent status
The cluster dashboard SHALL show, per cluster and declaring Project, one of: no File Agent configured, reachable (protocol checked against the pinned source identity), or unreachable with the error code. The check SHALL be bounded in time, and the status SHALL NOT include endpoints or credentials.

#### Scenario: Agent down
- **WHEN** a cluster's File Agent stops
- **THEN** the Clusters page shows that cluster's File Agent as unreachable at the next refresh
