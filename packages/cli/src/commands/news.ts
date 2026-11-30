// `memon news`: memon central's cluster announcements. Plain `memon news`
// prints what is new since this credential last ran it and then marks it seen;
// each API token keeps its own place. The super admin posts with
// `memon news post`. Central only (see lib/central-client.ts).

import type { Command } from 'commander'
import { type CentralClientDeps, centralRequest } from '../lib/central-client.js'
import { emitErrorAndExit } from '../lib/emit-error.js'
import { EXIT } from '../lib/exit-codes.js'

export interface NewsDeps extends CentralClientDeps {
  out: (text: string) => void
  isTty: boolean
  readStdin: () => Promise<string>
}

interface Announcement {
  id: number
  title: string
  body: string
  kind: string
  author: string
  created_at: string
  updated_at: string | null
}

const KINDS = ['maintenance', 'incident', 'release', 'notice']
const MAX_BODY_BYTES = 8 * 1024

function defaultDeps(): NewsDeps {
  return {
    fetch,
    env: process.env,
    out: (text) => process.stdout.write(text),
    isTty: process.stdin.isTTY === true,
    readStdin: async () => {
      const chunks: Buffer[] = []
      let size = 0
      for await (const chunk of process.stdin) {
        size += (chunk as Buffer).length
        if (size > MAX_BODY_BYTES)
          emitErrorAndExit('BAD_REQUEST', 'an announcement body is limited to 8 KiB')
        chunks.push(chunk as Buffer)
      }
      return Buffer.concat(chunks).toString('utf8')
    },
  }
}

export function formatAnnouncement(item: Announcement): string {
  const edited = item.updated_at ? ` (edited ${item.updated_at})` : ''
  const body = item.body.trim()
  return `#${item.id} ${item.created_at} [${item.kind}] ${item.title} — ${item.author}${edited}\n${
    body ? `${body.replace(/^(?=.)/gm, '  ')}\n` : ''
  }`
}

function checkId(id: string | undefined): number {
  if (!id || !/^[0-9]{1,12}$/.test(id) || Number(id) < 1)
    emitErrorAndExit('BAD_REQUEST', `"${id ?? ''}" is not an announcement id`)
  return Number(id)
}

function checkKind(kind: unknown): string {
  if (typeof kind !== 'string' || !KINDS.includes(kind))
    emitErrorAndExit('BAD_REQUEST', `--kind must be one of ${KINDS.join(', ')}`)
  return kind
}

function checkLimit(limit: unknown): number | undefined {
  if (limit === undefined) return undefined
  if (typeof limit !== 'string' || !/^[0-9]{1,4}$/.test(limit) || Number(limit) < 1)
    emitErrorAndExit('BAD_REQUEST', '--limit must be a positive integer')
  return Number(limit)
}

export async function runNews(
  action: string,
  args: string[],
  opts: Record<string, unknown>,
  deps: NewsDeps = defaultDeps(),
): Promise<number> {
  const json = opts.json === true || opts.format === 'json'
  const show = (items: Announcement[], empty: string) => {
    if (json) deps.out(`${JSON.stringify({ announcements: items })}\n`)
    else if (items.length === 0) deps.out(`${empty}\n`)
    else deps.out(items.map(formatAnnouncement).join('\n'))
  }
  switch (action) {
    case 'read': {
      if (opts.all === true || opts.since !== undefined) {
        const query = new URLSearchParams()
        if (typeof opts.since === 'string') {
          if (Number.isNaN(Date.parse(opts.since)))
            emitErrorAndExit('BAD_REQUEST', '--since must be an ISO 8601 time')
          query.set('since', opts.since)
        }
        const limit = checkLimit(opts.limit)
        if (limit !== undefined) query.set('limit', String(limit))
        const suffix = query.size > 0 ? `?${query}` : ''
        const page = (await centralRequest(deps, 'GET', `/api/announcements${suffix}`)) as {
          announcements: Announcement[]
        }
        show(page.announcements, 'No announcements.')
        return EXIT.SUCCESS
      }
      const unread = (await centralRequest(deps, 'GET', '/api/announcements/unread')) as {
        announcements: Announcement[]
      }
      show(unread.announcements, 'No new announcements.')
      const last = unread.announcements.at(-1)
      if (last && opts.peek !== true)
        await centralRequest(deps, 'POST', '/api/announcements/seen', { through: last.id })
      return EXIT.SUCCESS
    }
    case 'post': {
      if (typeof opts.title !== 'string') emitErrorAndExit('BAD_REQUEST', '--title is required')
      const body = deps.isTty ? '' : await deps.readStdin()
      const created = (await centralRequest(deps, 'POST', '/api/announcements', {
        title: opts.title,
        kind: checkKind(opts.kind),
        body,
      })) as { announcement: Announcement }
      deps.out(json ? `${JSON.stringify(created)}\n` : `posted #${created.announcement.id}\n`)
      return EXIT.SUCCESS
    }
    case 'edit': {
      const id = checkId(args[0])
      const patch: Record<string, unknown> = {}
      if (typeof opts.title === 'string') patch.title = opts.title
      if (opts.kind !== undefined) patch.kind = checkKind(opts.kind)
      if (!deps.isTty) {
        const body = await deps.readStdin()
        if (body.length > 0) patch.body = body
      }
      if (Object.keys(patch).length === 0)
        emitErrorAndExit('BAD_REQUEST', 'give --title, --kind or a new body on standard input')
      const edited = (await centralRequest(deps, 'PATCH', `/api/announcements/${id}`, patch)) as {
        announcement: Announcement
      }
      deps.out(json ? `${JSON.stringify(edited)}\n` : `edited #${edited.announcement.id}\n`)
      return EXIT.SUCCESS
    }
    case 'delete': {
      const id = checkId(args[0])
      await centralRequest(deps, 'DELETE', `/api/announcements/${id}`)
      deps.out(json ? `${JSON.stringify({ deleted: id })}\n` : `deleted #${id}\n`)
      return EXIT.SUCCESS
    }
    default:
      emitErrorAndExit('BAD_REQUEST', `unknown news action ${action}`)
  }
}

export function registerNewsCommands(program: Command): void {
  const act =
    (action: string) =>
    async (...input: unknown[]) => {
      const command = input[input.length - 1] as Command
      const args = input.slice(0, -2).filter((value) => typeof value === 'string') as string[]
      // `--json` is accepted before or after the subcommand name. The root
      // `--format` defaults to json for every command, so only an explicit
      // `--format json` selects JSON here; plain `memon news` prints text.
      let root = command
      while (root.parent) root = root.parent
      const { format: _format, ...opts } = command.optsWithGlobals() as Record<string, unknown>
      if (root.getOptionValueSource('format') === 'cli') opts.format = root.opts().format
      process.exitCode = await runNews(action, args, opts)
    }
  const news = program
    .command('news')
    .description(
      'cluster announcements from memon central: prints what is new since this credential last looked, then marks it seen',
    )
    .option('--peek', 'print what is new without marking it seen')
    .option('--all', 'list every announcement, newest first (marks nothing seen)')
    .option('--since <time>', 'list announcements created after an ISO 8601 time')
    .option('--limit <n>', 'with --all or --since: at most n announcements')
    .option('--json', 'print JSON')
    .addHelpText(
      'after',
      `
Announcements are the super admin's notices about the GPU clusters (restarts,
incidents, releases). Run \`memon news\` before ticket work. Each API token keeps
its own place; a new login starts at the present. Needs cluster access.`,
    )
    .action(act('read'))
  news
    .command('post')
    .description('super admin: post an announcement; the Markdown body is read from stdin')
    .requiredOption('--title <text>', 'one line, at most 120 characters')
    .requiredOption('--kind <kind>', KINDS.join(' | '))
    .option('--json', 'print JSON')
    .action(act('post'))
  news
    .command('edit')
    .argument('<id>')
    .description('super admin: edit an announcement; a piped body replaces the old one')
    .option('--title <text>', 'new title')
    .option('--kind <kind>', KINDS.join(' | '))
    .option('--json', 'print JSON')
    .action(act('edit'))
  news
    .command('delete')
    .argument('<id>')
    .description('super admin: delete an announcement for every reader')
    .option('--json', 'print JSON')
    .action(act('delete'))
}
