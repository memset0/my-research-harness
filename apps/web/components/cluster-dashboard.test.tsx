import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ClusterTaskDto } from '../lib/dto/clusters'
import { renderWithQuery } from '../test/utils'

vi.mock('../lib/clusters-api', () => ({
  fetchClusterOverview: vi.fn(),
  fetchTicketHistory: vi.fn(),
}))

import { fetchClusterOverview, fetchTicketHistory } from '../lib/clusters-api'
import { ClusterDashboard } from './cluster-dashboard'

function ended(n: number, project = 'project-a'): ClusterTaskDto {
  const id = `T${String(n).padStart(4, '0')}`
  return {
    id,
    state: 'ENDED',
    status: 'RELEASED',
    redacted: false,
    project,
    owner: null,
    sync: null,
    push: null,
    label: null,
    node: 'node-01',
    gpus: [0],
    requested_at: '2026-11-20T09:00:00Z',
    granted_at: '2026-11-20T09:00:00Z',
    expires_at: '2026-11-20T11:00:00Z',
    ended_at: `2026-11-20T10:${String(n % 60).padStart(2, '0')}:00Z`,
    requested_duration_s: 7200,
    reason: null,
    tasks: [],
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(fetchClusterOverview).mockResolvedValue({
    now: '2026-11-29T00:00:00Z',
    clusters: [],
    tasks: { available: true, items: [] },
  })
})

describe('ClusterDashboard ticket history', () => {
  it('loads tickets that ended long ago only when the ended section opens, 50 at a time', async () => {
    const items = Array.from({ length: 55 }, (_, i) => ended(i + 1))
    vi.mocked(fetchTicketHistory).mockResolvedValue({ items })
    const user = userEvent.setup()
    const { container } = renderWithQuery(<ClusterDashboard />)

    await user.click(await screen.findByRole('tab', { name: /Tasks/ }))
    const toggle = await screen.findByRole('button', { name: /Ended · 0 in the last 24 h/ })
    expect(screen.getByText(/Nothing running or queued/)).toBeTruthy()
    expect(fetchTicketHistory).not.toHaveBeenCalled()

    await user.click(toggle)
    await waitFor(() =>
      expect(container.querySelectorAll('[data-slot="ticket-row"]')).toHaveLength(50),
    )
    expect(screen.getByText('55 ended')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /Show more · 5 left/ }))
    expect(container.querySelectorAll('[data-slot="ticket-row"]')).toHaveLength(55)
  })
})
