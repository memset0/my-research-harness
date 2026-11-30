// Wire shapes for `/api/announcements`. Times are ISO 8601 with central's offset.

export const ANNOUNCEMENT_KINDS = ['maintenance', 'incident', 'release', 'notice'] as const
export type AnnouncementKind = (typeof ANNOUNCEMENT_KINDS)[number]

export interface Announcement {
  id: number
  title: string
  /** Markdown. */
  body: string
  kind: AnnouncementKind
  author: string
  created_at: string
  updated_at: string | null
}

/** `GET /api/announcements`: newest first. */
export interface AnnouncementListResponse {
  announcements: Announcement[]
}

/** `GET /api/announcements/unread`: above this reader's cursor, oldest first. */
export interface AnnouncementUnreadResponse {
  seen_through: number
  announcements: Announcement[]
}

/** `GET /api/announcements/unread?count=1`. */
export interface AnnouncementUnreadCountResponse {
  unread: number
}

/** `POST /api/announcements/seen`. */
export interface AnnouncementSeenRequest {
  through: number
}

export interface AnnouncementSeenResponse {
  seen_through: number
}

/** `POST /api/announcements`; `PATCH /api/announcements/<id>` takes any subset. */
export interface AnnouncementWriteRequest {
  title: string
  body: string
  kind: AnnouncementKind
}

export interface AnnouncementResponse {
  announcement: Announcement
}
