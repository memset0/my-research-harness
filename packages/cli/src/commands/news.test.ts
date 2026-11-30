// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { captureCli } from '../test-support/results-project.js'
import { formatAnnouncement, type NewsDeps, runNews } from './news.js'

const TOKEN = `mtk_${'a'.repeat(43)}`
const item = (id: number, title: string) => ({
  id,
  title,
  body: `line one\nline two`,
  kind: 'maintenance',
  author: 'owner',
  created_at: '2026-11-29T21:05:00-08:00',
  updated_at: null,
})

/** A central that answers each request in turn and records what it was sent. */
function central(replies: Array<{ status: number; body: unknown }>, over: Partial<NewsDeps> = {}) {
  const queue = [...replies]
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => {
    const reply = queue.shift() ?? { status: 500, body: {} }
    return new Response(JSON.stringify(reply.body), { status: reply.status })
  })
  const output: string[] = []
  const d: NewsDeps = {
    fetch: fetchMock as unknown as typeof fetch,
    env: { MEMON_CENTRAL_URL: 'https://central.test', MEMON_CENTRAL_TOKEN: TOKEN },
    home: '/nonexistent-memon-home',
    out: (text) => output.push(text),
    isTty: false,
    readStdin: async () => '',
    ...over,
  }
  const sent = (i: number) => {
    const [url, init] = fetchMock.mock.calls[i] as [string, RequestInit]
    return {
      url,
      method: init.method,
      auth: (init.headers as Record<string, string>).authorization,
      body: init.body ? JSON.parse(init.body as string) : undefined,
    }
  }
  return { d, fetchMock, output, sent }
}

describe('memon news', () => {
  it('prints what is new oldest first, then marks it seen', async () => {
    const { d, output, sent, fetchMock } = central([
      {
        status: 200,
        body: { seen_through: 7, announcements: [item(8, 'eight'), item(9, 'nine')] },
      },
      { status: 200, body: { seen_through: 9 } },
    ])
    expect(await runNews('read', [], {}, d)).toBe(0)
    const text = output.join('')
    expect(text.indexOf('#8')).toBeLessThan(text.indexOf('#9'))
    expect(text).toContain('  line two')
    expect(sent(0)).toMatchObject({
      url: 'https://central.test/api/announcements/unread',
      auth: `Bearer ${TOKEN}`,
    })
    expect(sent(1)).toMatchObject({ method: 'POST', body: { through: 9 } })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('says when nothing is new, and peeks without marking seen', async () => {
    const empty = central([{ status: 200, body: { seen_through: 9, announcements: [] } }])
    await runNews('read', [], {}, empty.d)
    expect(empty.output.join('')).toBe('No new announcements.\n')
    expect(empty.fetchMock).toHaveBeenCalledTimes(1)

    const peek = central([
      { status: 200, body: { seen_through: 7, announcements: [item(8, 'eight')] } },
    ])
    await runNews('read', [], { peek: true, json: true }, peek.d)
    expect(JSON.parse(peek.output.join(''))).toEqual({ announcements: [item(8, 'eight')] })
    expect(peek.fetchMock).toHaveBeenCalledTimes(1)
  })

  it('lists history with --since and --limit without marking seen', async () => {
    const { d, sent, fetchMock } = central([{ status: 200, body: { announcements: [] } }])
    await runNews('read', [], { since: '2026-11-29T00:00:00-08:00', limit: '5' }, d)
    expect(sent(0).url).toBe(
      'https://central.test/api/announcements?since=2026-11-29T00%3A00%3A00-08%3A00&limit=5',
    )
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const bad = await captureCli(() => runNews('read', [], { since: 'yesterday' }, d))
    expect(bad.error?.code).toBe('BAD_REQUEST')
  })

  it('posts with the body from stdin and reports a refusal as FORBIDDEN', async () => {
    const { d, output, sent } = central(
      [{ status: 201, body: { announcement: item(10, 'Core restarted') } }],
      { readStdin: async () => 'Moved the node core off NFS.\n' },
    )
    await runNews('post', [], { title: 'Core restarted', kind: 'maintenance' }, d)
    expect(sent(0)).toMatchObject({
      method: 'POST',
      url: 'https://central.test/api/announcements',
      body: {
        title: 'Core restarted',
        kind: 'maintenance',
        body: 'Moved the node core off NFS.\n',
      },
    })
    expect(output.join('')).toBe('posted #10\n')

    const refused = central([
      {
        status: 403,
        body: { error: { code: 'FORBIDDEN', message: 'only the super admin posts' } },
      },
    ])
    const result = await captureCli(() =>
      runNews('post', [], { title: 'x', kind: 'notice' }, refused.d),
    )
    expect(result.error?.code).toBe('FORBIDDEN')
    expect(result.exitCode).toBe(13)
    const badKind = await captureCli(() => runNews('post', [], { title: 'x', kind: 'gossip' }, d))
    expect(badKind.error?.code).toBe('BAD_REQUEST')
  })

  it('edits and deletes by id', async () => {
    const { d, sent } = central([
      { status: 200, body: { announcement: item(3, 'renamed') } },
      { status: 200, body: { ok: true } },
    ])
    await runNews('edit', ['3'], { title: 'renamed' }, d)
    expect(sent(0)).toMatchObject({ method: 'PATCH', body: { title: 'renamed' } })
    await runNews('delete', ['3'], {}, d)
    expect(sent(1)).toMatchObject({
      method: 'DELETE',
      url: 'https://central.test/api/announcements/3',
    })
    const bad = await captureCli(() => runNews('delete', ['x'], {}, d))
    expect(bad.error?.code).toBe('BAD_REQUEST')
  })

  it('indents body lines but leaves blank lines empty', () => {
    expect(formatAnnouncement({ ...item(5, 'T'), body: 'a\n\nb' })).toBe(
      '#5 2026-11-29T21:05:00-08:00 [maintenance] T — owner\n  a\n\n  b\n',
    )
  })

  it('formats one announcement', () => {
    expect(formatAnnouncement({ ...item(4, 'Title'), body: '' })).toBe(
      '#4 2026-11-29T21:05:00-08:00 [maintenance] Title — owner\n',
    )
  })
})
