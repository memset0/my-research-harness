# Proposal

## Why

GPU tickets run a Project on its declared clusters. Untracked Run content (logs, checkpoints, raw outputs) then stays only on the cluster where the Run executed. Reports, Wikis, Run pages and log views on central look in central's checkout, so they show that content as missing even though it exists on the cluster. Reads should reach it where it lives, through the File Agent that central already uses for remote sources, without copying it.

## What Changes

- **A Run executes on one cluster.** Every `resources` entry of a Run names the same cluster. `memon run create`/`update` inside a ticket refuse to record a ticket from a different cluster on an existing Run. A Run that needs another cluster is a new Run.
- **Cluster File Agents.** A `gpu_clusters` entry may name a File Agent connection that serves that Project's checkout on the cluster: `{root, file_agent: {connection, project, source_identity}}`. The connection is an existing central `file_agents` entry. The grant is read-only and covers only the checkout. The configuration stays central-only, like other `file_agents` settings.
- **Run files resolve where the Run ran.** When central reads a file inside a Run directory and the file is missing from the Project's own checkout, it reads the same Project-relative path from the File Agent of the Run's cluster. The Run's cluster is the one recorded in its tracked `run.json` `resources`. Tracked files are still read locally.
- This fallback applies to:
  - the Run file tree;
  - Run log listing, reading and following;
  - document resources (`/api/doc-assets/...`), which Report/Wiki Markdown links, figures and components already use.
- **Any Run file has a stable URL.** Document resources inside a Run directory may be any file type, not only images, videos and JSON. Text formats are served as `text/plain` and other types as `application/octet-stream`, never as executable HTML or script. HTML Reports and other dynamic documents can fetch Run outputs from a stable central URL with byte ranges.
- **Unreachable is not missing.** A Run file on an unreachable or failing cluster File Agent returns `503 SOURCE_UNAVAILABLE` naming the cluster. A Run with no File Agent on its cluster still returns `404`, with a message naming the cluster.
- **File Agent status per cluster.** The Clusters page shows, for each cluster, whether a File Agent is configured and reachable for each Project that declares it.

## Capabilities

### New Capabilities
- `cluster-run-files`: the one-cluster rule for Runs, cluster File Agent declarations, cluster fallback for Run file reads, the Run-file resource URL and its content types, and cluster File Agent status.

### Modified Capabilities
None. The `gpu_clusters` and `resources` behavior this builds on is still defined by the unarchived `remote-gpu-tickets` change. This change only adds requirements on top of it.

## Impact

- Core: `gpu_clusters.<cluster>.file_agent` in the config schema and loader, validated against `file_agents`. Registration of cluster checkout roots with the File Agent adapters. A shared resolver from a Project-relative Run path to its cluster location.
- Backend: `FilesystemStreamService` log resolution and `getRunFiles` gain the cluster fallback.
- Web:
  - the `doc-assets` route gains the fallback and the Run-directory content types;
  - the clusters API and Clusters page show File Agent status.
- CLI (MINOR): `run create`/`update` enforce the one-cluster rule.
- Skills: the ticket section states the one-cluster rule and how documents reference Run outputs.
- Ops (machine-local, outside Git):
  - a File Agent on each GPU cluster's login node, kept alive by an `ensure.sh` supervisor;
  - a central-originated SSH local forward to it, with no tunnel from the cluster to any other host;
  - a dedicated read-only client certificate for central.

  The File Agent stays independently installed and upgraded.
