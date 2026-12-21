import type { Artifact } from '@kernel/domain/artifact.ts'
/**
 * 驾驶舱服务集成测试：新能力（地基/凭据/帮助文档）在 memory 后端上跑通。
 * 证明领域只认 DataSource，换后端零改动。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDashboardService } from '../shared/app/service.ts'
import { MemSource } from './_mem-source.ts'
import { UlidGenerator } from '@kernel/defaults/id.ts'
import { SystemClock } from '@kernel/defaults/clock.ts'
import type { Clock } from '@kernel/ports/clock.ts'
import type {
  ControlPlane, Credential, HelpDoc, LedgerCategoryReg, LedgerEntry, Project, ProjectConfig, ConfigEntry, RuntimeIndex, ServiceBinding,
  ServiceHistory, ServiceSecret, CurrentStatus, Decision, Lease, LogEntry, Task, Workspace,
} from '../shared/domain/types.ts'

const clock: Clock = new SystemClock()
/** 固定随机字节：运行凭证可预期，便于断言 */
let seed = 0
const fixedRandom = (n: number) => {
  seed += 1
  return new Uint8Array(n).fill(seed)
}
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
    ids: new UlidGenerator(), clock,
    random: fixedRandom,
  })
}

test('凭据登记：所有级别都存明文，列表一律脱敏，明文经 reveal 取用并留审计', async () => {
  const audits: string[] = []
  const svc = createDashboardService({
    projects: new MemSource<Project>(), tasks: new MemSource<Task>(), leases: new MemSource<Lease>(),
    decisions: new MemSource<Decision>(), statuses: new MemSource<CurrentStatus>(), workspaces: new MemSource<Workspace>(),
    logs: new MemSource<LogEntry>(), services: new MemSource<ServiceSecret>(), serviceHistory: new MemSource<ServiceHistory>(),
    bindings: new MemSource<ServiceBinding>(), configs: new MemSource<ConfigEntry>(), credentials: new MemSource<Credential>(),
    helpdocs: new MemSource<HelpDoc>(), controlplanes: new MemSource<ControlPlane>(), runtimeIds: new MemSource<RuntimeIndex>(),
    ledger: new MemSource<LedgerEntry>(), ledgerCategories: new MemSource<LedgerCategoryReg>(), artifacts: new MemSource<Artifact>(),
    ids: new UlidGenerator(), clock, random: fixedRandom,
    audit: async (action, label) => { audits.push(`${action}:${label}`) },
  })
  await svc.registerCredential({ name: '公钥', kind: 'vcs', level: 'L1', scope: 'global', value: 'ssh-ed25519 AAAA' })
  await svc.registerCredential({ name: 'PAT', kind: 'vcs', level: 'L2', scope: 'global', value: 'ghp_secret' })
  await svc.registerCredential({ name: 'SSH私钥', kind: 'vcs', level: 'L3', scope: 'global', value: 'PRIVATE-KEY' })
  const view = await svc.listCredentials('global')
  assert.equal(view.length, 3)
  for (const v of view) {
    assert.equal(v.value, '', '列表一律脱敏')
    assert.match(v.hint ?? '', /reveal/)
  }
  assert.equal((await svc.revealCredential('公钥')).value, 'ssh-ed25519 AAAA')
  assert.equal((await svc.revealCredential('PAT')).value, 'ghp_secret')
  assert.equal((await svc.revealCredential('SSH私钥')).value, 'PRIVATE-KEY')
  assert.equal(audits.length, 3)
  assert.equal(audits[2], 'credentials.reveal:SSH私钥')
})

test('凭据明文必填：任何级别空 value 都拒绝', async () => {
  const svc = makeSvc()
  await assert.rejects(() => svc.registerCredential({ name: 'key', kind: 'vcs', level: 'L3', scope: 'global' }), /必须有明文 value/)
  await assert.rejects(() => svc.registerCredential({ name: 'pat', kind: 'vcs', level: 'L2', scope: 'global', value: '   ' }), /必须有明文 value/)
})

test('凭据轮换：换 L2 value 成功并标记 rotatedAt', async () => {
  const svc = makeSvc()
  const c = await svc.registerCredential({ name: 'PAT', kind: 'vcs', level: 'L2', scope: 'global', value: 'old' })
  const rotated = await svc.rotateCredential(c.id, 'new')
  assert.ok(rotated.rotatedAt)
  assert.equal(rotated.value, 'new')
})

test('帮助文档 upsert + 按 scope 取（global 兜底）', async () => {
  const svc = makeSvc()
  const h = await svc.upsertHelpDoc({ scope: 'global', title: '接入帮助', content: '拉地基…' })
  assert.equal((await svc.getHelpDoc('project:any'))?.id, h.id)
  const updated = await svc.upsertHelpDoc({ id: h.id, scope: 'global', title: '接入帮助', content: '新版内容', url: 'https://x/help' })
  assert.equal(updated.content, '新版内容')
  assert.equal(updated.url, 'https://x/help')
})

test('项目身份：登记发 32 位运行凭证，按凭证 O(1) 命中', async () => {
  const svc = makeSvc()
  const p = await svc.registerProject({ name: '进销存-客户A' })
  assert.equal(p.runtimeId.length, 32)
  assert.match(p.runtimeId, /^[0-9a-z]{32}$/)

  const hit = await svc.findProjectByRuntimeId(p.runtimeId)
  assert.equal(hit?.id, p.id)
  assert.equal(await svc.findProjectByRuntimeId('0'.repeat(32)), null)
  assert.equal(await svc.findProjectByRuntimeId(''), null)
})

test('换运行凭证：旧凭证当场失效，内部键与数据不动', async () => {
  const svc = makeSvc()
  const p = await svc.registerProject({ name: '客户B' })
  const before = p.runtimeId
  const rotated = await svc.rotateRuntimeId(p.id)

  assert.notEqual(rotated.runtimeId, before)
  assert.equal(rotated.id, p.id, '内部键不变')
  assert.equal(await svc.findProjectByRuntimeId(before), null, '旧凭证立即失效')
  assert.equal((await svc.findProjectByRuntimeId(rotated.runtimeId))?.id, p.id)
})

test('项目归档：软删保留子表，默认列表与运行面都不再认它，可解除', async () => {
  const svc = makeSvc()
  const p = await svc.registerProject({ name: '归档项目' })
  await svc.createTask({ projectId: p.id, title: '归档前的任务' } as never).catch(() => null)
  const archived = await svc.archiveProject(p.id)

  assert.ok(archived.archivedAt, '写入归档时间')
  assert.deepEqual((await svc.listProjects()).map((x) => x.id), [], '默认列表不含归档')
  assert.deepEqual((await svc.listOverviews()).map((x) => x.project.id), [])
  assert.deepEqual((await svc.listArchivedProjects()).map((x) => x.id), [p.id], '归档位移出来能看见')
  assert.equal(await svc.findProjectByRuntimeId(p.runtimeId), null, '运行凭证当场失效')
  await assert.rejects(() => svc.rotateRuntimeId(p.id), /已归档/, '归档 = 只读')
  await assert.rejects(() => svc.archiveProject(p.id), /已归档/)

  const restored = await svc.restoreProject(p.id)
  assert.equal(restored.archivedAt, undefined)
  assert.notEqual(restored.runtimeId, p.runtimeId, '解除归档换发新凭证')
  assert.equal((await svc.findProjectByRuntimeId(restored.runtimeId))?.id, p.id)
  assert.deepEqual((await svc.listProjects()).map((x) => x.id), [p.id])
})

test('乐观并发：带旧版本更新被拒，提示刷新而不是覆盖', async () => {
  const svc = makeSvc()
  const p = await svc.registerProject({ name: '并发项目', repo: 'git@old' })
  const stale = p.updatedAt
  await new Promise((r) => setTimeout(r, 2))
  const fresh = await svc.registerProject({ id: p.id, name: '并发项目', repo: 'git@new', expectedUpdatedAt: stale })
  assert.equal(fresh.repo, 'git@new')
  await assert.rejects(
    () => svc.registerProject({ id: p.id, name: '并发项目', repo: 'git@older', expectedUpdatedAt: stale }),
    /已被他人修改/,
  )
})

test('项目名称唯一：重名拒绝，不猜哪个是哪个', async () => {
  const svc = makeSvc()
  await svc.registerProject({ name: '同名项目' })
  await assert.rejects(() => svc.registerProject({ name: '同名项目' }), /名称已被占用/)
})

test('配置项引用项目服务：读取时取值，改一次全部生效', async () => {
  const svc = makeSvc()
  const p = await svc.registerProject({ name: '客户D' })
  const s = await svc.registerProjectService(p.id, { name: '邮件密钥', kind: 'mail', secret: 'm1' })
  await svc.setConfigItem(p.id, { key: 'MAIL_KEY', label: '邮件', fromServiceId: s.id })
  await svc.setConfigItem(p.id, { key: 'DATABASE_URL', label: '库', value: 'mysql://d' })

  const first = await svc.buildConfig(p.id)
  assert.equal(first.config.MAIL_KEY, 'm1')
  assert.equal(first.config.DATABASE_URL, 'mysql://d')

  await svc.updateProjectService(s.id, { secret: 'm2' })
  assert.equal((await svc.buildConfig(p.id)).config.MAIL_KEY, 'm2', '服务密钥改一次，引用方下次取到新值')
})

test('引用不到服务时直接报错，不下发空值', async () => {
  const svc = makeSvc()
  const p = await svc.registerProject({ name: '客户E' })
  await assert.rejects(
    () => svc.setConfigItem(p.id, { key: 'MAIL_KEY', label: '邮件', fromShared: '不存在的服务' }),
    /引用的服务不存在/,
  )
})

test('自有值与引用必须二选一', async () => {
  const svc = makeSvc()
  const p = await svc.registerProject({ name: '客户F' })
  const s = await svc.registerProjectService(p.id, { name: '服务S', kind: 'database', secret: 'k' })
  await assert.rejects(
    () => svc.setConfigItem(p.id, { key: 'A', label: 'a', value: 'v', fromServiceId: s.id }),
    /不能同时/,
  )
  await assert.rejects(() => svc.setConfigItem(p.id, { key: 'B', label: 'b' }), /要么给自有值/)
})

test('接入帮助：没写过后台也给默认正文，改过就用改过的', async () => {
  const svc = makeSvc()
  const def = await svc.getHelpDoc('global')
  assert.ok(def)
  assert.notEqual(def.id, 'default', '默认正文首次读取应落库')
  assert.match(def.content, /controlplanes/)
  assert.match(def.content, /X-Project-Id/, '正文必须说清凭证怎么带')
  assert.match(def.content, /接口目录/, '接口清单只能指向目录，不抄一份')

  const saved = await svc.upsertHelpDoc({ scope: 'global', title: '自定帮助', content: '按我说的走' })
  const next = await svc.getHelpDoc('global')
  assert.equal(next?.id, saved.id)
  assert.equal(next?.content, '按我说的走')
})


test('运行策略可由项目配置覆盖，非法值回退默认', async () => {
  const svc = makeSvc()
  const p = await svc.registerProject({ name: '策略项目' })
  let payload = await svc.buildConfig(p.id)
  assert.equal(payload.cacheDays, 7)
  assert.equal(payload.graceDays, 3)

  await svc.setConfigItem(p.id, { key: 'COCKPIT_CACHE_DAYS', label: '缓存天数', value: '14' })
  await svc.setConfigItem(p.id, { key: 'COCKPIT_GRACE_DAYS', label: '宽限天数', value: '5' })
  payload = await svc.buildConfig(p.id)
  assert.equal(payload.cacheDays, 14)
  assert.equal(payload.graceDays, 5)

  await svc.setConfigItem(p.id, { key: 'COCKPIT_CACHE_DAYS', label: '缓存天数', value: 'bad' })
  payload = await svc.buildConfig(p.id)
  assert.equal(payload.cacheDays, 7)
})

test('项目档案：只登记标识/名称/简介/仓库；带已登记标识再登记为更新档案（运行凭证不变）；名称不可重复', async () => {
  const svc = makeSvc()
  const a = await svc.registerProject({ name: '业务甲' })
  const b = await svc.registerProject({ name: '控制面仓库', summary: '控制面', repo: 'git@x/agents.git' })
  assert.equal(b.repo, 'git@x/agents.git')
  const b2 = await svc.registerProject({ id: b.id, name: '控制面仓库', summary: '新简介', repo: 'git@x/agents2.git' })
  assert.equal(b2.id, b.id)
  assert.equal(b2.name, '控制面仓库')
  assert.equal(b2.summary, '新简介')
  assert.equal(b2.repo, 'git@x/agents2.git')
  assert.equal(b2.runtimeId, b.runtimeId)
  await assert.rejects(() => svc.registerProject({ id: a.id, name: '控制面仓库' }), /名称已被占用/)
})

test('凭据明文取用：按口令取明文并留审计；不存在拒绝', async () => {
  const audits: string[] = []
  const svc = createDashboardService({
    projects: new MemSource<Project>(), tasks: new MemSource<Task>(), leases: new MemSource<Lease>(),
    decisions: new MemSource<Decision>(), statuses: new MemSource<CurrentStatus>(), workspaces: new MemSource<Workspace>(),
    logs: new MemSource<LogEntry>(), services: new MemSource<ServiceSecret>(), serviceHistory: new MemSource<ServiceHistory>(),
    bindings: new MemSource<ServiceBinding>(), configs: new MemSource<ConfigEntry>(), credentials: new MemSource<Credential>(),
    helpdocs: new MemSource<HelpDoc>(), controlplanes: new MemSource<ControlPlane>(), runtimeIds: new MemSource<RuntimeIndex>(),
    ledger: new MemSource<LedgerEntry>(), ledgerCategories: new MemSource<LedgerCategoryReg>(), artifacts: new MemSource<Artifact>(),
    ids: new UlidGenerator(), clock, random: fixedRandom,
    audit: async (action, label) => { audits.push(`${action}:${label}`) },
  })
  const key = await svc.registerCredential({ name: 'GitHub SSH 私钥', kind: 'vcs', level: 'L2', scope: 'global', value: 'PRIVATE-KEY' })
  const out = await svc.revealCredential('GitHub SSH 私钥')
  assert.equal(out.value, 'PRIVATE-KEY')
  assert.deepEqual(audits, ['credentials.reveal:GitHub SSH 私钥'])
  assert.equal((await svc.listCredentials('global')).find((c) => c.id === key.id)?.value, '')
  await assert.rejects(() => svc.revealCredential('不存在'), /凭据不存在/)
})
