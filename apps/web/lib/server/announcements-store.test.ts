// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  AnnouncementError,
  closeAnnouncementsStores,
  getAnnouncementsStore,
  readerKey,
} from './announcements-store'

let directory: string
const store = () => getAnnouncementsStore(join(directory, 'config.yml'))
const post = (title: string) =>
  store().post({ title, body: `about ${title}`, kind: 'maintenance' }, 'owner')

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'memon-announcements-'))
})

afterEach(async () => {
  await closeAnnouncementsStores()
  await rm(directory, { recursive: true, force: true })
})

describe('AnnouncementsStore', () => {
  it('posts with local-offset times and never reuses an id after a delete', async () => {
    const first = await post('one')
    expect(first).toMatchObject({
      id: 1,
      title: 'one',
      kind: 'maintenance',
      author: 'owner',
      updated_at: null,
    })
    expect(first.created_at).toMatch(/[+-]\d\d:\d\d$/)
    await post('two')
    const third = await post('three')
    await store().remove(third.id)
    expect((await post('four')).id).toBe(4)
    expect((await store().list()).map((a) => a.title)).toEqual(['four', 'two', 'one'])
    expect((await store().list({ after: 1, limit: 1 })).map((a) => a.id)).toEqual([4])
  })

  it('validates fields and reports a missing id', async () => {
    for (const input of [
      { title: '', body: 'x', kind: 'notice' },
      { title: 'x'.repeat(121), body: 'x', kind: 'notice' },
      { title: 'x', body: 'x'.repeat(8193), kind: 'notice' },
      { title: 'x', body: 'x', kind: 'gossip' },
      { title: 'x', kind: 'notice' },
    ])
      await expect(store().post(input, 'owner')).rejects.toMatchObject({ code: 'BAD_REQUEST' })
    await expect(store().edit(9, { title: 'x' })).rejects.toBeInstanceOf(AnnouncementError)
    await expect(store().remove(9)).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('starts a new reader at the present and keeps readers apart', async () => {
    await post('old')
    const laptop = readerKey({ id: 2, tokenKey: '5.100' })
    const agent = readerKey({ id: 2, tokenKey: '6.200' })
    expect(laptop).not.toBe(readerKey({ id: 2 }))
    expect((await store().unread(laptop)).announcements).toEqual([])
    expect(await store().unreadCount(agent)).toBe(0)

    await post('eight')
    await post('nine')
    const unread = await store().unread(laptop)
    expect(unread.announcements.map((a) => a.title)).toEqual(['eight', 'nine'])
    // Reading never moves the cursor.
    expect((await store().unread(laptop)).announcements).toHaveLength(2)
    expect(await store().markSeen(laptop, 3)).toBe(3)
    expect(await store().unreadCount(laptop)).toBe(0)
    expect(await store().unreadCount(agent)).toBe(2)
  })

  it('never lowers a cursor or moves it past the newest id; edits stay read', async () => {
    const reader = readerKey({ id: 3 })
    await store().unread(reader)
    const a = await post('a')
    await post('b')
    expect(await store().markSeen(reader, 99)).toBe(2)
    expect(await store().markSeen(reader, 1)).toBe(2)
    const edited = await store().edit(a.id, { body: 'corrected' })
    expect(edited).toMatchObject({ id: 1, title: 'a', body: 'corrected' })
    expect(edited.updated_at).not.toBeNull()
    expect(await store().unreadCount(reader)).toBe(0)
    await post('c')
    await store().remove(3)
    expect(await store().unreadCount(reader)).toBe(0)
    await expect(store().markSeen(reader, -1)).rejects.toMatchObject({ code: 'BAD_REQUEST' })
  })
})
