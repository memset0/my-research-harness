import type { NextRequest } from 'next/server'
import type { AnnouncementListResponse, AnnouncementResponse } from '@/lib/dto/announcements'
import {
  badRequest,
  json,
  positiveInt,
  readJson,
  withAnnouncements,
} from '@/lib/server/announcements-route'

export const dynamic = 'force-dynamic'

/** Newest first. `after=<id>`, `since=<ISO time>`, `limit=<n>`; never moves a cursor. */
export async function GET(req: NextRequest) {
  return withAnnouncements(req, 'access_clusters', async (store) => {
    const params = req.nextUrl.searchParams
    const after = params.get('after')
    const since = params.get('since')
    const limit = params.get('limit')
    if (after !== null && positiveInt(after) === null && after !== '0')
      return badRequest('after must be an announcement id')
    if (limit !== null && positiveInt(limit) === null)
      return badRequest('limit must be a positive integer')
    const sinceMs = since === null ? undefined : Date.parse(since)
    if (sinceMs !== undefined && Number.isNaN(sinceMs))
      return badRequest('since must be an ISO 8601 time')
    const body: AnnouncementListResponse = {
      announcements: await store.list({
        ...(after ? { after: Number(after) } : {}),
        ...(sinceMs !== undefined ? { sinceMs } : {}),
        ...(limit ? { limit: Number(limit) } : {}),
      }),
    }
    return json(body)
  })
}

export async function POST(req: NextRequest) {
  return withAnnouncements(req, 'post_announcements', async (store, account) => {
    const input = await readJson(req)
    if (!input) return badRequest('body must be a JSON object')
    const body: AnnouncementResponse = { announcement: await store.post(input, account.username) }
    return json(body, 201)
  })
}
