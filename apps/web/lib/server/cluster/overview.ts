import 'server-only'
import { loadNodes, nodesConfigPath } from '@memon/core'
import type { ClusterOverviewDto } from '@/lib/dto/clusters'
import type { RequestIdentity } from '@/lib/server/auth/request-context'
import { getRuntime } from '@/lib/server/runtime'
import { clusterFileAgents } from './file-agents'
import { buildOverview, createProbeCache } from './probe'
import { listTasks } from './tasks'

// One cache per server process so concurrent page polls share probes.
const probe = createProbeCache()

export async function getClusterOverview(
  refresh: boolean,
  identity: RequestIdentity,
): Promise<ClusterOverviewDto> {
  const nodes = await loadNodes(nodesConfigPath())
  const [overview, runtime] = await Promise.all([
    buildOverview(nodes, probe, {
      refresh,
      nowMs: Date.now(),
      tasks: await listTasks(identity),
    }),
    getRuntime(),
  ])
  const clusters = await Promise.all(
    overview.clusters.map(async (group) => {
      const fileAgents = await clusterFileAgents(group.cluster, runtime.config.projects, refresh)
      return fileAgents.length ? { ...group, file_agents: fileAgents } : group
    }),
  )
  return { ...overview, clusters }
}
