# Proposal

## Why

A Project whose code lives in a Git submodule gets only its outer repository
updated when a ticket is granted: ticket sync runs `git clone` / `git pull` and
never touches submodules. The first ticket on a fresh cluster checkout runs
with an empty submodule. Each later ticket runs whatever submodule commit was
checked out last, even after the outer repository moved the pointer. That runs
the wrong code without any signal, and holders must remember a manual
`git submodule update --init` through `memon ticket exec` every time.

## What Changes

- After a successful clone or pull of a cluster checkout that has a
  `.gitmodules` file, ticket sync also brings every submodule to the commit the
  outer repository records (recursively, initializing missing ones). It never
  forces: Git refusing to overwrite local submodule edits, or failing to fetch
  a submodule, is a sync failure with the existing `PULL_FAILED` behavior (held
  start command, Git's output under `sync`, `ticket wait` exits 9, `ticket sync`
  retries).
- A `gpu_clusters.<cluster>` entry in central `config.yml` gains an optional
  `sync_submodules` boolean (default `true`). `false` keeps today's
  outer-repository-only sync for that checkout.
- The `memon-research` GPU tickets guide documents submodule sync and how to pin
  code for a long or concurrent Run with a detached `git worktree`, while the
  Run directory stays in the cluster checkout so the release push and the File
  Agent still find it. `config.example.yml` shows a `gpu_clusters` entry with
  the new key.
- Behavior change for existing deployments: checkouts with `.gitmodules` start
  updating submodules on the next grant unless `sync_submodules: false` is set.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `ticket-project-sync`: cluster declarations gain `sync_submodules`. Grant
  pull (and `ticket sync`) also updates submodules, with the same
  failure semantics.

## Impact

- `apps/web/lib/server/gpu-pool/sync.ts` (pull script takes the submodule
  flag), `broker.ts` (passes it), with tests in `sync.test.ts` / `broker.test.ts`.
- `packages/core/src/schemas.ts` and config loading (new optional key) plus
  `load.test.ts`.
- `packages/skills/memon-research/gpu-tickets.md`, `config.example.yml`.
- Release: a bundled skill changes, so this is a MINOR release; central needs
  redeploying for the sync change. The CLI is unchanged.
