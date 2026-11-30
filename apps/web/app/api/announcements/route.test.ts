// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeAnnouncementsStores } from '@/lib/server/announcements-store'
import { encodeAccountHeader, type RequestAccount } from '@/lib/server/auth/request-context'

vi.mock('@/lib/server/runtime', () => ({ getRuntime: vi.fn() }))

import { getRuntime, type Runtime } from '@/lib/server/runtime'
import { DELETE, PATCH } from './[id]/route'
import { GET, POST } from './route'
import { POST as SEEN } from './seen/route'
import { GET as UNREAD } from './unread/route'

let directory: string
const OWNER: RequestAccount = { id: 1, username: 'owner', level: 'super_admin' }
const LAPTOP: RequestAccount = { id: 2, username: 'ada', level: 'admin', tokenKey: '5.100' }
const AGENT: RequestAccount = { id: 2, username: 'ada', level: 'admin', tokenKey: '6.200' }
const BOB: RequestAccount = { id: 3, username: 'bob', level: 'user' }

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'memon-announcements-route-'))
  vi.mocked(getRuntime).mockResolvedValue({
    configPath: join(directory, 'config.yml'),
  } as unknown as Runtime)
})

afterEach(async () => {
  await closeAnnouncementsStores()
  await rm(directory, { recursive: true, force: true })
})

function call(account: RequestAccount, method: string, url: string, body?: unknown) {
  return new NextRequest(`http://localhost${url}`, {
    method,
    headers: {
      'x-memon-account': encodeAccountHeader(account),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
}
const params = (id: string) => ({ params: Promise.resolve({ id }) })
const postAs = (account: RequestAccount, title: string) =>
  POST(
    call(account, 'POST', '/api/announcements', {
      title,
      body: `**${title}**`,
      kind: 'maintenance',
    }),
  )

describe('/api/announcements', () => {
  it('lets only the super admin write, and refuses accounts without cluster access', async () => {
    expect((await postAs(LAPTOP, 'nope')).status).toBe(403)
    expect((await GET(call(BOB, 'GET', '/api/announcements'))).status).toBe(403)
    const created = await postAs(OWNER, 'Core restarted')
    expect(created.status).toBe(201)
    const { announcement } = await created.json()
    expect(announcement).toMatchObject({ id: 1, author: 'owner', kind: 'maintenance' })

    const bad = await POST(
      call(OWNER, 'POST', '/api/announcements', { title: 'x', body: 'y', kind: 'gossip' }),
    )
    expect(bad.status).toBe(400)
    expect((await bad.json()).error.message).toMatch(/kind/)

    const edited = await PATCH(
      call(OWNER, 'PATCH', '/api/announcements/1', { title: 'Core restarted (fixed)' }),
      params('1'),
    )
    expect((await edited.json()).announcement.title).toBe('Core restarted (fixed)')
    expect(
      (await PATCH(call(LAPTOP, 'PATCH', '/api/announcements/1', { title: 'x' }), params('1')))
        .status,
    ).toBe(403)
    expect((await DELETE(call(OWNER, 'DELETE', '/api/announcements/7'), params('7'))).status).toBe(
      404,
    )
    expect((await DELETE(call(OWNER, 'DELETE', '/api/announcements/1'), params('1'))).status).toBe(
      200,
    )
    expect(
      (await (await GET(call(LAPTOP, 'GET', '/api/announcements'))).json()).announcements,
    ).toEqual([])
  })

  it('keeps a separate cursor for each token of one account', async () => {
    // Both devices are first seen before anything is posted.
    for (const device of [LAPTOP, AGENT])
      expect(
        (await (await UNREAD(call(device, 'GET', '/api/announcements/unread'))).json())
          .announcements,
      ).toEqual([])
    await postAs(OWNER, 'eight')
    await postAs(OWNER, 'nine')

    const unread = await (await UNREAD(call(LAPTOP, 'GET', '/api/announcements/unread'))).json()
    expect(unread.announcements.map((a: { title: string }) => a.title)).toEqual(['eight', 'nine'])
    const seen = await SEEN(call(LAPTOP, 'POST', '/api/announcements/seen', { through: 2 }))
    expect(await seen.json()).toEqual({ seen_through: 2 })

    const count = (device: RequestAccount) =>
      UNREAD(call(device, 'GET', '/api/announcements/unread?count=1')).then((r) => r.json())
    expect(await count(LAPTOP)).toEqual({ unread: 0 })
    expect(await count(AGENT)).toEqual({ unread: 2 })
    expect(
      (await SEEN(call(AGENT, 'POST', '/api/announcements/seen', { through: 'x' }))).status,
    ).toBe(400)
  })

  it('lists history with after, since and limit', async () => {
    await postAs(OWNER, 'a')
    await postAs(OWNER, 'b')
    await postAs(OWNER, 'c')
    const titles = async (query: string) =>
      (
        await (await GET(call(LAPTOP, 'GET', `/api/announcements${query}`))).json()
      ).announcements.map((a: { title: string }) => a.title)
    expect(await titles('')).toEqual(['c', 'b', 'a'])
    expect(await titles('?after=1&limit=1')).toEqual(['c'])
    expect(await titles('?since=2000-01-01T00:00:00Z')).toEqual(['c', 'b', 'a'])
    expect((await GET(call(LAPTOP, 'GET', '/api/announcements?since=yesterday'))).status).toBe(400)
  })
})
