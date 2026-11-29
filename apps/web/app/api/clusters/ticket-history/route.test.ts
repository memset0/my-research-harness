// @vitest-environment node
import { NextRequest } from 'next/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/server/cluster/tasks', () => ({ listTicketHistory: vi.fn() }))

import { listTicketHistory } from '@/lib/server/cluster/tasks'
import { GET } from './route'

const request = (role: 'owner' | 'viewer' | 'anon') =>
  new NextRequest('http://localhost/api/clusters/ticket-history', {
    headers: { 'x-memon-role': role },
  })

describe('GET /api/clusters/ticket-history', () => {
  it('returns the ended tickets to the owner', async () => {
    vi.mocked(listTicketHistory).mockResolvedValue([])
    const response = await GET(request('owner'))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ items: [] })
  })

  it('refuses viewers and anonymous requests without reading tickets', async () => {
    vi.mocked(listTicketHistory).mockClear()
    for (const role of ['viewer', 'anon'] as const) {
      expect((await GET(request(role))).status).toBe(403)
    }
    expect(listTicketHistory).not.toHaveBeenCalled()
  })

  it('reports a broken ticket store as TICKETS_UNAVAILABLE', async () => {
    vi.mocked(listTicketHistory).mockRejectedValue(new Error('database is locked'))
    const response = await GET(request('owner'))
    expect(response.status).toBe(500)
    expect((await response.json()).error.code).toBe('TICKETS_UNAVAILABLE')
  })
})
