import type { NextRequest } from 'next/server'
import type { AnnouncementResponse } from '@/lib/dto/announcements'
import {
  badRequest,
  json,
  positiveInt,
  readJson,
  withAnnouncements,
} from '@/lib/server/announcements-route'

export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ id: string }> }

export async function PATCH(req: NextRequest, context: Context) {
  return withAnnouncements(req, 'post_announcements', async (store) => {
    const id = positiveInt((await context.params).id)
    if (id === null) return badRequest('id must be an announcement id')
    const input = await readJson(req)
    if (!input) return badRequest('body must be a JSON object')
    const body: AnnouncementResponse = { announcement: await store.edit(id, input) }
    return json(body)
  })
}

export async function DELETE(req: NextRequest, context: Context) {
  return withAnnouncements(req, 'post_announcements', async (store) => {
    const id = positiveInt((await context.params).id)
    if (id === null) return badRequest('id must be an announcement id')
    await store.remove(id)
    return json({ ok: true })
  })
}
