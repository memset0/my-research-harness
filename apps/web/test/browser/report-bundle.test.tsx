import type { ProjectRef } from '@memon/core'
import { render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { InboxShell, RenderedItem } from '../../components/inbox-shell'
import { renderWithQuery } from '../utils'

vi.mock('../../components/readme-monaco', () => ({
  ReadmeMonaco: () => <div data-testid="readme-monaco">editor</div>,
}))

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>()
  return {
    ...actual,
    fetchReports: vi.fn(),
    fetchReport: vi.fn(),
  }
})

import { fetchReport, fetchReports } from '../../lib/api'

const PROJECT = { host: 'host-a', project: 'project-a' } as ProjectRef

describe('directory Report inbox rendering', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(null, { status: 200, headers: { 'content-type': 'text/html' } }),
        ),
    )
    vi.mocked(fetchReports).mockResolvedValue({
      reports: [
        {
          id: 'R0002',
          slug: 'rich',
          path: '/project/docs/reports/R0002-rich/README.md',
          mtime: 1,
          title: 'Rich report',
          format: 'bundle',
        },
        {
          id: 'R0003',
          slug: 'follow-up',
          path: '/project/docs/reports/R0003-follow-up.md',
          mtime: 2,
          title: 'Follow-up report',
          format: 'markdown',
        },
      ],
    })
    vi.mocked(fetchReport).mockResolvedValue({
      id: 'R0002',
      slug: 'rich',
      path: '/project/docs/reports/R0002-rich/README.md',
      mtime: 1,
      hash: 'abc',
      content: '# Rich report\n\n![Interactive chart](./chart.html)\n',
      format: 'bundle',
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('enables the TOC for Reports', () => {
    render(
      <RenderedItem
        kind="reports"
        content={'# Report title\n\n## Summary\n\n### Metrics'}
        project={PROJECT}
        reportId="R0002"
      />,
    )

    const toc = screen.getByRole('navigation', { name: 'Table of contents' })
    expect(
      within(toc)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Summary', 'Metrics'])
    expect(screen.getByRole('heading', { name: 'Summary' })).toHaveAttribute(
      'id',
      'report-r0002-summary',
    )
  })

  it('threads FullReport.format into the Markdown resource base', async () => {
    const { container } = renderWithQuery(
      <InboxShell kind="reports" project={PROJECT} selectedId="R0002" />,
    )

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Rich report' })).toBeInTheDocument(),
    )
    await waitFor(() => expect(container.querySelector('iframe[data-report-html]')).not.toBeNull())
    const iframe = container.querySelector('iframe[data-report-html]')
    expect(iframe?.getAttribute('src')).toBe(
      '/api/report-assets/project-a/R0002/chart.html?host=host-a&project=project-a',
    )
    expect(iframe?.hasAttribute('sandbox')).toBe(false)
  })
})
