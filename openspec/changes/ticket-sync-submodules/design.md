# Design

## Context

Ticket sync is one shell script (`PULL_SCRIPT` in
`apps/web/lib/server/gpu-pool/sync.ts`) that central runs on the granted node
through its herdr machine, with `GIT_TERMINAL_PROMPT=0` and a 600 s limit. It
ends with a marker line `__MEMON_SYNC__ <rc> <HEAD>` that `parsePull` reads.
Grant and `memon ticket sync` both call it through `pullTicket`. The release
push (`PUSH_SCRIPT`) stages only Run directories that record the ticket.

## Goals / Non-Goals

**Goals:** make the checkout's submodules match the outer commit on every sync,
fail loudly on the same terms as the outer pull, and allow opting out per
checkout.

**Non-Goals:** pinning code per ticket or per Run, managing worktrees, syncing
submodules of the Project's own (central) checkout, and pushing submodule
commits on release.

## Decisions

1. **Commands.** After the outer pull or clone exits 0 and `.gitmodules` exists:
   `git -C "$root" submodule sync --recursive` and then
   `git -C "$root" submodule update --init --recursive`. `sync` applies URL
   changes in `.gitmodules` that `update` would otherwise ignore for already
   initialized submodules. Use no `--force`, `--remote` or `--checkout`
   overrides, so Git's own refusal to overwrite local changes becomes a
   failure. `rc` is the first non-zero exit of the three steps. `HEAD` stays the
   outer commit.
   *Alternative:* `git pull --recurse-submodules`. It doesn't initialize new
   submodules and its behavior depends on the node's `submodule.recurse`
   config, so it was rejected.
2. **Flag transport.** The pull script gains a third argv value (`1`/`0`),
   taken from the cluster declaration. Config loading keeps
   `syncSubmodules: false` only when it is turned off, and the broker treats an
   absent value as on, so the script never decides the default.
3. **Failure handling.** No new state. A submodule failure exits non-zero
   before the marker's `rc`, so `parsePull` reports `PULL_FAILED` with Git's
   output, and the held command, exit 9 from `ticket wait`, and the
   `ticket sync` retry all work unchanged.
4. **Push is unaffected.** A moved submodule shows in `git status` as the
   submodule path. It is never inside a Run directory, so the push script
   already ignores it. No change is needed and a test pins this.
5. **Docs.** `gpu-tickets.md` gets a short "Submodules and pinned code"
   subsection under "The cluster checkout":
   - every grant moves the shared checkout and its submodules to the latest
     pushed commit;
   - for a long Run that must not see later grants, use
     `git -C <root> worktree add --detach <path> <commit>` and then
     `git -C <path> submodule update --init --recursive`, both through
     `ticket exec`, and run the code from `<path>`;
   - create and update the Run with `memon` from the cluster checkout, and
     write the Run's outputs into its directory there. Only that directory is
     pushed on release and served by the File Agent;
   - remove the worktree with `git worktree remove` when done.
   `config.example.yml` gains a commented `gpu_clusters` example with
   `sync_submodules`.

## Risks / Trade-offs

- [A first submodule clone is large and exceeds 600 s] → the sync reports
  `PULL_FAILED` ("did not finish"). `memon ticket sync` resumes, because Git
  keeps the fetched objects. The guide says to retry.
- [A submodule remote the cluster can't authenticate to] → `PULL_FAILED` with
  Git's error. The holder fixes credentials, or the operator sets
  `sync_submodules: false`.
- [A Run started from the shared checkout under an earlier ticket sees its
  submodule move when a later ticket syncs] → this risk already exists for the
  outer pull. The worktree guidance is the mitigation.
- [Behavior changes for existing checkouts with `.gitmodules`] → called out in
  the release notes, and `sync_submodules: false` restores the old behavior.

## Migration Plan

Deploy central. No data migration is needed. Rollback means redeploying the
previous release, after which submodules are left as the last sync put them.
