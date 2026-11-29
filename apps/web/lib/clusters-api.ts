import type { ClusterOverviewDto, ClusterTicketHistoryDto } from './dto/clusters'

export class ClustersApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

async function getJson<T>(url: string, unavailable: string): Promise<T> {
  const response = await fetch(url, { cache: 'no-store' })
  const body = (await response.json().catch(() => null)) as
    | (T & { error?: { code?: string; message?: string } })
    | null
  if (!response.ok || !body || body.error) {
    throw new ClustersApiError(
      response.status,
      body?.error?.code ?? `HTTP_${response.status}`,
      body?.error?.message ?? unavailable,
    )
  }
  return body
}

export function fetchClusterOverview(refresh = false): Promise<ClusterOverviewDto> {
  return getJson(
    refresh ? '/api/clusters?refresh=1' : '/api/clusters',
    'cluster overview is unavailable',
  )
}

export function fetchTicketHistory(): Promise<ClusterTicketHistoryDto> {
  return getJson('/api/clusters/ticket-history', 'ticket history is unavailable')
}
