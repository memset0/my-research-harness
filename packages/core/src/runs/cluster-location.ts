// runs/cluster-location — where a file inside a Run directory lives.
//
// Tracked Run content reaches every checkout through Git; untracked outputs
// (logs, checkpoints, raw files) stay on the one cluster the Run executed on.
// A read is answered from the Project's own checkout first and otherwise from
// the File Agent serving that cluster's checkout, at the same Project-relative
// path. Nothing is copied.

import { isFileAccessError } from '@memon/file-protocol'
import { fileProjectURI, join } from '@memon/file-protocol/paths'
import { projectFs } from '../project-file-store/fs-facade.js'
import { getProjectFileContext, withProjectFileContext } from '../project-file-store/runtime.js'
import type { ProjectConfig } from '../types.js'
import { RUN_METADATA_FILE } from './metadata.js'

/** Top-level directories that never hold Run directories. */
const NOT_RUN_ROOTS = new Set(['docs', '.memon', '.git'])
const MAX_RUN_DEPTH = 12

export class RunClusterError extends Error {
  constructor(
    public readonly code: 'RUN_CLUSTER_CONFLICT' | 'SOURCE_UNAVAILABLE' | 'RESOURCE_NOT_FOUND',
    public readonly cluster: string | undefined,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'RunClusterError'
  }
}

export interface RunCluster {
  /** Project-relative Run directory (`logs/E0001/V0001/<run>`). */
  runDirectory: string
  cluster: string
  /** Root of the cluster checkout's File Agent, or null when none is declared. */
  root: string | null
}

export interface RunClusterOptions {
  /** Test seam: the readable root of a cluster checkout. */
  clusterRoot?: (project: ProjectConfig, cluster: string) => string | undefined
}

function defaultClusterRoot(project: ProjectConfig, cluster: string): string | undefined {
  const agent = project.gpuClusters?.[cluster]?.fileAgent
  return agent ? fileProjectURI(agent.connection, agent.project) : undefined
}

function segmentsOf(resource: string): string[] {
  return resource.split('/').filter((part) => part !== '' && part !== '.')
}

async function exists(path: string): Promise<boolean> {
  try {
    await projectFs.lstat(path)
    return true
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'ENOENT' || code === 'ENOTDIR') return false
    throw error
  }
}

/**
 * The nearest Run directory holding `resource` (or `resource` itself), found
 * by its local tracked `run.json`. Runs are addressable only once their record
 * is in the Project's own checkout.
 */
export async function runDirectoryOf(
  project: ProjectConfig,
  resource: string,
): Promise<string | undefined> {
  const parts = segmentsOf(resource)
  if (parts.length === 0 || NOT_RUN_ROOTS.has(parts[0]!)) return undefined
  for (let length = Math.min(parts.length, MAX_RUN_DEPTH); length >= 1; length--) {
    const directory = parts.slice(0, length).join('/')
    try {
      const stat = await projectFs.stat(join(project.root, directory, RUN_METADATA_FILE))
      if (stat.isFile()) return directory
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code !== 'ENOENT' && code !== 'ENOTDIR') throw error
    }
  }
  return undefined
}

/** The one cluster a Run's `resources` record, or undefined when none. */
export async function runClusterName(
  project: ProjectConfig,
  runDirectory: string,
): Promise<string | undefined> {
  const content = await projectFs.readFile(
    join(project.root, runDirectory, RUN_METADATA_FILE),
    'utf8',
  )
  // Read leniently: a Run record with an unrelated schema issue still names
  // where its outputs are.
  let value: unknown
  try {
    value = JSON.parse(content)
  } catch {
    return undefined
  }
  const resources = (value as { resources?: unknown } | null)?.resources
  const clusters = [
    ...new Set(
      (Array.isArray(resources) ? resources : [])
        .map((entry) => (entry as { cluster?: unknown } | null)?.cluster)
        .filter((cluster): cluster is string => typeof cluster === 'string' && cluster !== ''),
    ),
  ]
  if (clusters.length > 1)
    throw new RunClusterError(
      'RUN_CLUSTER_CONFLICT',
      undefined,
      `Run ${runDirectory} records several clusters (${clusters.join(', ')}); a Run executes on one cluster`,
    )
  return clusters[0]
}

/** The cluster a Run executed on and the readable root of its checkout there. */
export async function runCluster(
  project: ProjectConfig,
  runDirectory: string,
  options: RunClusterOptions = {},
): Promise<RunCluster | undefined> {
  const cluster = await runClusterName(project, runDirectory)
  if (!cluster) return undefined
  const root = (options.clusterRoot ?? defaultClusterRoot)(project, cluster) ?? null
  return { runDirectory, cluster, root }
}

export type RunFileLocation =
  | { kind: 'local'; path: string }
  | { kind: 'cluster'; path: string; run: RunCluster & { root: string } }

/**
 * Where to read `resource` (Project-relative): the local checkout when the
 * path exists there or belongs to no Run with a cluster, else the cluster.
 * A Run whose cluster declares no File Agent answers RESOURCE_NOT_FOUND
 * naming the cluster.
 */
export async function locateRunFile(
  project: ProjectConfig,
  resource: string,
  options: RunClusterOptions = {},
): Promise<RunFileLocation> {
  const local = join(project.root, ...segmentsOf(resource))
  if (await exists(local)) return { kind: 'local', path: local }
  const runDirectory = await runDirectoryOf(project, resource)
  if (!runDirectory) return { kind: 'local', path: local }
  const run = await runCluster(project, runDirectory, options)
  if (!run) return { kind: 'local', path: local }
  if (!run.root)
    throw new RunClusterError(
      'RESOURCE_NOT_FOUND',
      run.cluster,
      `${resource} exists only on cluster ${run.cluster}, which has no File Agent`,
    )
  return {
    kind: 'cluster',
    path: join(run.root, ...segmentsOf(resource)),
    run: { ...run, root: run.root },
  }
}

/**
 * Run `work` against a cluster checkout: read-only, memory-cached, with
 * agent failures reported as the cluster being unavailable.
 */
export async function withClusterCheckout<T>(
  run: Pick<RunCluster, 'cluster'> & { root: string },
  work: () => Promise<T>,
): Promise<T> {
  const current = getProjectFileContext()
  try {
    return await withProjectFileContext(
      {
        root: run.root,
        readOnly: true,
        cachePolicy: 'memory',
        reason: current?.reason ?? 'open',
        ...(current?.attentionId ? { attentionId: current.attentionId } : {}),
      },
      work,
    )
  } catch (error) {
    throw clusterFailure(run.cluster, error)
  }
}

/** Agent failures become SOURCE_UNAVAILABLE naming the cluster; misses pass through. */
export function clusterFailure(cluster: string, error: unknown): unknown {
  if (error instanceof RunClusterError) return error
  const code = isFileAccessError(error) ? error.code : (error as { code?: string })?.code
  if (code === 'ENOENT' || code === 'ENOTDIR') return error
  if (
    isFileAccessError(error) ||
    code === 'SOURCE_UNAVAILABLE' ||
    code === 'UNAUTHORIZED' ||
    code === 'FORBIDDEN'
  )
    return new RunClusterError(
      'SOURCE_UNAVAILABLE',
      cluster,
      `Run files are on cluster ${cluster}, which is unreachable`,
      { cause: error },
    )
  return error
}
