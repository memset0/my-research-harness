// Ended GPU tickets for the cluster dashboard's history (admin and above, via
// `access_clusters`). The overview keeps only the last 24 h; this lists all of them.

import { type NextRequest, NextResponse } from 'next/server'
import type { ClusterTicketHistoryDto } from '@/lib/dto/clusters'
import { readIdentityFromRequest } from '@/lib/server/auth/request-context'
import { canAccessClusters } from '@/lib/server/cluster/access'
import { listTicketHistory } from '@/lib/server/cluster/tasks'

export const dynamic = 'force-dynamic'

const HEADERS = { 'Cache-Control': 'no-store' }

export async function GET(req: NextRequest): Promise<NextResponse> {
  const identity = readIdentityFromRequest(req)
  if (!canAccessClusters(identity)) {
    return NextResponse.json(
      {
        error: {
          code: 'FORBIDDEN',
          message: 'the ticket history requires the access_clusters capability',
        },
      },
      { status: 403, headers: HEADERS },
    )
  }
  try {
    const body: ClusterTicketHistoryDto = { items: await listTicketHistory(identity) }
    return NextResponse.json(body, { headers: HEADERS })
  } catch (err) {
    return NextResponse.json(
      { error: { code: 'TICKETS_UNAVAILABLE', message: (err as Error).message } },
      { status: 500, headers: HEADERS },
    )
  }
}
