import type { NextRequest } from 'next/server'
import type {
  AnnouncementUnreadCountResponse,
  AnnouncementUnreadResponse,
} from '@/lib/dto/announcements'
import { json, withAnnouncements } from '@/lib/server/announcements-route'

export const dynamic = 'force-dynamic'

/** Above this reader's cursor, oldest first (`count=1`: only the number); the cursor stays. */
export async function GET(req: NextRequest) {
  return withAnnouncements(req, 'access_clusters', async (store, _account, reader) => {
    if (req.nextUrl.searchParams.get('count') === '1') {
      const body: AnnouncementUnreadCountResponse = { unread: await store.unreadCount(reader) }
      return json(body)
    }
    const { seenThrough, announcements } = await store.unread(reader)
    const body: AnnouncementUnreadResponse = { seen_through: seenThrough, announcements }
    return json(body)
  })
}
