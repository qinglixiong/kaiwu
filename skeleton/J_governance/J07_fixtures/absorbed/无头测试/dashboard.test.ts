import type { Artifact } from '../../foundation/kernel/domain/artifact.ts'
/**
 * 驾驶舱：领域纯逻辑 + 服务契约测试。
 * 证明"业务只依赖端口，注入电器即跑"——换数据源只换 source 参数，业务零改动。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDashboardService } from '../../projects/cockpit/shared/app/service.ts'
import { canMoveTask, assertMoveTask, createTask, TASK_TRANSITIONS } from '../../projects/cockpit/shared/domain/task.ts'
import { createProject, isProjectIdValid } from '../../projects/cockpit/shared/domain/project.ts'
import {
  acquireLease,
  detectHolder,
  isLeaseActive,
  nextFencingToken,
  releaseLease,
  STALE_MS,
  takeOverLease,
} from '../../projects/cockpit/shared/domain/lease.ts'
import { nextDecisionNumber } from '../../projects/cockpit/shared/domain/decision.ts'
import { createInitialStatus, statusId, updateStatus } from '../../projects/cockpit/shared/domain/status.ts'
import { checkinWorkspace, isWorkspaceStale, markLeft, WORKSPACE_STALE_MS } from '../../projects/cockpit/shared/domain/workspace.ts'
import type {
  Credential,
  ControlPlane,
  CurrentStatus,
  Decision,
  HelpDoc,
  Lease,
  LogEntry,
  Project,
  ProjectConfig, ConfigEntry,
  LedgerCategoryReg,
  LedgerEntry,
  RuntimeIndex,
  ServiceBinding,
  ServiceHistory,
  ServiceSecret,
  Task,
  TaskStatus,
  Workspace,
} from '../../projects/cockpit/shared/domain/types.ts'
import type { Clock } from '../kernel/ports/clock.ts'
import { MemoryDataSource } from '../backends/memory/data.ts'
import { UlidGenerator } from '../kernel/defaults/id.ts'
import { SystemClock } from '../kernel/defaults/clock.ts'

// ---------- 领域纯逻辑 ----------

test('项目登记：标识合法性 + 建档案', () => {
  assert.equal(isProjectIdValid('my-app'), true)
  assert.equal(isProjectIdValid('My App'), false)
  assert.equal(isProjectIdValid(''), false)

  const clock = new SystemClock()
  const p = createProject({ clock }, { id: 'my-app', name: '我的应用', repo: 'git@x/my-app.git' })
  assert.equal(p.id, 'my-app')
  assert.equal(p.repo, 'git@x/my-app.git')
  assert.throws(() => createProject({ clock }, { id: 'BAD', name: 'x' }), /标识不合法/)
  assert.throws(() => createProject({ clock }, { id: 'ok', name: '  ' }), /名称不能为空/)
})

test('任务状态机：合法迁移放行，非法迁移抛错（含 blocked）', () => {
  assert.equal(canMoveTask('ready', 'doing'), true)
  assert.equal(canMoveTask('doing', 'blocked'), true)
  assert.equal(canMoveTask('blocked', 'doing'), true)
  assert.equal(canMoveTask('archived', 'doing'), false)
  assert.throws(() => assertMoveTask('archived', 'doing'), /不允许/)
})

test('领域：任务状态机完整转换表与规划一致（archived 为终态）', () => {
  assert.deepEqual(TASK_TRANSITIONS, {
    ready: ['doing', 'archived'],
    doing: ['verifying', 'ready', 'done', 'blocked'],
    verifying: ['done', 'doing', 'blocked'],
    done: ['archived', 'doing'],
    blocked: ['doing', 'archived'],
    archived: [],
  })
  for (const from of Object.keys(TASK_TRANSITIONS) as TaskStatus[]) {
    for (const to of TASK_TRANSITIONS[from]) assert.equal(canMoveTask(from, to), true)
  }
  assert.equal(canMoveTask('ready', 'verifying'), false)
  assert.equal(canMoveTask('done', 'verifying'), false)
  assert.equal(canMoveTask('archived', 'ready'), false)
})

test('领域：停滞阈值与规划一致（ready 3d / doing 1d / verifying 1d / blocked 3d / done 7d / archived 0）', () => {
  const day = 24 * 60 * 60 * 1000
  assert.deepEqual(STALE_MS, {
    ready: 3 * day,
    doing: day,
    verifying: day,
    blocked: 3 * day,
    done: 7 * day,
    archived: 0,
  })
})

test('租约：detectHolder 按 显式 > tool@host > tool > host 识别', () => {
  assert.equal(detectHolder({ explicit: 'me' }), 'me')
  assert.equal(detectHolder({ tool: 'codebuddy', host: 'mac' }), 'codebuddy@mac')
  assert.equal(detectHolder({ tool: 'cursor' }), 'cursor')
  assert.equal(detectHolder({ host: 'mac' }), 'mac')
  assert.equal(detectHolder({}), 'unknown')
})

test('租约：fencing token 单调递增，旧 token 无法接管', () => {
  assert.equal(nextFencingToken(0), 1)
  assert.equal(nextFencingToken(5), 6)

  const clock = new SystemClock()
  const ids = new UlidGenerator()
  const lease = acquireLease({ ids, clock }, undefined, { taskId: 't1', holder: 'a', lastToken: 3 })
  assert.equal(lease.token, 4)
  assert.equal(isLeaseActive(lease, clock.now()), true)
  assert.equal(releaseLease(lease).status, 'released')
  assert.throws(() => takeOverLease(lease, 'b', 3), /不大于/)
  assert.equal(takeOverLease(lease, 'b', 5).holder, 'b')
})

test('决策：DEC 编号从已有决策取最大 + 1', () => {
  assert.equal(nextDecisionNumber([]), 1)
  assert.equal(nextDecisionNumber([{ dec: 3 } as Decision]), 4)
})

test('状态：statusId 固定 + 更新只改传入字段', () => {
  assert.equal(statusId('p1'), 'status:p1')
  const clock = new SystemClock()
  const prev = createInitialStatus('p1', clock)
  assert.equal(prev.projectId, 'p1')
  const next = updateStatus(prev, { summary: '施工中' }, clock)
  assert.equal(next.summary, '施工中')
  assert.equal(next.next, prev.next)
})

test('工作区：登记 + 超时判定', () => {
  const clock = new SystemClock()
  const ws = checkinWorkspace({ clock }, {
    projectId: 'p1', id: 'mac-a1b2', device: 'mac', branch: 'main', doing: '写领域', sessions: 1,
  })
  assert.equal(ws.left, false)
  assert.equal(isWorkspaceStale(ws, clock.now()), false)
  // 超时：把 seen 往前拨
  const stale = { ...ws, seen: clock.now() - WORKSPACE_STALE_MS - 1 }
  assert.equal(isWorkspaceStale(stale, clock.now()), true)
  // 显式离开也算已离开
  assert.equal(isWorkspaceStale(markLeft(ws), clock.now()), true)
})

// ---------- 服务契约（注入 memory + ulid + 系统时钟即跑） ----------

function makeServiceWithSources(clock: Clock = new SystemClock()) {
  const sources = {
    projects: new MemoryDataSource<Project>(),
    tasks: new MemoryDataSource<Task>(),
    leases: new MemoryDataSource<Lease>(),
    decisions: new MemoryDataSource<Decision>(),
    statuses: new MemoryDataSource<CurrentStatus>(),
    workspaces: new MemoryDataSource<Workspace>(),
    logs: new MemoryDataSource<LogEntry>(),
    services: new MemoryDataSource<ServiceSecret>(),
    serviceHistory: new MemoryDataSource<ServiceHistory>(),
    bindings: new MemoryDataSource<ServiceBinding>(),
    configs: new MemoryDataSource<ConfigEntry>(),
    credentials: new MemoryDataSource<Credential>(),
    helpdocs: new MemoryDataSource<HelpDoc>(),
    controlplanes: new MemoryDataSource<ControlPlane>(),
    runtimeIds: new MemoryDataSource<RuntimeIndex>(),
    ledger: new MemoryDataSource<LedgerEntry>(),
    ledgerCategories: new MemoryDataSource<LedgerCategoryReg>(),
    artifacts: new MemoryDataSource<Artifact>(),
  }
  return { svc: createDashboardService({ ...sources, ids: new UlidGenerator(), clock }), sources }
}

function makeService(clock: Clock = new SystemClock()) {
  return makeServiceWithSources(clock).svc
}

test('驾驶舱服务：登记项目 → 简报 → 施工 → 协作 → 日志，完整主链路', async () => {
  const svc = makeService()

  // 1. 登记项目
  const p = await svc.registerProject({ id: 'my-app', name: '我的应用', repo: 'git@x/my-app.git' })
  assert.equal(p.id, 'my-app')
  assert.equal((await svc.listProjects()).length, 1)

  // 2. 简报（接续中枢）：项目 + 初始状态 + 空任务/工作区/日志
  const brief0 = await svc.brief('my-app')
  assert.equal(brief0.project.name, '我的应用')
  assert.equal(brief0.status.summary, '尚未开始')
  assert.equal(brief0.activeTasks.length, 0)

  // 3. 更新进度
  const s1 = await svc.reportProgress('my-app', { summary: '开发驾驶舱', next: '接 KV 适配器' })
  assert.equal(s1.summary, '开发驾驶舱')
  assert.equal(s1.next, '接 KV 适配器')

  // 4. 建任务卡
  const task = await svc.createTask({
    projectId: 'my-app', goal: '开发领域模型', face: 'project', nextStep: '写纯函数',
  })
  assert.equal(task.status, 'ready')
  assert.equal((await svc.listActiveTasks('my-app')).length, 1)

  // 5. 领租约：ready → doing，记录持有者；不同持有者冲突被拒
  const lease = await svc.claim(task.id, { tool: 'codebuddy', host: 'mac' })
  assert.equal(lease.holder, 'codebuddy@mac')
  assert.equal((await svc.getTask(task.id))?.status, 'doing')
  await assert.rejects(() => svc.claim(task.id, { tool: 'cursor' }), /已被/)
  await svc.release(task.id, { tool: 'codebuddy', host: 'mac' })

  // 6. 记决策：DEC 按项目递增
  const d1 = await svc.addDecision('my-app', { title: '底座', content: '六边形' })
  const d2 = await svc.addDecision('my-app', { title: '范围', content: '先做核心' })
  assert.equal(d1.dec, 1)
  assert.equal(d2.dec, 2)

  // 7. 工作区协作 + 日志
  await svc.checkin('my-app', { id: 'mac-a1b2', device: 'mac', branch: 'main', doing: '写领域', sessions: 1 })
  await svc.log('my-app', 'codebuddy@mac', '开工', { progress: '领域模型', next: '接端口' })
  const brief1 = await svc.brief('my-app')
  assert.equal(brief1.status.summary, '开发驾驶舱')
  assert.equal(brief1.activeTasks.length, 1)
  assert.equal(brief1.workspaces.length, 1)
  assert.equal(brief1.recentLogs.length, 1)
  assert.equal(brief1.workspaces[0]!.doing, '写领域')
})

test('驾驶舱服务：项目隔离——不同项目的任务/决策/日志互不可见', async () => {
  const svc = makeService()
  await svc.registerProject({ id: 'a', name: '项目A' })
  await svc.registerProject({ id: 'b', name: '项目B' })

  await svc.createTask({ projectId: 'a', goal: 'A 的任务', face: 'project' })
  await svc.addDecision('a', { title: 'A 决策', content: 'x' })
  await svc.log('a', 'me', 'A 日志')

  assert.equal((await svc.listActiveTasks('a')).length, 1)
  assert.equal((await svc.listActiveTasks('b')).length, 0)
  assert.equal((await svc.listDecisions('b')).length, 0)
  assert.equal((await svc.listLogs('b')).length, 0)
})

test('驾驶舱服务：建任务卡纯函数注入字段齐全', async () => {
  const ids = new UlidGenerator()
  const clock = new SystemClock()
  const task = createTask({ ids, clock }, {
    projectId: 'p',
    goal: 'g',
    face: 'platform',
    boundary: '不动 core',
    acceptance: 'verify 全绿',
  })
  assert.equal(task.status, 'ready')
  assert.equal(task.boundary, '不动 core')
  assert.equal(task.acceptance, 'verify 全绿')
  assert.ok(task.id.length > 0)
})

test('驾驶舱服务：所有按项目方法对不存在的项目一律抛错', async () => {
  const svc = makeService()
  await assert.rejects(() => svc.brief('ghost'), /项目不存在/)
  await assert.rejects(() => svc.reportProgress('ghost', { summary: 'x' }), /项目不存在/)
  await assert.rejects(() => svc.createTask({ projectId: 'ghost', goal: 'x', face: 'project' }), /项目不存在/)
  await assert.rejects(() => svc.getStatus('ghost'), /项目不存在/)
  await assert.rejects(() => svc.listActiveTasks('ghost'), /项目不存在/)
  await assert.rejects(() => svc.listDecisions('ghost'), /项目不存在/)
  await assert.rejects(() => svc.listWorkspaces('ghost'), /项目不存在/)
  await assert.rejects(() => svc.listLogs('ghost'), /项目不存在/)
  await assert.rejects(() => svc.addDecision('ghost', { title: 'x', content: 'y' }), /项目不存在/)
  await assert.rejects(() => svc.checkin('ghost', {
    id: 'w', device: 'mac', branch: 'main', doing: 'x', sessions: 1,
  }), /项目不存在/)
  await assert.rejects(() => svc.log('ghost', 'me', 'x'), /项目不存在/)
})

test('驾驶舱服务：日志先按项目过滤再取最近 N 条，不被别的项目挤占', async () => {
  let now = 1_000_000
  const svc = makeService({ now: () => now })
  await svc.registerProject({ id: 'a', name: 'A' })
  await svc.registerProject({ id: 'b', name: 'B' })
  now += 1; await svc.log('a', 'me', 'A1')
  now += 1; await svc.log('b', 'me', 'log-1')
  now += 1; await svc.log('b', 'me', 'log-2')
  now += 1; await svc.log('b', 'me', 'log-3')

  const aLogs = await svc.listLogs('a', 2)
  assert.equal(aLogs.length, 1)
  assert.equal(aLogs[0]!.message, 'A1')
  assert.equal((await svc.listLogs('b', 2)).length, 2)
  assert.equal((await svc.brief('a')).recentLogs.length, 1)
})

test('驾驶舱服务：登记项目即落库初始状态，单例稳定', async () => {
  const { svc, sources } = makeServiceWithSources()
  await svc.registerProject({ id: 'p', name: 'P' })
  const s1 = await svc.getStatus('p')
  const s2 = await svc.getStatus('p')
  assert.deepEqual(s1, s2)
  assert.equal(s1.summary, '尚未开始')
  assert.notEqual(await sources.statuses.get(statusId('p')), null)
})

test('驾驶舱服务：同持有者续约 token 递增且只留一条 active；放租约清任务持有者', async () => {
  const { svc, sources } = makeServiceWithSources()
  await svc.registerProject({ id: 'p', name: 'P' })
  const task = await svc.createTask({ projectId: 'p', goal: 'g', face: 'project' })

  const l1 = await svc.claim(task.id, { tool: 'codebuddy', host: 'mac' })
  const l2 = await svc.claim(task.id, { explicit: 'codebuddy@mac' })
  assert.equal(l2.token, l1.token + 1)
  assert.equal((await sources.leases.get(l1.id))?.status, 'released')
  const active = (await sources.leases.list({ where: { taskId: task.id } })).rows
    .filter((l) => l.status === 'active')
  assert.equal(active.length, 1)
  assert.equal((await svc.getTask(task.id))?.holder, 'codebuddy@mac')

  await svc.release(task.id, { explicit: 'codebuddy@mac' })
  assert.equal((await svc.getTask(task.id))?.holder, undefined)
  const l3 = await svc.claim(task.id, { explicit: 'codebuddy@mac' })
  assert.equal(l3.token, l2.token + 1, '释放后重新领取 token 仍单调递增')
})

test('驾驶舱服务：租约过期后新持有者接管，旧租约标记 taken-over', async () => {
  let now = 1_000_000
  const { svc, sources } = makeServiceWithSources({ now: () => now })
  await svc.registerProject({ id: 'p', name: 'P' })
  const task = await svc.createTask({ projectId: 'p', goal: 'g', face: 'project' })
  const l1 = await svc.claim(task.id, { tool: 'a' })
  assert.equal(l1.token, 1)

  now += 3 * 24 * 60 * 60 * 1000 + 1 // ready 的租约 TTL 为 3 天
  const l2 = await svc.claim(task.id, { tool: 'b' })
  assert.equal(l2.token, 2)
  assert.equal(l2.holder, 'b')
  assert.equal((await sources.leases.get(l1.id))?.status, 'taken-over')
  assert.equal((await svc.getTask(task.id))?.holder, 'b')
})

test('驾驶舱服务：简报只给活跃任务与在场工作区，且跨项目隔离', async () => {
  const { svc, sources } = makeServiceWithSources()
  await svc.registerProject({ id: 'a', name: 'A' })
  await svc.registerProject({ id: 'b', name: 'B' })

  await svc.createTask({ projectId: 'a', goal: 'ready', face: 'project' })
  const done = await svc.createTask({ projectId: 'a', goal: 'done', face: 'project' })
  const archived = await svc.createTask({ projectId: 'a', goal: 'archived', face: 'project' })
  await svc.createTask({ projectId: 'b', goal: 'B 的任务', face: 'project' })
  // §5 未定义任务状态迁移服务方法，测试中直接经端口把任务推进到终态。
  await sources.tasks.save({ ...done, status: 'done' })
  await sources.tasks.save({ ...archived, status: 'archived' })

  await svc.checkin('a', { id: 'wa', device: 'mac', branch: 'main', doing: 'A', sessions: 1 })
  await svc.checkin('b', { id: 'wb', device: 'linux', branch: 'main', doing: 'B', sessions: 1 })

  const brief = await svc.brief('a')
  assert.deepEqual(brief.activeTasks.map((t) => t.goal), ['ready'])
  assert.equal((await svc.listWorkspaces('a')).length, 1)
  assert.equal(brief.workspaces.length, 1)
  assert.equal(brief.workspaces[0]!.id, 'wa')
})

test('驾驶舱服务：服务登记与项目配置（自包含直写值 + 下发 env）', async () => {
  const svc = makeService()
  await svc.registerProject({ id: 'p', name: '项目P' })

  const s = await svc.registerService({ name: 'OSS', kind: 'storage', secret: 'abc' })
  assert.equal((await svc.listServices()).length, 1)
  assert.equal((await svc.updateService(s.id, { secret: 'def' })).secret, 'def')
  await svc.removeService(s.id)
  assert.equal((await svc.listServices()).length, 0)

  await svc.setConfigItem('p', { key: 'DATABASE_URL', label: '数据库', value: 'mysql://x' })
  await svc.setConfigItem('p', { key: 'MAIL_KEY', label: '邮件', value: 'm1' })
  const cfg = await svc.getProjectConfig('p')
  assert.equal(cfg.items.length, 2)
  await svc.setConfigItem('p', { key: 'MAIL_KEY', label: '邮件', value: 'm2' })
  assert.equal((await svc.getProjectConfig('p')).items.find((i) => i.key === 'MAIL_KEY')?.value, 'm2')
  const payload = await svc.buildConfig('p')
  assert.deepEqual(payload.config, { DATABASE_URL: 'mysql://x', MAIL_KEY: 'm2' })
  assert.equal(payload.project.id, 'p')
  assert.ok(payload.cacheDays > 0 && payload.graceDays > 0)
  await svc.removeConfigItem('p', 'MAIL_KEY')
  assert.equal((await svc.getProjectConfig('p')).items.length, 1)
  await assert.rejects(
    () => svc.setConfigItem('p', { key: 'bad key', label: '', value: 'x' }),
    /不合法/,
  )
})

test('驾驶舱服务：按名称查项目、状态机推进任务、签退工作区', async () => {
  const { svc } = makeServiceWithSources()
  await svc.registerProject({ id: 'p', name: '中文项目名' })
  assert.equal((await svc.findProject('中文项目名'))?.id, 'p')
  assert.equal((await svc.findProject('p'))?.id, 'p')
  assert.equal(await svc.findProject('不存在'), null)

  const t = await svc.createTask({ projectId: 'p', goal: 'g', face: 'project' })
  await svc.updateTask(t.id, { status: 'doing', holder: 'me' })
  assert.equal((await svc.getTask(t.id))?.status, 'doing')
  await svc.updateTask(t.id, { status: 'done' })
  assert.equal((await svc.getTask(t.id))?.holder, undefined)
  await assert.rejects(() => svc.updateTask(t.id, { status: 'verifying' }), /不允许/)

  const ws = await svc.checkin('p', { id: 'w1', device: 'mac', branch: 'main', doing: 'x', sessions: 1 })
  assert.equal((await svc.checkout('p', ws.id)).left, true)
  assert.equal((await svc.listWorkspaces('p')).length, 0)
})

test('驾驶舱服务：项目总览一次返回状态/活跃任务/工作区/最后活动', async () => {
  const { svc } = makeServiceWithSources()
  await svc.registerProject({ id: 'a', name: 'A' })
  await svc.registerProject({ id: 'b', name: 'B' })
  await svc.createTask({ projectId: 'a', goal: 'g', face: 'project' })
  await svc.checkin('a', { id: 'w1', device: 'mac', branch: 'main', doing: 'x', sessions: 1 })
  await svc.log('a', 'me', '开工')

  const rows = await svc.listOverviews()
  assert.equal(rows.length, 2)
  const a = rows.find((r) => r.project.id === 'a')!
  assert.equal(a.status.summary, '尚未开始')
  assert.equal(a.activeTaskCount, 1)
  assert.equal(a.workspaceCount, 1)
  assert.ok(a.lastLogAt)
})

test('驾驶舱服务：日志写入时惰性清理，只保留最近 100 条', async () => {
  let now = 1_000_000
  const { svc, sources } = makeServiceWithSources({ now: () => now })
  await svc.registerProject({ id: 'p', name: 'P' })
  for (let i = 0; i < 105; i++) {
    now += 1
    await svc.log('p', 'me', `L${i}`)
  }
  const rows = (await sources.logs.list()).rows
  assert.equal(rows.length, 100)
  assert.equal(rows.some((l) => l.message === 'L0'), false)
  assert.equal(rows.some((l) => l.message === 'L104'), true)
})
