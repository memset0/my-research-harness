import 'server-only'
import type { ClusterTaskDto } from '@/lib/dto/clusters'
import type { RequestIdentity } from '@/lib/server/auth/request-context'
import { getTicketBroker } from '@/lib/server/gpu-pool/broker'
import type { HerdrTerminal } from '@/lib/server/gpu-pool/herdr'
import { getRuntime } from '@/lib/server/runtime'
import { mapTasks, mapTicketHistory, visibilityFor } from './task-view'

const TERMINALS_TTL_MS = 15_000
let terminalsCache: { at: number; value: Map<string, HerdrTerminal[]> } | null = null

async function brokerAndTerminals(now: number) {
  const runtime = await getRuntime()
  const broker = getTicketBroker(runtime.configPath)
  broker.start()
  if (!terminalsCache || now - terminalsCache.at > TERMINALS_TTL_MS) {
    const value = await broker.ticketTerminals().catch(() => terminalsCache?.value ?? new Map())
    terminalsCache = { at: now, value }
  }
  return { broker, terminals: terminalsCache.value }
}

// Every caller that reaches these (access_clusters) is an admin or the super admin,
// and admins reach every Project, so tickets are shown in full.
const granted = 'all' as const

/** GPU tickets for the cluster timeline (callers hold `access_clusters`). */
export async function listTasks(_identity: RequestIdentity): Promise<ClusterTaskDto[] | null> {
  const now = Date.now()
  const { broker, terminals } = await brokerAndTerminals(now)
  return mapTasks(await broker.list(), terminals, visibilityFor(granted), now)
}

/** Every ended ticket, newest first, for the Tasks tab history (callers hold `access_clusters`). */
export async function listTicketHistory(_identity: RequestIdentity): Promise<ClusterTaskDto[]> {
  const { broker, terminals } = await brokerAndTerminals(Date.now())
  return mapTicketHistory(await broker.list(), terminals, visibilityFor(granted))
}
