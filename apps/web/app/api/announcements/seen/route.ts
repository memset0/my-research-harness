import type { NextRequest } from 'next/server'
import type { AnnouncementSeenResponse } from '@/lib/dto/announcements'
import { badRequest, json, readJson, withAnnouncements } from '@/lib/server/announcements-route'

export const dynamic = 'force-dynamic'

/** `{through}`: raise this reader's cursor (never lowered). */
export async function POST(req: NextRequest) {
  return withAnnouncements(req, 'access_clusters', async (store, _account, reader) => {
    const input = await readJson(req)
    if (!input) return badRequest('body must be a JSON object')
    const body: AnnouncementSeenResponse = {
      seen_through: await store.markSeen(reader, input.through as number),
    }
    return json(body)
  })
}
