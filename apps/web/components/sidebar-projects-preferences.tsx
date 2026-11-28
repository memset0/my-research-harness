'use client'

// Settings → Preferences: the account's sidebar Projects. Drag a row (or use
// its up/down buttons) to reorder, and switch a Project out of the sidebar.
// Changes go through the same browser-first preferences as the sidebar, so the
// sidebar beside this page updates at once.

import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react'
import { useState } from 'react'
import { projectIdentity, useSidebarProjects } from '../lib/sidebar-project-preferences'
import { cn } from '../lib/utils'
import { Button } from './ui/button'
import { Switch } from './ui/switch'

export function SidebarProjectsPreferences() {
  const { projects, isLoading, isError, isHidden, setHidden, move, moveBy } = useSidebarProjects()
  const [dragging, setDragging] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const hiddenCount = projects.filter((project) => isHidden(projectIdentity(project))).length
  const reset = () => {
    setDragging(null)
    setDropTarget(null)
  }

  return (
    <section className="flex flex-col gap-2" data-slot="sidebar-projects-preferences">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xs font-medium">Sidebar projects</h2>
        <span className="text-xs text-muted-foreground">
          {projects.length} projects{hiddenCount > 0 ? ` · ${hiddenCount} hidden` : ''}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        Drag a project, or use its arrows, to set the sidebar order. Hidden projects stay reachable
        by URL and still show while you are on one of their pages.
      </p>
      {projects.length === 0 ? (
        <p className="rounded-md border px-3 py-2 text-xs text-muted-foreground">
          {isError
            ? 'Projects are unavailable'
            : isLoading
              ? 'Loading projects…'
              : 'No projects available'}
        </p>
      ) : (
        <ol className="divide-y rounded-md border" aria-label="Sidebar projects">
          {projects.map((project, index) => {
            const identity = projectIdentity(project)
            const shown = !isHidden(identity)
            const switchId = `sidebar-project-${index}`
            return (
              <li
                key={identity}
                data-project-identity={identity}
                draggable={projects.length > 1}
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = 'move'
                  event.dataTransfer.setData('text/plain', identity)
                  setDragging(identity)
                }}
                onDragEnter={() => setDropTarget(identity)}
                onDragOver={(event) => {
                  if (!dragging) return
                  event.preventDefault()
                  event.dataTransfer.dropEffect = 'move'
                }}
                onDrop={(event) => {
                  event.preventDefault()
                  if (dragging) move(dragging, identity)
                  reset()
                }}
                onDragEnd={reset}
                className={cn(
                  'flex items-center gap-2 px-2 py-1.5 text-xs',
                  dragging === identity && 'opacity-40',
                  dropTarget === identity && dragging !== identity && 'bg-accent',
                )}
              >
                <GripVertical
                  aria-hidden
                  className="size-3.5 shrink-0 cursor-grab text-muted-foreground"
                />
                <label
                  htmlFor={switchId}
                  className={cn('min-w-0 flex-1 truncate', !shown && 'text-muted-foreground')}
                >
                  <span className="font-medium">{project.name}</span>
                  {project.mode === 'central' && !project.local && (
                    <span className="ml-2 font-mono text-muted-foreground">{project.host}</span>
                  )}
                </label>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Move ${project.name} up`}
                  disabled={index === 0}
                  onClick={() => moveBy(identity, -1)}
                >
                  <ArrowUp />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Move ${project.name} down`}
                  disabled={index === projects.length - 1}
                  onClick={() => moveBy(identity, 1)}
                >
                  <ArrowDown />
                </Button>
                <Switch
                  id={switchId}
                  size="sm"
                  checked={shown}
                  aria-label={`Show ${project.name} in sidebar`}
                  onCheckedChange={(checked) => setHidden(identity, !checked)}
                />
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
