# GPU tickets

GPU work on the clusters memon manages runs through tickets from memon central.
Every `memon ticket` command talks to central only, so it works from any machine
with the memon CLI.

## Log in once

Ask the user for an API token (created in central's admin area: Access control →
API tokens), then run `memon login <central-url>` and paste it. On central itself
the stored owner credentials also work. A token acts as its account: a ticket
belongs to the account that requested it, and only that account can use it.

## Check announcements first

```bash
memon news            # what is new since this credential last looked; marks it seen
memon news --peek     # the same, without marking it seen
memon news --all --limit 10
```

The super admin announces cluster maintenance, incidents and releases there,
such as a restarted node core or a changed sync behavior. Run `memon news` before
ticket work and at the start of a session. If an announcement explains a failure
you hit (a dropped line, a held sync), act on it before retrying. Each token keeps
its own place, and a new login starts at the present.

## Request and wait

```bash
memon ticket request --project <name> --whole-node --duration 6h --label "<what>" -- bash run.sh
memon ticket request --project <name> --gpus 2 --gpu-type H200 --duration 90m
memon ticket wait <id>
```

- Take the ticket id (`tk_…`) from the request's output. Never guess or reuse one.
- The command after `--` is optional. It starts as task `main` once the ticket is
  granted and the checkout is synced.
- `wait <id>` returns when the ticket is granted and synced. It exits 9 when the
  checkout pull failed (see below).
- Request only what you need, for as long as you need it. Release early.

## The cluster checkout

Each Project declares, in central's configuration, the clusters it may use and
its Git checkout on each. On grant, central pulls that checkout, or clones it
if it is missing. Treat the cluster checkout as code-read-only: change code
here, commit and push, and let the pull bring it over.

If the pull fails (for example, because of local edits on the cluster), the
start command is held. `memon ticket show <id>` prints Git's output under `sync`.
Fix the checkout with `memon ticket exec <id> -- …` (for example, inspect it with
`git status`, then stash or discard the edit), then run `memon ticket sync <id>`.
That pulls again and starts the held command once. Add `--no-start` to only pull.

### Submodules and pinned code

If the repository has a `.gitmodules` file, every pull also moves each submodule,
recursively, to the commit the repository records, and initializes missing ones.
Commit and push the new submodule pointer in the outer repository. Do not update
the submodule on the cluster. A local submodule edit that the update would
overwrite, or a submodule the cluster cannot fetch, fails the sync like a failed
pull. A first submodule clone that runs out of time also fails; run
`memon ticket sync <id>` again to continue it. The operator can turn submodule
sync off for one checkout in central's configuration.

Every grant moves the shared checkout and its submodules to the latest pushed
commit, including grants of other tickets for the same Project. If a long Run
must not see those updates, run its code from a detached worktree:

```bash
memon ticket exec <id> -- git -C <checkout> worktree add --detach <path> <commit>
memon ticket exec <id> -- git -C <path> submodule update --init --recursive
```

Keep the Run itself in the checkout. Run `memon run create` and `memon run update`
from the checkout, and write the Run's outputs into its directory there. Only that
directory is pushed when the ticket ends and shown on the website. When the Run
is done, remove the worktree with `git -C <checkout> worktree remove <path>`.

## Use the GPUs

```bash
memon ticket exec <id> -- nvidia-smi -L        # short command (≤ 600 s); piped stdin is sent
memon ticket run <id> --name train -- bash train.sh
memon ticket ps <id>
memon ticket logs <id> train [--follow]
memon ticket wait <id> train                    # until it stops; prints its exit code
memon ticket kill <id> train
memon ticket attach <id> [train]                 # interactive; ctrl+\ detaches
memon ticket release <id>
```

Every command runs with `CUDA_VISIBLE_DEVICES` set to the granted GPUs. When the
ticket ends, its tasks and every process they started are stopped.

A ticket ends as `LOST` when its node stops being available while it is granted
(for example, the cluster took the node back). Its tasks died with the node and
its Run directories were not pushed (`push` shows `PUSH_FAILED`). Check
`memon news`, push any recorded Run directories from the shared checkout by hand
if needed, then request a new ticket to resume.

## Record each Run's resources

A ticket may serve zero, one or several Runs, and a Run may span several tickets
(for example, when it is resumed). You must record, on every Run that uses a
ticket, which cluster, node, GPUs and ticket it used. `memon run create` and
`memon run update` inside a ticket task (or `ticket exec`) append that entry to
`run.json` automatically:

```json
"resources": [{"ticket": "tk_…", "cluster": "…", "node": "…", "gpus": [0, 1]}]
```

`gpus` is omitted for a whole-node ticket, meaning every GPU of the node. If you
create or update a Run outside the ticket, add the entry yourself.

A Run executes on one cluster: every `resources` entry names the same cluster.
Resuming on another cluster is refused (`BAD_REQUEST`, nothing written); create
a new Run there instead.

## What is pushed when the ticket ends

On release or expiry, central commits and pushes, in the cluster checkout, only
the Run directories whose `run.json` lists this ticket, honoring `.gitignore`.
Nothing else is committed: code edits on the cluster stay local, and so do Runs
of other tickets. Changed Run directories with no `resources` are reported as
unrecorded and are not pushed, so record them. `memon ticket show <id>` shows
the push result under `push`.

## Untracked Run outputs and documents

Untracked Run content (logs, checkpoints, raw outputs) stays on the cluster
where the Run executed and is never copied. Once the Run's `run.json` is pushed,
central reads such files from that cluster's File Agent when they are missing
from its own checkout: the Run page's file tree and logs show them, and Reports
and Wikis can reference them like any Project file:

- In Markdown, link or embed them with a relative path from the document, e.g.
  from a Report README
  `[train log](../../../logs/E0001/V0001/<run>/train.log)`.
- From HTML Reports or other dynamic documents, fetch
  `/api/doc-assets/<project>/<project-relative path>` (add `?host=<host>` on a
  host-qualified site). Byte ranges work; text is served as `text/plain`,
  other files as bytes, never as executable HTML.

A cluster that is offline answers `503 SOURCE_UNAVAILABLE` naming it; a cluster
without a File Agent answers `404` naming it. Do not copy raw outputs into the
repository to work around either; tell the owner instead.
