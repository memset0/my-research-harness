import 'server-only'

import { type NextRequest, NextResponse } from 'next/server'
import {
  AnnouncementError,
  type AnnouncementsStore,
  getAnnouncementsStore,
  readerKey,
} from '@/lib/server/announcements-store'
import type { Capability } from '@/lib/server/auth/capabilities'
import { levelCan } from '@/lib/server/auth/capabilities'
import { type RequestAccount, readAccountFromRequest } from '@/lib/server/auth/request-context'
import { getRuntime } from '@/lib/server/runtime'

const HEADERS = { 'Cache-Control': 'no-store' }

export function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: HEADERS })
}

export function badRequest(message: string): NextResponse {
  return json({ error: { code: 'BAD_REQUEST', message } }, 400)
}

/**
 * Run an announcement action for the request's account. Reading needs
 * `access_clusters` (middleware gates the path too); writes pass `post_announcements`.
 */
export async function withAnnouncements(
  req: NextRequest,
  capability: Capability,
  action: (
    store: AnnouncementsStore,
    account: RequestAccount,
    reader: string,
  ) => Promise<NextResponse>,
): Promise<NextResponse> {
  const account = readAccountFromRequest(req)
  if (
    !account ||
    !levelCan(account.level, 'access_clusters') ||
    !levelCan(account.level, capability)
  )
    return json(
      {
        error: {
          code: 'FORBIDDEN',
          message:
            capability === 'post_announcements'
              ? 'only the super admin posts announcements'
              : 'cluster announcements need cluster access',
        },
      },
      403,
    )
  const runtime = await getRuntime()
  try {
    return await action(getAnnouncementsStore(runtime.configPath), account, readerKey(account))
  } catch (error) {
    if (error instanceof AnnouncementError)
      return json(
        { error: { code: error.code, message: error.message } },
        error.code === 'NOT_FOUND' ? 404 : 400,
      )
    throw error
  }
}

export async function readJson(req: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await req.json()
    return body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

/** A positive integer route or query value, or null. */
export function positiveInt(value: string | null | undefined): number | null {
  return value && /^[0-9]{1,12}$/.test(value) && Number(value) > 0 ? Number(value) : null
}
