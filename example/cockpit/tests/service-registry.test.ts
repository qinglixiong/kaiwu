import type { Artifact } from '@kernel/domain/artifact.ts'
/**
 * 项目服务与运行配置契约测试：项目子表归属 / 同能力多条 / 脱敏与审计 / 软删与历史 /
 * 运行配置显式按服务 id 引用 / 被引用保护 / 到期时效。
 * 在 memory 后端上跑通——领域只认 DataSource，换后端零改动。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDashboardService } from '../shared/app/service.ts'
import { normalizeService } from '../shared/domain/config.ts'
import { MemSource } from './_mem-source.ts'
import { UlidGenerator } from '@kernel/defaults/id.ts'
import type { Clock } from '@kernel/ports/clock.ts'
import type {
  ControlPlane, Credential, HelpDoc, LedgerCategoryReg, LedgerEntry, Project, ConfigEntry, RuntimeIndex, ServiceBinding,
  ServiceHistory, ServiceSecret, CurrentStatus, Decision, Lease, LogEntry, Task, Workspace, ProgressEntry,
} from '../shared/domain/types.ts'

const DAY = 24 * 60 * 60 * 1000

function makeSvc(audit?: (action: string, label: string) => Promise<void>, adapterCatalog?: Parameters<typeof createDashboardService>[0]['adapterCatalog']) {
  let t = 0
  const clock: Clock = { now: () => (t += 1000) }
  const svc = createDashboardService({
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
    progress: new MemSource<ProgressEntry>(),
    ids: new UlidGenerator(), clock, audit, adapterCatalog,
  })
  return { svc, clock }
}

test('项目服务：归属项目、同项目可多条同能力、名称项目内唯一、列表脱敏', async () => {
  const { svc } = makeSvc()
  const a = await svc.registerProject({ name: '项目甲' })
  const b = await svc.registerProject({ name: '项目乙' })

  const s1 = await svc.registerProjectService(a.id, { name: '生产主库', kind: 'database', adapter: 'turso', secret: 'tok-1', note: '正式事实源', attrs: { region: 'ap-southeast-1' } }, 'AI')
  const s2 = await svc.registerProjectService(a.id, { name: '备份库', kind: 'database', adapter: 'turso', secret: 'tok-2' }, 'AI')
  const s3 = await svc.registerProjectService(a.id, { name: '通用凭据', kind: 'credential', secret: 'api-key' }, 'AI')
  const other = await svc.registerProjectService(b.id, { name: '生产主库', kind: 'database', secret: 'tok-b' }, 'AI')

  assert.equal(s1.projectId, a.id)
  assert.equal(s1.hasSecret, true)
  assert.equal('secret' in s1, false, '列表视图不得泄露明文')
  assert.equal(s3.adapter, undefined, '通用凭据可不指定适配器')
  assert.equal((s1.attrs as { region: string }).region, 'ap-southeast-1')
  assert.equal(other.projectId, b.id, '同名服务可存在于不同项目')

  const mine = await svc.listProjectServices(a.id)
  assert.deepEqual(mine.map((s) => s.id).sort(), [s1.id, s2.id, s3.id].sort())
  assert.equal((await svc.listAllProjectServices()).length, 4)

  await assert.rejects(() => svc.registerProjectService(a.id, { name: '生产主库', kind: 'database', secret: 'x' }), /名称已存在/)
  await assert.rejects(() => svc.registerProjectService(a.id, { name: '空密钥', kind: 'database', secret: '  ' }), /密钥不能为空/)
  await assert.rejects(() => svc.registerProjectService('missing', { name: 'x', kind: 'database', secret: 'x' }), /项目不存在/)
})

test('脱敏：列表不返回 attrs.config 里的适配器密钥字段；编辑留空时保留旧密钥不误清空', async () => {
  const catalog = {
    descriptors: () => [{
      capability: 'mail' as const, key: 'zeptomail', name: 'ZeptoMail', description: '',
      fields: [
        { key: 'token', label: 'API 令牌', type: 'secret' as const, required: true },
        { key: 'from', label: '发件地址', type: 'text' as const, required: true },
      ],
    }],
    has: (k: string) => k === 'zeptomail',
    capabilityOf: (k: string) => (k === 'zeptomail' ? 'mail' as const : undefined),
    create: () => ({}),
  }
  const { svc } = makeSvc(undefined, catalog)
  const p = await svc.registerProject({ name: '脱敏项目' })
  const s = await svc.registerProjectService(p.id, {
    name: '邮件', kind: 'mail', adapter: 'zeptomail', secret: 'tk-1',
    attrs: { config: { token: 'tk-1', from: 'a@x.top' } },
  })
  const viewCfg = (s.attrs as { config: Record<string, unknown> }).config
  assert.equal(viewCfg.token, undefined, '列表视图不得暴露适配器密钥字段')
  assert.equal(viewCfg.from, 'a@x.top')

  // 表单回显把 token 留空后保存：服务端沿用旧值，非密钥字段正常更新
  const updated = await svc.updateProjectService(s.id, { attrs: { config: { token: '', from: 'b@x.top' } } })
  assert.equal((updated.attrs as { config: Record<string, unknown> }).config.from, 'b@x.top')
  const raw = (await svc.listServicesRaw(p.id))[0]!
  assert.equal((raw.attrs as { config: Record<string, unknown> }).config.token, 'tk-1')

  // 轮换：只填服务级密钥（适配器字段留空）也要同时更新运行时首选的 config 字段
  await svc.updateProjectService(s.id, { secret: 'tk-2', attrs: { config: { token: '', from: 'b@x.top' } } })
  const raw2 = (await svc.listServicesRaw(p.id))[0]!
  assert.equal((raw2.attrs as { config: Record<string, unknown> }).config.token, 'tk-2')
  assert.equal(raw2.secret, 'tk-2')
  assert.equal((await svc.revealProjectServiceSecret(p.id, s.id)).value, 'tk-2')
})

test('读取归一：旧记录无 projectId/status 时归到 cockpit 并补启用状态', () => {
  const legacy = normalizeService({ id: 'legacy-1', name: '旧服务', kind: 'deploy', note: '', secret: 'k', createdAt: 1, updatedAt: 1 } as ServiceSecret)
  assert.equal(legacy.projectId, 'cockpit')
  assert.equal(legacy.status, 'enabled')
  assert.equal(legacy.schemaVer, 2)
  assert.deepEqual(legacy.attrs, {})
  assert.equal(legacy.deletedAt, undefined)
})

test('修订留痕：更新/删除各留一条历史，改前值可取；停用仍保留在列表', async () => {
  const { svc } = makeSvc()
  const p = await svc.registerProject({ name: '项目甲' })
  const s = await svc.registerProjectService(p.id, { name: '热铁盒', kind: 'deploy', note: '静态托管', secret: 'k1' }, 'AI')
  await svc.updateProjectService(s.id, { note: '续订后更新' }, 'AI')
  const page = await svc.listServiceHistory(s.id)
  assert.equal(page.length, 2)
  assert.equal(page.some((h) => h.by === 'AI' && h.prev.note === '静态托管' && h.prev.secret === 'k1'), true)

  const off = await svc.updateProjectService(s.id, { status: 'disabled' }, '人')
  assert.equal(off.status, 'disabled')
  assert.equal((await svc.listProjectServices(p.id)).some((x) => x.id === s.id), true)

  await svc.removeProjectService(s.id, '人')
  assert.equal((await svc.listProjectServices(p.id)).some((x) => x.id === s.id), false)
  const history = await svc.listServiceHistory(s.id)
  // 登记 + 备注更新 + 停用 + 软删
  assert.equal(history.length, 4)
  assert.equal(history.some((h) => h.prev.secret === 'k1'), true)
  await assert.rejects(() => svc.updateProjectService(s.id, { note: 'x' }), /已删除/)
})

test('密钥取用：只允许本项目，取明文写审计', async () => {
  const audits: string[] = []
  const { svc } = makeSvc(async (action, label) => { audits.push(`${action}:${label}`) })
  const a = await svc.registerProject({ name: '项目甲' })
  const b = await svc.registerProject({ name: '项目乙' })
  const s = await svc.registerProjectService(a.id, { name: 'GitHub 私钥', kind: 'credential', secret: 'PRIVATE-KEY' })
  const out = await svc.revealProjectServiceSecret(a.id, s.id)
  assert.equal(out.value, 'PRIVATE-KEY')
  assert.deepEqual(audits, ['services.reveal:GitHub 私钥'])
  await assert.rejects(() => svc.revealProjectServiceSecret(b.id, s.id), /不属于该项目/)
  await assert.rejects(() => svc.revealProjectServiceSecret(a.id, 'missing'), /服务不存在/)
})

test('运行配置：直写值或显式引用服务 id；同项目多服务不自动选默认；引用被删/停用/跨项目有保护', async () => {
  const { svc } = makeSvc()
  const a = await svc.registerProject({ name: '项目甲' })
  const b = await svc.registerProject({ name: '项目乙' })
  const s1 = await svc.registerProjectService(a.id, { name: '主库', kind: 'database', secret: 'tok-1' })
  await svc.registerProjectService(a.id, { name: '备库', kind: 'database', secret: 'tok-2' })

  await svc.setConfigItem(a.id, { key: 'DATABASE_URL', label: '数据库', value: 'mysql://x' })
  await svc.setConfigItem(a.id, { key: 'PRIMARY_TOKEN', label: '主库令牌', fromServiceId: s1.id })
  const cfg = await svc.getProjectConfig(a.id)
  assert.equal(cfg.items.find((i) => i.key === 'DATABASE_URL')?.value, 'mysql://x')
  assert.equal(cfg.items.find((i) => i.key === 'PRIMARY_TOKEN')?.fromServiceId, s1.id)

  // 引用更新即覆盖（不复制密钥）
  await svc.updateProjectService(s1.id, { secret: 'tok-1-new' })
  assert.equal((await svc.buildConfig(a.id)).config.PRIMARY_TOKEN, 'tok-1-new')

  // 被引用不能删
  const refs = await svc.getServiceReferences(s1.id)
  assert.deepEqual(refs, ['PRIMARY_TOKEN'])
  await assert.rejects(() => svc.removeProjectService(s1.id), /正被运行配置引用/)

  // 停用后下发直接报错，不静默给空值
  await svc.updateProjectService(s1.id, { status: 'disabled' })
  await assert.rejects(() => svc.buildConfig(a.id), /已停用/)
  await svc.updateProjectService(s1.id, { status: 'enabled' })

  // 不能引用别项目的服务；不能同时给值和引用
  const foreign = await svc.registerProjectService(b.id, { name: '别项目', kind: 'database', secret: 'x' })
  await assert.rejects(() => svc.setConfigItem(a.id, { key: 'BAD', label: '', fromServiceId: foreign.id }), /只能引用本项目的服务/)
  await assert.rejects(() => svc.setConfigItem(a.id, { key: 'BAD', label: '', value: 'v', fromServiceId: s1.id }), /不能同时/)

  // 解除引用后可删；改配置后旧值移除
  await svc.removeConfigItem(a.id, 'PRIMARY_TOKEN')
  await svc.removeConfigItem(a.id, 'DATABASE_URL')
  await svc.removeProjectService(s1.id)
  assert.equal((await svc.getProjectConfig(a.id)).items.length, 0)
})

test('状态时效：跨项目到期/将到期（7 天内）分类，可按项目过滤，已软删不参与', async () => {
  const { svc, clock } = makeSvc()
  const a = await svc.registerProject({ name: '项目甲' })
  const b = await svc.registerProject({ name: '项目乙' })
  const now = clock.now()
  const expired = await svc.registerProjectService(a.id, { name: '过期订阅', kind: 'deploy', secret: 'k', expiresAt: now - DAY })
  const soon = await svc.registerProjectService(a.id, { name: '将到期', kind: 'mail', secret: 'k', expiresAt: now + 3 * DAY })
  await svc.registerProjectService(a.id, { name: '正常', kind: 'database', secret: 'k', expiresAt: now + 90 * DAY })
  await svc.registerProjectService(b.id, { name: '别项目将到期', kind: 'mail', secret: 'k', expiresAt: now + 2 * DAY })
  await svc.removeProjectService(expired.id, '人')

  const all = await svc.listDueServices()
  assert.equal(all.expired.length, 0)
  assert.equal(all.expiringSoon.length, 2)
  const mine = await svc.listDueServices(a.id)
  assert.equal(mine.expiringSoon.length, 1)
  assert.equal(mine.expiringSoon[0]!.id, soon.id)
})

test('到期可清除：expiresAt null 清时效并留痕；不传保持原值', async () => {
  const { svc, clock } = makeSvc()
  const p = await svc.registerProject({ name: '项目甲' })
  const s = await svc.registerProjectService(p.id, { name: '临时令牌', kind: 'deploy', secret: 'k', expiresAt: clock.now() + DAY })
  const cleared = await svc.updateProjectService(s.id, { expiresAt: null }, '人')
  assert.equal(cleared.expiresAt, undefined)
  const hist = await svc.listServiceHistory(s.id)
  assert.equal(hist.length, 2)
  assert.notEqual(hist.find((h) => h.prev.expiresAt != null)?.prev.expiresAt, undefined)
  const again = await svc.updateProjectService(s.id, { note: '只是改备注' }, '人')
  assert.equal(again.expiresAt, undefined)
})