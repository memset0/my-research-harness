import { allocatableGpuIndices, formatIsoLocal, loadNodes, type NodeDefinition } from '@memon/core'
import {
  createHerdr,
  type HcResult,
  type Herdr,
  holdJob,
  type LaunchTemplate,
  launchTemplate,
  parseSnapshot,
  parseSteps,
  runCommand,
  SNAPSHOT_LINE,
  stepsToCancel,
  terminalName,
} from './herdr'
import { isIdle, type PoolNode, planGrants } from './planner'
import { gpuPoolDatabasePath, TicketStore } from './store'
import { PULL_SCRIPT, PUSH_SCRIPT, parsePull, parsePush } from './sync'
import type { GpuSnapshot, Ticket, TicketActor, TicketOwner, TicketRequest } from './types'

export type TicketErrorCode =
  | 'BAD_REQUEST'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'UNAVAILABLE'
  | 'OWNER_MISMATCH'

export class TicketError extends Error {
  constructor(
    readonly code: TicketErrorCode,
    message: string,
  ) {
    super(message)
  }
}

/** Task names: what follows the ticket id in a terminal name (`<id>-<task>`, ≤ 32). */
export const TASK_NAME = /^[a-z0-9][a-z0-9_-]{0,15}$/
/** The longest a single `wait` request blocks; callers repeat it. */
export const MAX_WAIT_S = 60
const WAIT_POLL_MS = 2_000

export interface TaskView {
  task: string
  address: string
  state: string
  exitCode: number | null
}

export const MIN_DURATION_S = 60
export const MAX_DURATION_S = 30 * 24 * 3600
const BASE_DELAY_MS = 15_000
const MAX_DELAY_MS = 5 * 60_000

export interface UnticketedUse {
  node: string
  gpu: number
  processes: number
  at: string
}

/** What the broker needs of a configured Project. */
export interface PoolProject {
  name: string
  host?: string
  /** The Project's own checkout on central's filesystem, when it has one. */
  localCheckout?: string
  gpuClusters?: Readonly<Record<string, { root: string; syncSubmodules?: false }>>
}

/** Git sync steps may run this long on a node. */
const SYNC_TIMEOUT_S = 600

export interface BrokerDeps {
  store: TicketStore
  herdr: Herdr
  nodes: () => Promise<NodeDefinition[]>
  /** Configured Projects; only those declaring `gpu_clusters` may hold tickets. */
  projects: () => Promise<PoolProject[]>
  /** Runs `git` on central (origin lookup, fast-forward of central's checkout). */
  localGit?: (args: string[]) => Promise<HcResult>
  now?: () => Date
  log?: (message: string) => void
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

/**
 * Why a granted ticket's node can no longer serve it, or null while it can: the node
 * left the registry, or its `available_until` has passed (its hold ended).
 */
export function nodeLostReason(
  ticket: Ticket,
  nodes: NodeDefinition[],
  nowMs: number,
): string | null {
  if (ticket.status !== 'GRANTED' || !ticket.node) return null
  const node = nodes.find((candidate) => candidate.id === ticket.node)
  if (!node) return `node ${ticket.node} is no longer registered`
  if (node.availableUntilMs <= nowMs)
    return `node ${ticket.node} stopped being available at ${node.availableUntil}`
  return null
}

export function parseTicketRequest(body: unknown): TicketRequest {
  const bad = (message: string) => new TicketError('BAD_REQUEST', message)
  if (!isRecord(body)) throw bad('request body must be a JSON object')
  const known = new Set(['project', 'gpus', 'whole_node', 'gpu_type', 'duration_s', 'label', 'run'])
  for (const key of Object.keys(body)) if (!known.has(key)) throw bad(`unknown field "${key}"`)
  const { project, gpus, whole_node, gpu_type, duration_s, label, run } = body
  if (typeof project !== 'string' || !/^[A-Za-z0-9._/-]{1,128}$/.test(project))
    throw bad('project must be a project name (letters, digits, . _ / -)')
  if (
    typeof duration_s !== 'number' ||
    !Number.isInteger(duration_s) ||
    duration_s < MIN_DURATION_S ||
    duration_s > MAX_DURATION_S
  )
    throw bad(`duration_s must be an integer between ${MIN_DURATION_S} and ${MAX_DURATION_S}`)
  const whole = whole_node === true
  if (whole_node !== undefined && typeof whole_node !== 'boolean')
    throw bad('whole_node must be a boolean')
  if (whole === (gpus !== undefined)) throw bad('name exactly one of gpus or whole_node')
  if (
    gpus !== undefined &&
    (typeof gpus !== 'number' || !Number.isInteger(gpus) || gpus < 1 || gpus > 64)
  )
    throw bad('gpus must be an integer between 1 and 64')
  if (
    gpu_type !== undefined &&
    (typeof gpu_type !== 'string' || !/^[A-Za-z0-9._-]{1,32}$/.test(gpu_type))
  )
    throw bad('gpu_type must be a short name such as H200')
  if (label !== undefined && (typeof label !== 'string' || label.length === 0 || label.length > 64))
    throw bad('label must be 1–64 characters')
  if (run !== undefined && (typeof run !== 'string' || run.trim() === '' || run.length > 8192))
    throw bad('run must be a non-empty shell line')
  return {
    project,
    durationS: duration_s,
    ...(whole ? { wholeNode: true } : { gpus: gpus as number }),
    ...(gpu_type !== undefined ? { gpuType: gpu_type as string } : {}),
    ...(label !== undefined ? { label: label as string } : {}),
    ...(run !== undefined ? { run: run as string } : {}),
  }
}

export class TicketBroker {
  unticketed: UnticketedUse[] = []
  lastTick: { at: string; error: string | null } | null = null
  private chain: Promise<void> = Promise.resolve()
  /** Background pulls started by grants; tests wait on them. */
  private readonly syncs = new Set<Promise<void>>()
  private timer: NodeJS.Timeout | null = null
  private delay = BASE_DELAY_MS
  private readonly now: () => Date
  private readonly log: (message: string) => void

  constructor(private readonly deps: BrokerDeps) {
    this.now = deps.now ?? (() => new Date())
    this.log = deps.log ?? ((message) => console.warn(`[gpu-pool] ${message}`))
  }

  /** The configured Project a ticket names: by name, or as `host/name`. */
  async project(name: string): Promise<PoolProject | null> {
    const projects = await this.deps.projects()
    return (
      projects.find((p) => p.name === name) ??
      projects.find((p) => p.host !== undefined && `${p.host}/${p.name}` === name) ??
      null
    )
  }

  async request(body: unknown, owner: TicketOwner | null = null): Promise<Ticket> {
    const parsed = parseTicketRequest(body)
    const project = await this.project(parsed.project)
    if (!project)
      throw new TicketError('BAD_REQUEST', `project ${parsed.project} is not configured`)
    if (!project.gpuClusters || Object.keys(project.gpuClusters).length === 0)
      throw new TicketError(
        'BAD_REQUEST',
        `project ${parsed.project} declares no gpu_clusters in central's config.yml, so it cannot use GPU tickets`,
      )
    const ticket = await this.deps.store.create(parsed, this.now(), owner)
    this.kick()
    return ticket
  }

  list(): Promise<Ticket[]> {
    return this.deps.store.list()
  }

  dirty() {
    return this.deps.store.dirty()
  }

  ticketTerminals() {
    return this.deps.herdr.ticketTerminals()
  }

  async get(id: string): Promise<Ticket> {
    const ticket = await this.deps.store.get(id)
    if (!ticket) throw new TicketError('NOT_FOUND', `ticket ${id} does not exist`)
    return ticket
  }

  /**
   * The ticket if `actor` may act on it: its owner, or the super admin with
   * `force`. Anyone else is told the ticket does not exist. `null` is central
   * itself (expiry, tests).
   */
  async authorize(id: string, actor: TicketActor | null, force = false): Promise<Ticket> {
    const ticket = await this.get(id)
    if (actor === null || (ticket.owner && ticket.owner.accountId === actor.accountId))
      return ticket
    if (!actor.superAdmin) throw new TicketError('NOT_FOUND', `ticket ${id} does not exist`)
    if (!force)
      throw new TicketError(
        'OWNER_MISMATCH',
        `ticket ${id} belongs to ${ticket.owner?.username ?? 'no account'}; pass --force to act on it`,
      )
    return ticket
  }

  /** Record a forced action on someone else's ticket. */
  private async noteForced(ticket: Ticket, actor: TicketActor | null, action: string) {
    if (!actor || (ticket.owner && ticket.owner.accountId === actor.accountId)) return
    await this.deps.store.patch(ticket.id, {
      forced: `${action} by ${actor.username} at ${formatIsoLocal(this.now())}`,
    })
  }

  /** A granted ticket the actor may use, with its launch template. */
  async usable(
    id: string,
    actor: TicketActor | null,
    force = false,
    action = 'used',
  ): Promise<{ ticket: Ticket; template: LaunchTemplate }> {
    const ticket = await this.authorize(id, actor, force)
    if (ticket.status !== 'GRANTED')
      throw new TicketError('CONFLICT', `ticket ${id} is ${ticket.status}, not GRANTED`)
    await this.noteForced(ticket, actor, action)
    return { ticket, template: launchTemplate(ticket, await this.node(ticket)) }
  }

  /** `hc exec` arguments for a one-shot command on the ticket's GPUs. */
  async execPlan(
    id: string,
    actor: TicketActor | null,
    options: { command: string; timeoutS: number; stdin: boolean; force?: boolean },
  ): Promise<string[]> {
    const { template } = await this.usable(id, actor, options.force, 'exec')
    return [
      'exec',
      ...(options.stdin ? ['-i'] : []),
      '--on',
      template.machine,
      '--timeout',
      String(options.timeoutS),
      '--',
      ...template.exec,
      'bash',
      '-c',
      options.command,
    ]
  }

  async startNamedTask(
    id: string,
    actor: TicketActor | null,
    options: { name?: string; command: string; force?: boolean },
  ): Promise<TaskView> {
    const task = options.name ?? `task-${this.now().getTime().toString(36)}`
    if (!TASK_NAME.test(task))
      throw new TicketError('BAD_REQUEST', 'task names are 1–16 of a-z 0-9 _ - (starting a-z0-9)')
    const { ticket } = await this.usable(id, actor, options.force, `task ${task}`)
    if (
      (await this.taskViews(ticket.id)).some((view) => view.task === task && view.state === 'live')
    )
      throw new TicketError('CONFLICT', `task ${task} is already running`)
    const address = await this.startTask(ticket, task, options.command)
    return { task, address, state: 'live', exitCode: null }
  }

  async tasks(id: string, actor: TicketActor | null, force = false): Promise<TaskView[]> {
    const ticket = await this.authorize(id, actor, force)
    return this.taskViews(ticket.id)
  }

  async taskLogs(
    id: string,
    actor: TicketActor | null,
    task: string,
    lines: number,
    force = false,
  ): Promise<string> {
    const view = await this.task(await this.authorize(id, actor, force), task)
    return this.deps.herdr.read(view.address, Math.max(0, Math.min(lines, 100_000)))
  }

  /** Wait up to `timeoutS` (≤ MAX_WAIT_S) for a task to stop; returns its latest view. */
  async waitTask(
    id: string,
    actor: TicketActor | null,
    task: string,
    timeoutS: number,
    force = false,
  ): Promise<TaskView> {
    const ticket = await this.authorize(id, actor, force)
    const deadline = Date.now() + Math.max(0, Math.min(timeoutS, MAX_WAIT_S)) * 1000
    for (;;) {
      const view = await this.task(ticket, task)
      if (view.state !== 'live' || Date.now() >= deadline) return view
      await new Promise((resolve) => setTimeout(resolve, WAIT_POLL_MS))
    }
  }

  async killTask(
    id: string,
    actor: TicketActor | null,
    task: string,
    force = false,
  ): Promise<TaskView> {
    const ticket = await this.authorize(id, actor, force)
    const view = await this.task(ticket, task)
    await this.noteForced(ticket, actor, `kill ${task}`)
    if (view.state === 'live') await this.deps.herdr.kill(view.address)
    return this.task(ticket, task)
  }

  /** Wait for every background pull started so far. */
  async settled(): Promise<void> {
    while (this.syncs.size > 0) await Promise.all([...this.syncs])
  }

  /** Pull again on the holder's request; on success start a held command once unless `start` is false. */
  async sync(
    id: string,
    actor: TicketActor | null,
    options: { start: boolean; force?: boolean },
  ): Promise<Ticket> {
    await this.usable(id, actor, options.force, 'sync')
    await this.pullTicket(id, options.start)
    return this.get(id)
  }

  /** The Project and cluster checkout a granted ticket syncs, or the reason there is none. */
  private async checkout(
    ticket: Ticket,
  ): Promise<
    { project: PoolProject; node: NodeDefinition; root: string; syncSubmodules: boolean } | string
  > {
    const project = await this.project(ticket.project)
    if (!project?.gpuClusters) return `project ${ticket.project} declares no gpu_clusters`
    const node = await this.node(ticket)
    const checkout = node.cluster ? project.gpuClusters[node.cluster] : undefined
    if (!checkout)
      return `project ${ticket.project} has no checkout on cluster ${node.cluster ?? '(none)'}`
    return { project, node, root: checkout.root, syncSubmodules: checkout.syncSubmodules !== false }
  }

  private async pullTicket(id: string, start: boolean): Promise<void> {
    const ticket = await this.get(id)
    if (ticket.status !== 'GRANTED') return
    const target = await this.checkout(ticket).catch((err: Error) => err.message)
    if (typeof target === 'string') {
      await this.deps.store.patch(id, { syncState: 'PULL_FAILED', syncOutput: target })
      return
    }
    await this.deps.store.patch(id, { syncState: 'PULLING', syncOutput: null })
    const origin = target.project.localCheckout
      ? (
          await this.git(['-C', target.project.localCheckout, 'remote', 'get-url', 'origin'])
        ).stdout.trim()
      : ''
    const result = parsePull(
      await this.deps.herdr.exec(
        target.node.id,
        [
          'bash',
          '-c',
          PULL_SCRIPT,
          'memon-sync',
          target.root,
          origin,
          target.syncSubmodules ? '1' : '0',
        ],
        SYNC_TIMEOUT_S,
      ),
    )
    await this.deps.store.patch(id, {
      syncState: result.ok ? 'READY' : 'PULL_FAILED',
      syncCommit: result.commit,
      syncOutput: result.output || null,
    })
    if (!result.ok || !start) return
    const current = await this.get(id)
    if (current.status !== 'GRANTED' || !current.run) return
    if (!(await this.deps.store.claimRunStart(id, this.now()))) return
    try {
      await this.startTask(current, 'main', current.run)
    } catch (err) {
      await this.deps.store.note(id, `start command failed: ${(err as Error).message}`)
    }
  }

  /** After reclaim: commit and push the Run directories that record this ticket. */
  private async pushTicket(ticket: Ticket): Promise<void> {
    const target = await this.checkout(ticket).catch(() => null)
    if (!target || typeof target === 'string') return
    await this.deps.store.patch(ticket.id, { pushState: 'PUSHING' })
    const result = parsePush(
      await this.deps.herdr.exec(
        target.node.id,
        ['bash', '-c', PUSH_SCRIPT, 'memon-push', target.root, ticket.id],
        SYNC_TIMEOUT_S,
      ),
    )
    let output = result.output
    if (result.state === 'PUSHED' && target.project.localCheckout) {
      const ff = await this.git(['-C', target.project.localCheckout, 'pull', '--ff-only'])
      output = `${output}\n[central] ${
        ff.code === 0
          ? 'fast-forwarded its checkout'
          : `fast-forward failed: ${ff.stderr.trim() || ff.stdout.trim()}`
      }`.trim()
    }
    await this.deps.store.patch(ticket.id, {
      pushState: result.state,
      pushCommit: result.commit,
      pushOutput: output || null,
      unrecordedRuns: result.unrecorded,
    })
  }

  private git(args: string[]): Promise<HcResult> {
    return (
      this.deps.localGit?.(args) ?? Promise.resolve({ code: 127, stdout: '', stderr: 'no git' })
    )
  }

  /** The terminal to attach to: a task, or a new login shell on the ticket's GPUs. */
  async attachTarget(
    id: string,
    actor: TicketActor | null,
    task: string | null,
    force = false,
  ): Promise<{ address: string; task: string }> {
    const { ticket, template } = await this.usable(id, actor, force, 'attach')
    if (task) return { address: (await this.task(ticket, task)).address, task }
    const shell = `sh-${this.now().getTime().toString(36).slice(-6)}`
    const address = await this.deps.herdr.runBackground(
      template.machine,
      [...template.exec, 'bash', '-l'],
      { name: terminalName(ticket.id, shell), labels: { ticket: ticket.id, task: shell } },
    )
    return { address, task: shell }
  }

  private async taskViews(ticketId: string): Promise<TaskView[]> {
    const prefix = `${ticketId.toLowerCase()}-`
    return (await this.deps.herdr.terminals(ticketId)).flatMap((terminal) =>
      terminal.name?.startsWith(prefix)
        ? [
            {
              task: terminal.name.slice(prefix.length),
              address: terminal.address,
              state: terminal.state,
              exitCode: terminal.exitCode,
            },
          ]
        : [],
    )
  }

  private async task(ticket: Ticket, task: string): Promise<TaskView> {
    const views = (await this.taskViews(ticket.id)).filter((view) => view.task === task)
    const view = views.find((candidate) => candidate.state === 'live') ?? views.at(-1)
    if (!view) throw new TicketError('NOT_FOUND', `ticket ${ticket.id} has no task "${task}"`)
    return view
  }

  async template(id: string): Promise<LaunchTemplate> {
    const ticket = await this.get(id)
    if (ticket.status !== 'GRANTED')
      throw new TicketError('CONFLICT', `ticket ${id} is ${ticket.status}, not GRANTED`)
    return launchTemplate(ticket, await this.node(ticket))
  }

  /** Runs one serialized operation after any in-flight tick or release. */
  private serial<T>(work: () => Promise<T>): Promise<T> {
    const result = this.chain.then(work)
    this.chain = result.then(
      () => undefined,
      () => undefined,
    )
    return result
  }

  release(id: string, actor: TicketActor | null = null, force = false): Promise<Ticket> {
    return this.serial(async () => {
      const ticket = await this.authorize(id, actor, force)
      await this.noteForced(ticket, actor, 'release')
      if (ticket.status === 'QUEUED') return this.deps.store.finish(id, 'RELEASED', this.now())
      if (ticket.status !== 'GRANTED')
        throw new TicketError('CONFLICT', `ticket ${id} is already ${ticket.status}`)
      const lost = nodeLostReason(ticket, await this.deps.nodes(), this.now().getTime())
      if (lost) {
        const done = await this.lose(ticket, lost)
        this.kick()
        return done
      }
      try {
        await this.reclaim(ticket)
      } catch (err) {
        await this.deps.store.note(id, `release pending: ${(err as Error).message}`)
        throw new TicketError('UNAVAILABLE', `could not reclaim ${id}: ${(err as Error).message}`)
      }
      await this.pushTicket(ticket)
      const done = await this.deps.store.finish(id, 'RELEASED', this.now())
      this.kick()
      return done
    })
  }

  tick(): Promise<void> {
    return this.serial(() => this.tickOnce())
  }

  start(): void {
    if (this.timer) return
    const loop = async () => {
      try {
        await this.tick()
        this.delay = BASE_DELAY_MS
      } catch (err) {
        this.delay = Math.min(this.delay * 2, MAX_DELAY_MS)
        this.log(`tick failed: ${(err as Error).message}`)
      }
      this.timer = setTimeout(loop, this.delay)
      this.timer.unref?.()
    }
    this.timer = setTimeout(loop, 0)
    this.timer.unref?.()
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }

  /** Run a tick soon without waiting for the next scheduled one. */
  private kick(): void {
    void this.tick().catch((err) => this.log(`tick failed: ${(err as Error).message}`))
  }

  private async node(ticket: Ticket): Promise<NodeDefinition> {
    const node = (await this.deps.nodes()).find((candidate) => candidate.id === ticket.node)
    if (!node) throw new TicketError('UNAVAILABLE', `node ${ticket.node} is no longer registered`)
    return node
  }

  private async snapshot(machine: string): Promise<GpuSnapshot[]> {
    const result = await this.deps.herdr.exec(machine, ['bash', '-c', SNAPSHOT_LINE], 60)
    if (result.code !== 0)
      throw new Error(`snapshot exited ${result.code}: ${result.stderr.trim()}`)
    return parseSnapshot(result.stdout)
  }

  /** Ends a ticket whose node is gone: nothing there can be reclaimed or pushed. */
  private async lose(ticket: Ticket, reason: string): Promise<Ticket> {
    if (ticket.syncState !== null)
      await this.deps.store.patch(ticket.id, {
        pushState: 'PUSH_FAILED',
        pushOutput: `${reason}: the Run directories that record this ticket were not pushed`,
      })
    this.log(`${ticket.id} lost: ${reason}`)
    return this.deps.store.finish(ticket.id, 'LOST', this.now(), reason)
  }

  private async reclaim(ticket: Ticket): Promise<void> {
    const node = await this.node(ticket)
    const machines = await this.deps.herdr.machines()
    if (!machines.some((m) => m.name === node.id && m.state === 'connected'))
      throw new Error(`herdr machine ${node.id} is not connected`)
    const hold = holdJob(node.enter)
    if (hold) {
      const listing = await this.deps.herdr.exec(node.id, ['scontrol', 'show', 'step', hold], 60)
      if (listing.code !== 0) throw new Error(`step listing failed: ${listing.stderr.trim()}`)
      const ids = stepsToCancel(parseSteps(listing.stdout), hold, ticket.id)
      if (ids.length > 0) {
        const cancel = await this.deps.herdr.exec(node.id, ['scancel', ...ids], 60)
        if (cancel.code !== 0) throw new Error(`scancel failed: ${cancel.stderr.trim()}`)
      }
    }
    for (const terminal of await this.deps.herdr.terminals(ticket.id))
      if (terminal.state === 'live') await this.deps.herdr.kill(terminal.address)
    for (const terminal of await this.deps.herdr.terminals(ticket.id))
      await this.deps.herdr.remove(terminal.address)
    const snapshot = await this.snapshot(node.id)
    for (const index of ticket.grantedGpus) {
      const gpu = snapshot.find((candidate) => candidate.index === index)
      if (!gpu || !isIdle(gpu))
        await this.deps.store.markDirty(node.id, index, `still busy after ${ticket.id}`, this.now())
    }
  }

  async startTask(ticket: Ticket, task: string, line: string): Promise<string> {
    const template = launchTemplate(ticket, await this.node(ticket))
    return this.deps.herdr.runBackground(template.machine, [...template.run, 'bash', '-c', line], {
      name: terminalName(ticket.id, task),
      labels: { ticket: ticket.id, task },
    })
  }

  private async tickOnce(): Promise<void> {
    const now = this.now()
    const store = this.deps.store
    const open = await store.list(['QUEUED', 'GRANTED'])
    if (open.length === 0 && (await store.dirty()).length === 0) {
      this.unticketed = []
      this.lastTick = { at: formatIsoLocal(now), error: null }
      return
    }
    const connected = new Set(
      (await this.deps.herdr.machines()).filter((m) => m.state === 'connected').map((m) => m.name),
    )

    const nodes = await this.deps.nodes()
    for (const ticket of await store.list(['GRANTED'])) {
      const lost = nodeLostReason(ticket, nodes, now.getTime())
      if (lost) await this.lose(ticket, lost)
    }

    for (const ticket of await store.list(['GRANTED'])) {
      if ((ticket.expiresAtMs ?? Number.POSITIVE_INFINITY) > now.getTime()) continue
      try {
        await this.reclaim(ticket)
      } catch (err) {
        await store.note(ticket.id, `expiry reclaim pending: ${(err as Error).message}`)
        if ((await this.checkout(ticket).catch(() => null)) !== null)
          await store.patch(ticket.id, {
            pushState: 'PUSH_FAILED',
            pushOutput: `node unreachable; the push is retried with the expiry reclaim: ${(err as Error).message}`,
          })
        continue
      }
      await this.pushTicket(ticket)
      await store.finish(ticket.id, 'EXPIRED', now)
    }

    const snapshots = new Map<string, GpuSnapshot[] | null>()
    for (const node of nodes) {
      if (node.availableUntilMs <= now.getTime() || !connected.has(node.id)) {
        snapshots.set(node.id, null)
        continue
      }
      try {
        snapshots.set(node.id, await this.snapshot(node.id))
      } catch (err) {
        snapshots.set(node.id, null)
        this.log(`snapshot of ${node.id} failed: ${(err as Error).message}`)
      }
    }

    for (const dirty of await store.dirty()) {
      const gpu = snapshots.get(dirty.node)?.find((candidate) => candidate.index === dirty.gpu)
      if (gpu && isIdle(gpu)) await store.clearDirty(dirty.node, dirty.gpu)
    }

    const granted = await store.list(['GRANTED'])
    const held = new Map<string, Set<number>>()
    for (const ticket of granted) {
      if (!ticket.node) continue
      const set = held.get(ticket.node) ?? new Set<number>()
      for (const gpu of ticket.grantedGpus) set.add(gpu)
      held.set(ticket.node, set)
    }

    const pool: PoolNode[] = nodes.map((node) => ({
      id: node.id,
      cluster: node.cluster ?? null,
      gpuType: node.gpuType ?? null,
      allocation: node.allocation,
      allocatable: allocatableGpuIndices(node) ?? [],
      availableUntilMs: node.availableUntilMs,
      snapshot: snapshots.get(node.id) ?? null,
    }))

    const at = formatIsoLocal(this.now())
    this.unticketed = []
    for (const node of pool) {
      for (const gpu of node.snapshot ?? []) {
        if (!node.allocatable.includes(gpu.index) || gpu.processes === 0) continue
        if (held.get(node.id)?.has(gpu.index)) continue
        this.unticketed.push({ node: node.id, gpu: gpu.index, processes: gpu.processes, at })
      }
    }

    const projects = await this.deps.projects()
    const clustersOf = (ticket: Ticket) => {
      const project =
        projects.find((p) => p.name === ticket.project) ??
        projects.find((p) => p.host !== undefined && `${p.host}/${p.name}` === ticket.project)
      return new Set(Object.keys(project?.gpuClusters ?? {}))
    }
    const plan = planGrants({
      clustersOf,
      queue: await store.list(['QUEUED']),
      nodes: pool,
      held,
      dirty: new Set((await store.dirty()).map((d) => `${d.node}:${d.gpu}`)),
      nowMs: now.getTime(),
    })
    for (const failure of plan.failures)
      await store.finish(failure.id, 'FAILED', now, failure.reason)
    for (const grant of plan.grants) {
      const ticket = await store.grant(grant.id, grant.node, grant.gpus, now)
      // Pull outside the serialized tick so a slow clone never holds up the pool.
      const sync = this.pullTicket(ticket.id, true)
        .catch((err: Error) => this.log(`sync of ${ticket.id} failed: ${err.message}`))
        .finally(() => this.syncs.delete(sync))
      this.syncs.add(sync)
    }
    this.lastTick = { at: formatIsoLocal(this.now()), error: null }
  }
}

const KEY = Symbol.for('memon.gpuPool.broker')
type Holder = { [KEY]?: Map<string, TicketBroker> }

/** One broker per config directory per process; server.ts and Next bundles share it. */
export function getTicketBroker(configPath: string): TicketBroker {
  const holder = globalThis as Holder
  holder[KEY] ??= new Map()
  const path = gpuPoolDatabasePath(configPath)
  let broker = holder[KEY].get(path)
  if (!broker) {
    broker = new TicketBroker({
      store: new TicketStore(path),
      herdr: createHerdr(),
      nodes: () => loadNodes(),
      projects: async () => {
        const { getRuntime } = await import('../runtime')
        return (await getRuntime()).config.projects.map((project) => ({
          name: project.name,
          ...(project.host ? { host: project.host } : {}),
          // Central's own checkout: a plain local root, not a mount or an agent.
          ...(project.root &&
          project.storage !== 'sshfs' &&
          (project.access === undefined || project.access.kind === 'filesystem')
            ? { localCheckout: project.root }
            : {}),
          ...(project.gpuClusters ? { gpuClusters: project.gpuClusters } : {}),
        }))
      },
      localGit: (args) => runCommand('git', args, { GIT_TERMINAL_PROMPT: '0' }),
    })
    holder[KEY].set(path, broker)
  }
  return broker
}
