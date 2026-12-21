import type { Artifact } from '@kernel/domain/artifact.ts'
/** 控制面登记：新环境从驾驶舱拿到 AGENTS 的仓库与版本，同一份登记可被所有会话读到。 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDashboardService } from '../shared/app/service.ts'
import { MemSource } from './_mem-source.ts'
import { UlidGenerator } from '@kernel/defaults/id.ts'
import { SystemClock } from '@kernel/defaults/clock.ts'
import type {
  ControlPlane, Credential, CurrentStatus, Decision, HelpDoc, LedgerCategoryReg, LedgerEntry, Lease, LogEntry, ServiceBinding,
  ServiceHistory,
  Project, ProjectConfig, ConfigEntry, RuntimeIndex, ServiceSecret, Task, Workspace,
} from '../shared/domain/types.ts'

function makeSvc() {
  return createDashboardService({
    projects: new MemSource<Project>(),
    tasks: new MemSource<Task>(),
    leases: new MemSource<Lease>(),
    decisions: new MemSource<Decision>(),
    statuses: new MemSource<CurrentStatus>(),
    workspaces: new MemSource<Workspace>(),
    logs: new MemSource<LogEntry>(),
    services: new MemSource<ServiceSecret>(),
    serviceHistory: new MemSource<ServiceHistory>(),
    bindings: new MemSource<ServiceBinding>(),
    configs: new MemSource<ConfigEntry>(),
    credentials: new MemSource<Credential>(),
    helpdocs: new MemSource<HelpDoc>(),
    controlplanes: new MemSource<ControlPlane>(),
    runtimeIds: new MemSource<RuntimeIndex>(),
    ledger: new MemSource<LedgerEntry>(),
    ledgerCategories: new MemSource<LedgerCategoryReg>(),
    artifacts: new MemSource<Artifact>(),
    ids: new UlidGenerator(), clock: new SystemClock(),
  })
}

const input = {
  name: 'AGENTS',
  repo: 'git@github.com:qinglixiong/agents.git',
  version: '1.0.0',
  entry: 'AGENTS/README.md',
  description: '通用开发控制面',
}

test('登记控制面后可按名字公开取到仓库与版本', async () => {
  const svc = makeSvc()
  await svc.upsertControlPlane(input)
  const got = await svc.getControlPlane('AGENTS')
  assert.equal(got?.repo, input.repo)
  assert.equal(got?.version, '1.0.0')
  assert.equal(got?.entry, input.entry)
  assert.equal(got?.status, 'active')
})

test('重复登记按名字更新，不产生第二份控制面', async () => {
  const svc = makeSvc()
  await svc.upsertControlPlane(input)
  await svc.upsertControlPlane({ ...input, version: '1.1.0' })
  assert.equal((await svc.listControlPlanes()).length, 1)
  assert.equal((await svc.getControlPlane('AGENTS'))?.version, '1.1.0')
})
