import type { RunClusterState } from './logs'
// Response DTOs: Run listings, Run detail, Run file trees and Run status/archive patches
// (`/api/runs/**`).
// Shared by the route handlers that build these bodies and the client
// fetchers in `lib/api.ts`. Types and pure helpers only — no server imports.

import type { Run, WarningRecord } from '@memon/core'
import type { RunResultPayload } from './experiments'

export interface IndexedRun
  extends Pick<
    Run,
    | 'id'
    | 'project'
    | 'mtime'
    | 'readmeMtime'
    | 'hasReadme'
    | 'metadata'
    | 'recordFormat'
    | 'recordMtime'
    | 'frontMatter'
    | 'parseErrors'
    | 'parseWarnings'
  > {
  /** Standalone-only absolute directory; central uses portable resource. */
  path?: string
  resource?: string
  stale: boolean
}

export interface FullExperiment
  extends Pick<
    Run,
    | 'id'
    | 'project'
    | 'mtime'
    | 'readmeMtime'
    | 'hasReadme'
    | 'metadata'
    | 'recordFormat'
    | 'recordMtime'
    | 'frontMatter'
    | 'sections'
    | 'body'
    | 'parseErrors'
    | 'parseWarnings'
  > {
  /** Standalone-only absolute directory; central uses portable resource. */
  path?: string
  resource?: string
  stale: boolean
  resources: null
  warnings: WarningRecord[]
  warningsRaw: string | null
  /** FS v9: the Run's `result.csv` as parsed rows (null without one; absent from pre-v9 hosts). */
  result?: RunResultPayload | null
}

export interface RunFileTreeNode {
  type: 'file' | 'dir'
  resource: string
  size?: number
  mtime?: number
  children?: RunFileTreeNode[]
}

export interface PatchStatusResponse {
  mtime: number
  prevStatus?: string
  nextStatus?: string
  unchanged?: boolean
  /** v4: present when the on-disk pre-write archived was true. */
  warning?: 'archived'
}

export interface PatchStatusForbidden {
  error: { code: 'ARCHIVE_RUNNING_FORBIDDEN'; message: string; id?: string }
}

export interface PatchArchiveResponse {
  ok: true
  archived?: boolean
  mtime: number
  noop?: boolean
}

export interface PatchArchiveForbidden {
  error: { code: 'ARCHIVE_RUNNING_FORBIDDEN'; message: string; id?: string }
}

export interface RunsResponse {
  /** Wire name kept from the pre-v3 API, where Runs were called experiments. */
  experiments: IndexedRun[]
  /** Cursor of the next page (`?cursor=`) when one Project was selected; else null. */
  nextCursor?: string | null
}

export interface RunFilesResponse {
  project: string
  runId: string
  resource: string
  depth: number
  truncated: boolean
  entries: number
  tree: RunFileTreeNode
  /** Present for a Run that executed on a GPU cluster; cluster-only files are merged in. */
  cluster?: RunClusterState
  /** Standalone only: the Run directory's absolute path. */
  runPath?: string
}
