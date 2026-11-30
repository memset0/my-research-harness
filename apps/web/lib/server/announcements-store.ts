import 'server-only'

// Cluster announcements: the super admin's notices about the GPU clusters
// (restarts, incidents, releases), read by every `access_clusters` account.
// Each reader (an API token, or an account's browser sessions) keeps its own
// cursor, so a client can ask what is new since it last looked.

import { formatIsoLocal } from '@memon/core'
import { dirname, join } from '@memon/file-protocol/paths'
import sqlite3 from 'sqlite3'
import type { Announcement, AnnouncementKind } from '../dto/announcements'
import { ANNOUNCEMENT_KINDS } from '../dto/announcements'

export const ANNOUNCEMENTS_DB_FILENAME = 'memon-announcements.sqlite3'
export const TITLE_MAX = 120
export const BODY_MAX_BYTES = 8 * 1024
export const LIST_LIMIT_MAX = 200

export class AnnouncementError extends Error {
  constructor(
    readonly code: 'BAD_REQUEST' | 'NOT_FOUND',
    message: string,
  ) {
    super(message)
  }
}

interface Row {
  id: number
  title: string
  body: string
  kind: AnnouncementKind
  author: string
  created_at: string
  created_ms: number
  updated_at: string | null
}

const toAnnouncement = (row: Row): Announcement => ({
  id: row.id,
  title: row.title,
  body: row.body,
  kind: row.kind,
  author: row.author,
  created_at: row.created_at,
  updated_at: row.updated_at,
})

export interface AnnouncementInput {
  title?: unknown
  body?: unknown
  kind?: unknown
}

/** Validated fields of a post (all required) or an edit (any subset). */
export function validateAnnouncement(
  input: AnnouncementInput,
  partial: boolean,
): { title?: string; body?: string; kind?: AnnouncementKind } {
  const out: { title?: string; body?: string; kind?: AnnouncementKind } = {}
  if (input.title !== undefined || !partial) {
    const title = typeof input.title === 'string' ? input.title.trim() : ''
    if (title.length < 1 || title.length > TITLE_MAX)
      throw new AnnouncementError('BAD_REQUEST', `title must be 1–${TITLE_MAX} characters`)
    out.title = title
  }
  if (input.body !== undefined || !partial) {
    if (typeof input.body !== 'string')
      throw new AnnouncementError('BAD_REQUEST', 'body must be a string')
    if (Buffer.byteLength(input.body, 'utf8') > BODY_MAX_BYTES)
      throw new AnnouncementError('BAD_REQUEST', `body must be at most ${BODY_MAX_BYTES} bytes`)
    out.body = input.body
  }
  if (input.kind !== undefined || !partial) {
    if (!ANNOUNCEMENT_KINDS.includes(input.kind as AnnouncementKind))
      throw new AnnouncementError(
        'BAD_REQUEST',
        `kind must be one of ${ANNOUNCEMENT_KINDS.join(', ')}`,
      )
    out.kind = input.kind as AnnouncementKind
  }
  return out
}

/** The cursor key of a request: its API token, else its account. */
export function readerKey(account: { id: number; tokenKey?: string }): string {
  return account.tokenKey ? `token:${account.tokenKey}` : `account:${account.id}`
}

const COLUMNS = 'id, title, body, kind, author, created_at, created_ms, updated_at'

export class AnnouncementsStore {
  private readonly database: sqlite3.Database
  private readonly ready: Promise<void>
  private closed = false

  constructor(public readonly path: string) {
    this.database = new sqlite3.Database(path)
    this.database.configure('busyTimeout', 5000)
    this.ready = this.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS announcements (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        title      TEXT NOT NULL,
        body       TEXT NOT NULL,
        kind       TEXT NOT NULL,
        author     TEXT NOT NULL,
        created_at TEXT NOT NULL,
        created_ms INTEGER NOT NULL,
        updated_at TEXT,
        deleted_at TEXT
      );
      CREATE TABLE IF NOT EXISTS cursors (
        reader       TEXT PRIMARY KEY,
        seen_through INTEGER NOT NULL
      ) WITHOUT ROWID;
    `)
  }

  async post(input: AnnouncementInput, author: string, now = new Date()): Promise<Announcement> {
    const fields = validateAnnouncement(input, false)
    await this.ready
    const id = await new Promise<number>((resolve, reject) => {
      this.database.run(
        `INSERT INTO announcements (title, body, kind, author, created_at, created_ms)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [fields.title, fields.body, fields.kind, author, formatIsoLocal(now), now.getTime()],
        function (this: sqlite3.RunResult, error) {
          if (error) reject(error)
          else resolve(this.lastID)
        },
      )
    })
    return (await this.get(id)) as Announcement
  }

  async get(id: number): Promise<Announcement | null> {
    await this.ready
    const [row] = await this.all<Row>(
      `SELECT ${COLUMNS} FROM announcements WHERE id = ? AND deleted_at IS NULL`,
      [id],
    )
    return row ? toAnnouncement(row) : null
  }

  /** Edit fields in place; the id and read state stay. */
  async edit(id: number, input: AnnouncementInput, now = new Date()): Promise<Announcement> {
    const fields = validateAnnouncement(input, true)
    if (!(await this.get(id)))
      throw new AnnouncementError('NOT_FOUND', `announcement ${id} does not exist`)
    const sets = Object.entries(fields).map(([key]) => `${key} = ?`)
    await this.run(
      `UPDATE announcements SET ${[...sets, 'updated_at = ?'].join(', ')} WHERE id = ?`,
      [...Object.values(fields), formatIsoLocal(now), id],
    )
    return (await this.get(id)) as Announcement
  }

  async remove(id: number, now = new Date()): Promise<void> {
    if (!(await this.get(id)))
      throw new AnnouncementError('NOT_FOUND', `announcement ${id} does not exist`)
    await this.run(`UPDATE announcements SET deleted_at = ? WHERE id = ?`, [
      formatIsoLocal(now),
      id,
    ])
  }

  /** Newest first; never moves a cursor. */
  async list(
    options: { after?: number; sinceMs?: number; limit?: number } = {},
  ): Promise<Announcement[]> {
    await this.ready
    const limit = Math.min(Math.max(1, options.limit ?? 50), LIST_LIMIT_MAX)
    const rows = await this.all<Row>(
      `SELECT ${COLUMNS} FROM announcements
        WHERE deleted_at IS NULL AND id > ? AND created_ms > ?
        ORDER BY id DESC LIMIT ?`,
      [options.after ?? 0, options.sinceMs ?? -1, limit],
    )
    return rows.map(toAnnouncement)
  }

  /** Announcements above the reader's cursor, oldest first; the cursor stays. */
  async unread(reader: string): Promise<{ seenThrough: number; announcements: Announcement[] }> {
    const seenThrough = await this.cursor(reader)
    const rows = await this.all<Row>(
      `SELECT ${COLUMNS} FROM announcements
        WHERE deleted_at IS NULL AND id > ? ORDER BY id ASC LIMIT ?`,
      [seenThrough, LIST_LIMIT_MAX],
    )
    return { seenThrough, announcements: rows.map(toAnnouncement) }
  }

  async unreadCount(reader: string): Promise<number> {
    const seenThrough = await this.cursor(reader)
    const [row] = await this.all<{ n: number }>(
      `SELECT COUNT(*) AS n FROM announcements WHERE deleted_at IS NULL AND id > ?`,
      [seenThrough],
    )
    return row?.n ?? 0
  }

  /** Raise the reader's cursor to `through` (never lowered, never past the newest id). */
  async markSeen(reader: string, through: number): Promise<number> {
    if (!Number.isInteger(through) || through < 0)
      throw new AnnouncementError('BAD_REQUEST', 'through must be a non-negative integer')
    await this.cursor(reader)
    await this.run(
      `UPDATE cursors
          SET seen_through = MAX(seen_through, MIN(?, (SELECT COALESCE(MAX(id), 0) FROM announcements)))
        WHERE reader = ?`,
      [through, reader],
    )
    return this.cursor(reader)
  }

  /** The reader's cursor, created at the newest existing id on first use. */
  private async cursor(reader: string): Promise<number> {
    await this.ready
    await this.run(
      `INSERT OR IGNORE INTO cursors (reader, seen_through)
       VALUES (?, (SELECT COALESCE(MAX(id), 0) FROM announcements))`,
      [reader],
    )
    const [row] = await this.all<{ seen_through: number }>(
      `SELECT seen_through FROM cursors WHERE reader = ?`,
      [reader],
    )
    return row?.seen_through ?? 0
  }

  async close(): Promise<void> {
    await this.ready.catch(() => undefined)
    if (this.closed) return
    await new Promise<void>((resolve, reject) => {
      this.database.close((error) => {
        if (error) reject(error)
        else {
          this.closed = true
          resolve()
        }
      })
    })
  }

  private all<T>(sql: string, params: unknown[]): Promise<T[]> {
    return new Promise<T[]>((resolve, reject) => {
      this.database.all(sql, params, (error, rows: T[]) => {
        if (error) reject(error)
        else resolve(rows)
      })
    })
  }

  private async run(sql: string, params: unknown[]): Promise<void> {
    await this.ready
    await new Promise<void>((resolve, reject) => {
      this.database.run(sql, params, (error) => {
        if (error) reject(error)
        else resolve()
      })
    })
  }

  private exec(sql: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.database.exec(sql, (error) => {
        if (error) reject(error)
        else resolve()
      })
    })
  }
}

const stores = new Map<string, AnnouncementsStore>()

export function announcementsDatabasePath(configPath: string): string {
  return join(dirname(configPath), ANNOUNCEMENTS_DB_FILENAME)
}

export function getAnnouncementsStore(configPath: string): AnnouncementsStore {
  const path = announcementsDatabasePath(configPath)
  let store = stores.get(path)
  if (!store) {
    store = new AnnouncementsStore(path)
    stores.set(path, store)
  }
  return store
}

/** Test/process-shutdown helper. */
export async function closeAnnouncementsStores(): Promise<void> {
  await Promise.all(Array.from(stores.values(), (store) => store.close()))
  stores.clear()
}
