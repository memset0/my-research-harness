# Tasks

## 1. Configuration

- [x] 1.1 Add optional boolean `sync_submodules` to the `gpu_clusters.<cluster>` schema in `packages/core/src/schemas.ts`; config loading exposes `syncSubmodules: false` only when turned off (absent means on), and the broker resolves the default
- [x] 1.2 Cover default, explicit `false` and a non-boolean value in `packages/core/src/config/load.test.ts`

## 2. Sync

- [x] 2.1 Extend `PULL_SCRIPT` with a third argv flag: after a successful clone/pull, when the flag is `1` and `.gitmodules` exists, run `git submodule sync --recursive` then `git submodule update --init --recursive` without force; report the first non-zero exit in the marker
- [x] 2.2 Pass the checkout's flag from `pullTicket` in `broker.ts`
- [x] 2.3 Tests against real temporary Git repositories: submodule moved to the recorded commit; first clone initializes submodules; conflicting local submodule edit yields `PULL_FAILED` with Git's output and keeps the edit; flag `0` leaves submodules untouched; a moved submodule is not staged by `PUSH_SCRIPT`
- [x] 2.4 Broker test: the declaration's flag reaches the pull command (`1` by default, `0` when off); a submodule failure is an ordinary `PULL_FAILED` marker, so the existing held-start test covers holding and the single start after `ticket sync`

## 3. Docs

- [x] 3.1 `packages/skills/memon-research/gpu-tickets.md`: submodule sync, the opt-out, and pinning code with a detached `git worktree` while the Run directory stays in the cluster checkout
- [x] 3.2 `config.example.yml`: commented `gpu_clusters` example with `root`, `file_agent` and `sync_submodules`

## 4. Verification

- [x] 4.1 `openspec validate ticket-sync-submodules --type change`
- [x] 4.2 Run the change-relevant tests (`sync`, `broker`, `config/load`) and `pnpm typecheck`; report the list and results
