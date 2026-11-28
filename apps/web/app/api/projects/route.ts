import { type NextRequest, NextResponse } from 'next/server'
import type { ProjectsResponse } from '@/lib/dto/projects'
import { readIdentityFromRequest } from '@/lib/server/auth/request-context'
import { aggregateCentralProjects } from '../../../lib/server/central/central-projects'
import { servesProjectsDirectly } from '../../../lib/server/central/direct-projects'
import { directCentralRuntime } from '../../../lib/server/central/direct-runtime'
import { getCentralFleet } from '../../../lib/server/central/fleet-runtime'
import { getRuntime } from '../../../lib/server/runtime'

export const dynamic = 'force-dynamic'

/** A directly served Project whose files are on this machine (no SSHFS or File Agent). */
function centralLocal(
  projects: Array<{ name: string; host?: string; access?: { kind: string }; storage?: string }>,
  ref: { host: string; project: string },
): boolean {
  const config = projects.find((p) => p.host === ref.host && p.name === ref.project)
  return (
    config !== undefined &&
    (!config.access || config.access.kind === 'filesystem') &&
    config.storage !== 'sshfs'
  )
}

export async function GET(req: NextRequest) {
  let centralMode = false
  try {
    const rt = await getRuntime()
    const { role, scopeProjects, scopeProjectRefs } = readIdentityFromRequest(req)
    centralMode = rt.config.central !== undefined
    if (centralMode) {
      if (
        role === 'anon' ||
        (role === 'viewer' && scopeProjectRefs.length === 0 && scopeProjects.size === 0)
      ) {
        return NextResponse.json(
          { error: { code: 'FORBIDDEN', message: 'Host-qualified viewer scope is required' } },
          { status: 403, headers: { 'cache-control': 'no-store' } },
        )
      }
      const inScope = (project: { host: string; project: string }) =>
        role !== 'viewer' ||
        scopeProjectRefs.some(
          (scope) => scope.host === project.host && scope.project === project.project,
        )
      // Directly served Projects are configured, not discovered: listing them
      // reads configuration only and touches no Project filesystem.
      const direct = servesProjectsDirectly(rt.config)
        ? directCentralRuntime(rt.config).registry.listProjects().filter(inScope)
        : []
      const remote =
        (rt.config.central?.hosts.length ?? 0) > 0 &&
        (role !== 'viewer' || scopeProjectRefs.length > 0)
          ? (
              await aggregateCentralProjects({
                registry: (await getCentralFleet()).registry,
                actor:
                  role === 'viewer'
                    ? { role: 'viewer', scopes: scopeProjectRefs }
                    : { role: 'owner' },
              })
            ).projects
          : []
      return NextResponse.json(
        {
          projects: [
            ...direct.map((project) => ({
              mode: 'central' as const,
              ...project,
              name: project.project,
              ...(centralLocal(rt.config.projects, project) ? { local: true } : {}),
            })),
            ...remote.map((project) => ({
              mode: 'central' as const,
              ...project,
              name: project.project,
            })),
            ...rt.config.projects
              .filter(
                (project) =>
                  project.host === undefined &&
                  (role !== 'viewer' || scopeProjects.has(project.name)),
              )
              .map((project) => ({
                mode: 'standalone' as const,
                host: null,
                project: project.name,
                name: project.name,
                root: project.root,
                exclude: project.exclude,
              })),
          ],
        } satisfies ProjectsResponse,
        { headers: { 'cache-control': 'no-store' } },
      )
    }

    const filtered =
      role === 'viewer'
        ? rt.config.projects.filter((p) => scopeProjects.has(p.name))
        : rt.config.projects
    return NextResponse.json({
      projects: filtered.map((p) => ({
        mode: 'standalone' as const,
        host: null,
        project: p.name,
        name: p.name,
        root: p.root,
        exclude: p.exclude,
      })),
    } satisfies ProjectsResponse)
  } catch (err) {
    return NextResponse.json(
      {
        error: {
          message: centralMode ? 'Central Project discovery failed' : (err as Error).message,
        },
      },
      { status: 500 },
    )
  }
}
