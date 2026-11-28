import { ProjectRefSchema } from '@memon/core'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as ApiModule from '../lib/api'
import { renderWithQuery } from '../test/utils'

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof ApiModule>()
  return { ...actual, fetchProjects: vi.fn() }
})

import { fetchProjects } from '../lib/api'
import { SessionProvider } from './session-provider'
import { SidebarProjectsPreferences } from './sidebar-projects-preferences'

const ORDER_KEY = 'memon:sidebar:project-order'
const HIDDEN_KEY = 'memon:sidebar:hidden-projects'
const ID = (project: string) => `h:host-a/p:${project}`

function central(project: string) {
  return {
    mode: 'central' as const,
    ...ProjectRefSchema.parse({ host: 'host-a', project }),
    name: project,
  }
}

function rows(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('[data-project-identity]')).map(
    (row) => row.getAttribute('data-project-identity') ?? '',
  )
}

function setup() {
  return renderWithQuery(
    <SessionProvider value={{ role: 'owner', scopeProjects: [] }}>
      <SidebarProjectsPreferences />
    </SessionProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response('{"found":false}', { status: 200 })),
  )
  vi.mocked(fetchProjects).mockResolvedValue({
    projects: [central('alpha'), central('beta'), central('gamma')],
  })
})

describe('SidebarProjectsPreferences', () => {
  it('lists every project in the saved order, hidden ones included', async () => {
    localStorage.setItem(ORDER_KEY, JSON.stringify([ID('gamma')]))
    localStorage.setItem(HIDDEN_KEY, JSON.stringify([ID('beta')]))
    const { container } = setup()
    await waitFor(() => expect(rows(container)).toEqual([ID('gamma'), ID('alpha'), ID('beta')]))
    expect(screen.getByRole('switch', { name: 'Show beta in sidebar' })).not.toBeChecked()
    expect(screen.getByRole('switch', { name: 'Show alpha in sidebar' })).toBeChecked()
    expect(screen.getByText('3 projects · 1 hidden')).toBeInTheDocument()
  })

  it('moves a project with its arrow buttons and saves the order', async () => {
    const { container } = setup()
    await waitFor(() => expect(rows(container)).toHaveLength(3))
    expect(screen.getByRole('button', { name: 'Move alpha up' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Move beta up' }))
    expect(rows(container)).toEqual([ID('beta'), ID('alpha'), ID('gamma')])
    expect(JSON.parse(localStorage.getItem(ORDER_KEY) ?? '[]')).toEqual([
      ID('beta'),
      ID('alpha'),
      ID('gamma'),
    ])
  })

  it('drags a row onto another', async () => {
    const { container } = setup()
    await waitFor(() => expect(rows(container)).toHaveLength(3))
    const row = (id: string) => container.querySelector(`[data-project-identity="${id}"]`)!
    const data = new Map<string, string>()
    const dataTransfer = {
      setData: (k: string, v: string) => data.set(k, v),
      getData: (k: string) => data.get(k) ?? '',
      effectAllowed: '',
      dropEffect: '',
    }
    fireEvent.dragStart(row(ID('gamma')), { dataTransfer })
    fireEvent.dragOver(row(ID('alpha')), { dataTransfer })
    fireEvent.drop(row(ID('alpha')), { dataTransfer })
    expect(rows(container)).toEqual([ID('gamma'), ID('alpha'), ID('beta')])
  })

  it('hides a project from the sidebar with its switch', async () => {
    setup()
    const toggle = await screen.findByRole('switch', { name: 'Show gamma in sidebar' })
    await userEvent.click(toggle)
    expect(toggle).not.toBeChecked()
    expect(JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]')).toEqual([ID('gamma')])
    const list = screen.getByRole('list', { name: 'Sidebar projects' })
    expect(within(list).getByText('gamma')).toBeInTheDocument()
  })
})
