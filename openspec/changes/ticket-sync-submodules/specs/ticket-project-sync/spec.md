## MODIFIED Requirements

### Requirement: Projects declare the clusters they may use
A central `config.yml` Project entry MAY declare `gpu_clusters`, a map from a cluster name (as used by the node registry's `cluster`) to `{root, sync_submodules?}`, where `root` is the absolute path of that Project's Git checkout on the cluster and `sync_submodules` (boolean, default `true`) selects whether ticket sync also updates that checkout's Git submodules. Config loading SHALL reject a relative `root`, an empty map, a cluster name with characters outside `[A-Za-z0-9._-]`, or a non-boolean `sync_submodules`. The declaration is a deployment fact and SHALL NOT be read from the Project's own repository.

#### Scenario: Invalid checkout path
- **WHEN** `config.yml` declares `gpu_clusters: {cluster-a: {root: work/project-a}}`
- **THEN** central refuses the configuration with an error naming the entry

#### Scenario: Submodule sync defaults on
- **WHEN** `config.yml` declares `gpu_clusters: {cluster-a: {root: /work/project-a}}`
- **THEN** the `cluster-a` checkout is synced with its submodules

### Requirement: Grant pulls the checkout before anything runs
When a ticket is granted, central SHALL bring the Project's checkout on the granted node's cluster up to date with `git pull --no-rebase` (or the clone above) before starting the ticket's start command. When that succeeds, the checkout has a `.gitmodules` file and its declaration does not set `sync_submodules: false`, central SHALL then bring every submodule, recursively, to the commit the checkout records, initializing missing submodules and applying `.gitmodules` URL changes. It SHALL NOT force: if Git refuses to overwrite a local submodule change, or cannot fetch a submodule, the sync fails. It SHALL record a sync state on the ticket: `PULLING`, `READY` (with the resulting commit of the outer checkout) or `PULL_FAILED` (with Git's output, truncated to 4 KiB). Execution requests SHALL be accepted in every sync state, so the holder can inspect and repair the checkout. `memon ticket sync <id>` SHALL repeat the same steps.

#### Scenario: Pull succeeds
- **WHEN** a ticket with start command `bash train.sh` is granted and the pull succeeds
- **THEN** its sync state is `READY` with the new commit, and `bash train.sh` runs as task `main`

#### Scenario: Submodule follows the recorded commit
- **GIVEN** `project-a`'s checkout on `cluster-a` has submodule `src/model` at commit `A`, and `origin` now records `B` for it
- **WHEN** a ticket for `project-a` is granted on a `cluster-a` node
- **THEN** after the pull `src/model` is at `B` before the start command runs

#### Scenario: First clone initializes submodules
- **WHEN** the first ticket on a cluster clones a repository that declares submodules
- **THEN** every submodule is initialized at its recorded commit before the start command runs

#### Scenario: Local submodule edit blocks the update
- **GIVEN** a submodule with an uncommitted edit to a file the new recorded commit also changes
- **WHEN** a ticket is granted
- **THEN** the sync state is `PULL_FAILED` with Git's output, the edit is kept, and the start command is held

#### Scenario: Submodule sync turned off
- **GIVEN** `gpu_clusters: {cluster-a: {root: /work/project-a, sync_submodules: false}}`
- **WHEN** a ticket is granted on a `cluster-a` node
- **THEN** only the outer checkout is pulled and its submodules are left as they were
