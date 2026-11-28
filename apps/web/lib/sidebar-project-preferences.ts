'use client'

// The account's sidebar Projects: which it may see, in its saved order, and
// which it has hidden. Shared by the sidebar and the Settings preferences page.

import { useQuery } from '@tanstack/react-query'
import { useSession } from '../components/session-provider'
import {
  fetchProjects,
  type ProjectSummary,
  type ProjectTarget,
  projectHost,
  projectName,
} from './api'
import { queryKeys } from './query-keys'
import { useUserPreferenceState } from './use-user-preference-state'

/** Project identities in the account's order, synced like other preferences. */
export const PROJECT_ORDER_KEY = 'memon:sidebar:project-order'
/** Project identities the account keeps out of the sidebar. */
export const HIDDEN_PROJECTS_KEY = 'memon:sidebar:hidden-projects'

const EMPTY: string[] = []

export function projectSummaryTarget(project: ProjectSummary): ProjectTarget {
  return project.mode === 'central'
    ? ({ host: project.host, project: project.project } as ProjectTarget)
    : project.project
}

export function sidebarProjectIdentity(target: ProjectTarget): string {
  const host = projectHost(target)
  return host
    ? `h:${encodeURIComponent(host)}/p:${encodeURIComponent(projectName(target))}`
    : projectName(target)
}

export function projectIdentity(project: ProjectSummary): string {
  return sidebarProjectIdentity(projectSummaryTarget(project))
}

/** Projects in the saved order; projects the order does not know yet follow in API order. */
export function orderProjects<T>(
  projects: T[],
  identity: (project: T) => string,
  order: readonly string[],
): T[] {
  const rank = new Map(order.map((key, index) => [key, index]))
  return projects
    .map((project, index) => ({ project, index, rank: rank.get(identity(project)) }))
    .sort(
      (a, b) =>
        (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER) ||
        a.index - b.index,
    )
    .map((entry) => entry.project)
}

/** Move `dragged` to `target`'s position (before it when moving up, after it when moving down). */
export function moveProject(order: readonly string[], dragged: string, target: string): string[] {
  const from = order.indexOf(dragged)
  const to = order.indexOf(target)
  if (from < 0 || to < 0 || from === to) return [...order]
  const next = [...order]
  next.splice(from, 1)
  next.splice(to, 0, dragged)
  return next
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : EMPTY
}

export interface SidebarProjects {
  /** Every Project the account may see, in its order (hidden ones included). */
  projects: ProjectSummary[]
  isLoading: boolean
  isError: boolean
  isHidden: (identity: string) => boolean
  setHidden: (identity: string, hidden: boolean) => void
  /** Drop `dragged` onto `target`'s position. */
  move: (dragged: string, target: string) => void
  /** Move one Project up (-1) or down (+1). */
  moveBy: (identity: string, delta: -1 | 1) => void
}

export function useSidebarProjects(): SidebarProjects {
  const { role, scopeProjects, scopeProjectRefs } = useSession()
  const query = useQuery({
    queryKey: queryKeys.projects(),
    queryFn: fetchProjects,
    staleTime: 60_000,
  })
  const visible = (query.data?.projects ?? []).filter((project) =>
    project.mode === 'central'
      ? role === 'owner' ||
        (role === 'viewer' &&
          (scopeProjectRefs ?? []).some(
            (scope) => scope.host === project.host && scope.project === project.project,
          ))
      : role !== 'viewer' || scopeProjects.includes(project.project),
  )
  const [storedOrder, setOrder] = useUserPreferenceState<string[]>(PROJECT_ORDER_KEY, EMPTY)
  const [storedHidden, setHiddenList] = useUserPreferenceState<string[]>(HIDDEN_PROJECTS_KEY, EMPTY)
  const projects = orderProjects(visible, projectIdentity, stringList(storedOrder))
  const hidden = new Set(stringList(storedHidden))
  const identities = projects.map(projectIdentity)

  return {
    projects,
    isLoading: query.isLoading,
    isError: query.isError,
    isHidden: (identity) => hidden.has(identity),
    setHidden: (identity, hide) =>
      setHiddenList((current) => {
        const list = stringList(current).filter((item) => item !== identity)
        return hide ? [...list, identity] : list
      }),
    move: (dragged, target) => {
      if (dragged !== target) setOrder(moveProject(identities, dragged, target))
    },
    moveBy: (identity, delta) => {
      const target = identities[identities.indexOf(identity) + delta]
      if (target !== undefined && identities.includes(identity))
        setOrder(moveProject(identities, identity, target))
    },
  }
}
