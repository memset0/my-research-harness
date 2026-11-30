import type {
  Announcement,
  AnnouncementListResponse,
  AnnouncementResponse,
  AnnouncementSeenResponse,
  AnnouncementUnreadCountResponse,
  AnnouncementUnreadResponse,
  AnnouncementWriteRequest,
} from './dto/announcements'

export class AnnouncementsApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    cache: 'no-store',
    ...init,
    headers: init?.body ? { 'content-type': 'application/json' } : undefined,
  })
  const body = (await response.json().catch(() => null)) as
    | (T & { error?: { code?: string; message?: string } })
    | null
  if (!response.ok || !body || body.error)
    throw new AnnouncementsApiError(
      response.status,
      body?.error?.code ?? `HTTP_${response.status}`,
      body?.error?.message ?? 'announcements are unavailable',
    )
  return body
}

export const fetchAnnouncements = () =>
  request<AnnouncementListResponse>('/api/announcements?limit=200')

export const fetchUnreadAnnouncements = () =>
  request<AnnouncementUnreadResponse>('/api/announcements/unread')

export const fetchUnreadAnnouncementCount = () =>
  request<AnnouncementUnreadCountResponse>('/api/announcements/unread?count=1')

export const markAnnouncementsSeen = (through: number) =>
  request<AnnouncementSeenResponse>('/api/announcements/seen', {
    method: 'POST',
    body: JSON.stringify({ through }),
  })

export const postAnnouncement = (input: AnnouncementWriteRequest) =>
  request<AnnouncementResponse>('/api/announcements', {
    method: 'POST',
    body: JSON.stringify(input),
  })

export const editAnnouncement = (id: number, input: Partial<AnnouncementWriteRequest>) =>
  request<AnnouncementResponse>(`/api/announcements/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })

export const deleteAnnouncement = (id: number) =>
  request<{ ok: true }>(`/api/announcements/${id}`, { method: 'DELETE' })

export type { Announcement }
