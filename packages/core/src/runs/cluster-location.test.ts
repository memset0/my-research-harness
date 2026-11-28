import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { FileAccessError } from '@memon/file-protocol'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { projectFs } from '../project-file-store/fs-facade.js'
import type { ProjectConfig } from '../types.js'
import {
  clusterFailure,
  locateRunFile,
  RunClusterError,
  runDirectoryOf,
  withClusterCheckout,
} from './cluster-location.js'

const RUN = 'logs/E0001/V0001/r1'
let local: string
let remote: string
let project: ProjectConfig

async function put(root: string, path: string, content: string) {
  await fs.mkdir(dirname(join(root, path)), { recursive: true })
  await fs.writeFile(join(root, path), content)
}
const record = (resources: unknown[]) => JSON.stringify({ id: 'r1', status: 'FINISHED', resources })
const options = {
  clusterRoot: (_: ProjectConfig, cluster: string) =>
    cluster === 'cluster-a' ? remote : undefined,
}

beforeEach(async () => {
  local = await fs.mkdtemp(join(tmpdir(), 'memon-run-local-'))
  remote = await fs.mkdtemp(join(tmpdir(), 'memon-run-cluster-'))
  project = { name: 'project-a', root: local } as ProjectConfig
  await put(
    local,
    `${RUN}/run.json`,
    record([{ ticket: 'tk_a', cluster: 'cluster-a', node: 'n1' }]),
  )
  await put(local, `${RUN}/result.csv`, 'path,stat,value\n')
  await put(remote, `${RUN}/logs/train.log`, 'epoch 1\n')
})
afterEach(async () => {
  await fs.rm(local, { recursive: true, force: true })
  await fs.rm(remote, { recursive: true, force: true })
})

describe('Run file location', () => {
  it('finds the Run directory by its local run.json, never under docs', async () => {
    expect(await runDirectoryOf(project, `${RUN}/logs/train.log`)).toBe(RUN)
    expect(await runDirectoryOf(project, RUN)).toBe(RUN)
    await put(local, 'docs/x/run.json', '{}')
    expect(await runDirectoryOf(project, 'docs/x/a.log')).toBeUndefined()
  })

  it('reads tracked files locally and untracked ones from the cluster', async () => {
    expect(await locateRunFile(project, `${RUN}/result.csv`, options)).toEqual({
      kind: 'local',
      path: join(local, RUN, 'result.csv'),
    })
    const located = await locateRunFile(project, `${RUN}/logs/train.log`, options)
    expect(located).toMatchObject({
      kind: 'cluster',
      path: join(remote, RUN, 'logs/train.log'),
      run: { cluster: 'cluster-a', runDirectory: RUN, root: remote },
    })
    if (located.kind !== 'cluster') throw new Error('expected cluster')
    const text = await withClusterCheckout(located.run, () =>
      projectFs.readFile(located.path, 'utf8'),
    )
    expect(text).toBe('epoch 1\n')
  })

  it('stays local for a Run without resources or outside any Run', async () => {
    await put(local, `${RUN}/run.json`, record([]))
    expect((await locateRunFile(project, `${RUN}/logs/train.log`, options)).kind).toBe('local')
    expect((await locateRunFile(project, 'src/missing.py', options)).kind).toBe('local')
  })

  it('names the cluster when it has no File Agent, and refuses several clusters', async () => {
    await put(
      local,
      `${RUN}/run.json`,
      record([{ ticket: 'tk_a', cluster: 'cluster-b', node: 'n1' }]),
    )
    const missing = await locateRunFile(project, `${RUN}/x.log`, options).catch((e: unknown) => e)
    expect(missing).toBeInstanceOf(RunClusterError)
    expect(missing).toMatchObject({ code: 'RESOURCE_NOT_FOUND', cluster: 'cluster-b' })
    await put(
      local,
      `${RUN}/run.json`,
      record([
        { ticket: 'tk_a', cluster: 'cluster-a', node: 'n1' },
        { ticket: 'tk_b', cluster: 'cluster-b', node: 'n2' },
      ]),
    )
    const conflict = await locateRunFile(project, `${RUN}/x.log`, options).catch((e: unknown) => e)
    expect(conflict).toMatchObject({ code: 'RUN_CLUSTER_CONFLICT' })
  })

  it('reports agent failures as the cluster being unavailable, and keeps misses', () => {
    expect(clusterFailure('cluster-a', new FileAccessError('SOURCE_UNAVAILABLE'))).toMatchObject({
      code: 'SOURCE_UNAVAILABLE',
      cluster: 'cluster-a',
      message: expect.stringContaining('cluster-a'),
    })
    const miss = Object.assign(new Error('gone'), { code: 'ENOENT' })
    expect(clusterFailure('cluster-a', miss)).toBe(miss)
  })
})

describe('cluster checkout registration', () => {
  it('registers each declared cluster File Agent root in its cluster source group', async () => {
    const { configureFileAgentAdapters } = await import('../project-file-store/agent-adapters.js')
    const { registrations } = await import('../project-file-store/agent-registry.js')
    const connection = {
      endpoint: 'https://127.0.0.1:1',
      caFile: 'a',
      certificateFile: 'b',
      keyFile: 'c',
    }
    configureFileAgentAdapters({ 'cluster-a-agent': connection }, [
      {
        name: 'project-a',
        root: '/srv/project-a',
        gpuClusters: {
          'cluster-a': {
            root: '/work/project-a',
            fileAgent: {
              connection: 'cluster-a-agent',
              project: 'project-a',
              sourceIdentity: 'id-1',
            },
          },
          'cluster-b': { root: '/work/project-a' },
        },
      } as unknown as ProjectConfig,
    ])
    expect(
      [...registrations().values()].map(({ root, group, identity }) => ({ root, group, identity })),
    ).toEqual([
      {
        root: 'memon-file:/cluster-a-agent/project-a',
        group: 'cluster:cluster-a',
        identity: 'id-1',
      },
    ])
    configureFileAgentAdapters({}, [])
  })
})
