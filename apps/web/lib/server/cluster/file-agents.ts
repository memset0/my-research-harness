import 'server-only'
import { type ProjectConfig, projectFs, withClusterCheckout } from '@memon/core'
import { fileProjectURI } from '@memon/file-protocol/paths'
import type { ClusterFileAgentDto } from '@/lib/dto/clusters'

const TIMEOUT_MS = 3000
const CACHE_MS = 30_000

type Probe = { at: number; result: Promise<Omit<ClusterFileAgentDto, 'project'>> }

/** One probe per checkout root, shared by every page poll for 30 s. */
const cache = new Map<string, Probe>()

async function probe(cluster: string, root: string): Promise<Omit<ClusterFileAgentDto, 'project'>> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(Object.assign(new Error('timeout'), { code: 'TIMEOUT' })),
      TIMEOUT_MS,
    )
  })
  try {
    // Negotiates protocol and checks the pinned source identity before the stat.
    await Promise.race([
      withClusterCheckout({ cluster, root }, () => projectFs.stat(root)),
      timeout,
    ])
    return { state: 'available' }
  } catch (error) {
    const cause = (error as { cause?: { code?: unknown } }).cause
    const code = typeof cause?.code === 'string' ? cause.code : (error as { code?: string }).code
    return { state: 'unavailable', ...(code ? { code } : {}) }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * File Agent state of each Project checkout on `cluster`: configured and
 * reachable, unreachable (with the error code), or not configured. Endpoints
 * and credentials never leave the server.
 */
export async function clusterFileAgents(
  cluster: string,
  projects: readonly ProjectConfig[],
  refresh: boolean,
  nowMs = Date.now(),
): Promise<ClusterFileAgentDto[]> {
  const declaring = projects.filter((project) => project.gpuClusters?.[cluster])
  return Promise.all(
    declaring.map(async (project) => {
      const agent = project.gpuClusters?.[cluster]?.fileAgent
      if (!agent) return { project: project.name, state: 'unconfigured' as const }
      const root = fileProjectURI(agent.connection, agent.project)
      let entry = cache.get(root)
      if (!entry || refresh || nowMs - entry.at >= CACHE_MS) {
        entry = { at: nowMs, result: probe(cluster, root) }
        cache.set(root, entry)
      }
      return { project: project.name, ...(await entry.result) }
    }),
  )
}
