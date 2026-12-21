/**
 * 多会话并行协作契约：租约 fencing token / 续约 / 过期接管 / 释放 / 强制释放、
 * 进展记录（只增、关联任务必须带有效 token）、决策追加。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Artifact } from '@kernel/domain/artifact.ts'
import { createDashboardService } from '../shared/app/service.ts'
import { MemSource } from './_mem-source.ts'
import { UlidGenerator } from '@kernel/defaults/id.ts'
import type { Clock } from '@kernel/ports/clock.ts'
import type {
  ControlPlane, Credential, HelpDoc, LedgerCategoryReg, LedgerEntry, Project, ConfigEntry, RuntimeIndex, ServiceBinding,
  ServiceHistory, ServiceSecret, CurrentStatus, Decision, Lease, LogEntry, Task, Workspace, ProgressEntry,
} from '../shared/domain/types.ts'

function makeSvc() {
  let t = 1_000_000
  const clock: Clock = { now: () => (t += 1000) }
  const audits: string[] = []
  const svc = createDashboardService({
    projects: new MemSource<Project>(), tasks: new MemSource<Task>(), leases: new MemSource<Lease>(),
    decisions: new MemSource<Decision>(), statuses: new MemSource<CurrentStatus>(), workspaces: new MemSource<Workspace>(),
    logs: new MemSource<LogEntry>(), services: new MemSource<ServiceSecret>(), serviceHistory: new MemSource<ServiceHistory>(),
    bindings: new MemSource<ServiceBinding>(), configs: new MemSource<ConfigEntry>(), credentials: new MemSource<Credential>(),
    helpdocs: new MemSource<HelpDoc>(), controlplanes: new MemSource<ControlPlane>(), runtimeIds: new MemSource<RuntimeIndex>(),
    ledger: new MemSource<LedgerEntry>(), ledgerCategories: new MemSource<LedgerCategoryReg>(), artifacts: new MemSource<Artifact>(),
    progress: new MemSource<ProgressEntry>(), ids: new UlidGenerator(), clock,
    audit: async (action, label) => { audits.push(`${action}:${label}`) },
  })
  return { svc, clock, audits, advance: (ms: number) => { t += ms } }
}

test('租约：领取拿单调 token、写任务必须带有效 token；范围重叠只给软提示不硬锁', async () => {
  const { svc } = makeSvc()
  const p = await svc.registerProject({ name: '并行项目' })
  const a = await svc.createTask({ projectId: p.id, goal: '改服务层', scope: 'cockpit/service.ts' })
  const b = await svc.createTask({ projectId: p.id, goal: '改配置页', scope: 'ProjectConfigPage.tsx' })
  const c = await svc.createTask({ projectId: p.id, goal: '也改服务层', scope: 'service.ts' })

  const heldA = await svc.claim(a.id, { explicit: '会话A' })
  assert.equal(heldA.token, 1)
  assert.equal(heldA.snapshot.project.id, p.id, '领取时返回协作快照')
  assert.equal(heldA.snapshot.activeTasks.some((t) => t.id === a.id), true)
  assert.equal((await svc.getTask(a.id))?.holder, '会话A')

  const heldB = await svc.claim(b.id, { explicit: '会话A' })
  const heldC = await svc.claim(c.id, { explicit: '会话A' })
  assert.equal(heldB.token, 1)
  assert.equal(heldC.token, 1)
  // 另起一个重叠范围的任务，领取时提示但与不同持有者互不硬锁（只占各自任务）
  const d = await svc.createTask({ projectId: p.id, goal: '也改服务层2', scope: 'service.ts' })
  const heldD = await svc.claim(d.id, { explicit: '会话A' })
  assert.equal(heldD.warnings.some((w) => w.includes('也改服务层')), true)

  // 不同会话抢同一任务：拒绝
  await assert.rejects(() => svc.claim(a.id, { explicit: '会话B' }), /已被 会话A 持有/)
  // 无 token / 错 token 改任务：拒绝；带对 token：通过
  await assert.rejects(() => svc.updateTask(a.id, { nextStep: '继续' }), /请先释放租约或携带有效租约编号/)
  await assert.rejects(() => svc.updateTask(a.id, { nextStep: '继续', leaseToken: 999 }), /租约已失效/)
  const updated = await svc.updateTask(a.id, { nextStep: '继续', leaseToken: heldA.token })
  assert.equal(updated.nextStep, '继续')
})

test('续约、释放、过期接管、强制释放：旧 token 一律被拒绝', async () => {
  const { svc, advance, audits } = makeSvc()
  const p = await svc.registerProject({ name: '并行项目2' })
  const t = await svc.createTask({ projectId: p.id, goal: '长任务', scope: 'a.ts' })

  const first = await svc.claim(t.id, { explicit: '会话A' })
  const renewed = await svc.renewLease(t.id, first.token, 7 * 24 * 60 * 60 * 1000)
  assert.equal(renewed.token, first.token)
  assert.ok(renewed.expiresAt > first.expiresAt)
  await assert.rejects(() => svc.renewLease(t.id, 999), /租约已失效/)

  // 过期后别的会话可接管，token 递增；旧会话令牌立即作废
  advance(8 * 24 * 60 * 60 * 1000)
  const second = await svc.claim(t.id, { explicit: '会话B' })
  assert.equal(second.token, 2)
  assert.equal((await svc.getTask(t.id))?.holder, '会话B')
  await assert.rejects(() => svc.updateTask(t.id, { nextStep: '旧会话写入', leaseToken: first.token }), /租约已失效/)
  const ok = await svc.updateTask(t.id, { nextStep: '新会话写入', leaseToken: second.token })
  assert.equal(ok.nextStep, '新会话写入')

  // 释放后任务可被重新领取，token 继续递增
  await svc.release(t.id, { explicit: '会话B' })
  assert.equal((await svc.getTask(t.id))?.holder, undefined)
  const third = await svc.claim(t.id, { explicit: '会话C' })
  assert.equal(third.token, 3)

  // 人工强制释放：清租约并留审计
  await svc.forceReleaseTask(t.id, 'agent')
  assert.equal((await svc.getTask(t.id))?.leaseToken, undefined)
  assert.equal(audits.some((a) => a.startsWith('tasks.forceRelease:')), true)
  // 人工释放后任务回到无租约状态，任意会话可重新领取或修改
  assert.equal((await svc.updateTask(t.id, { nextStep: '人工接管后继续' })).nextStep, '人工接管后继续')
})

test('进展记录与决策：只增不改；关联任务的写入必须带有效租约编号；快照包含近期进展/决策/活跃会话', async () => {
  const { svc } = makeSvc()
  const p = await svc.registerProject({ name: '并行项目3' })
  const t = await svc.createTask({ projectId: p.id, goal: '接任务', scope: 'x.ts' })
  const held = await svc.claim(t.id, { explicit: '会话A' })

  await assert.rejects(
    () => svc.addProgress(p.id, { actor: '会话B', type: 'change', taskId: t.id, content: '无令牌修改', leaseToken: 999 }),
    /需要有效租约编号/,
  )
  const start = await svc.addProgress(p.id, { actor: '会话A', type: 'start', content: '开始工作', nextStep: '先看快照' })
  assert.equal(start.actor, '会话A')
  const change = await svc.addProgress(p.id, { actor: '会话A', type: 'change', taskId: t.id, content: '改了 service.ts', leaseToken: held.token })
  assert.equal(change.taskId, t.id)
  await assert.rejects(() => svc.addProgress(p.id, { actor: '会话A', type: 'bogus' as never, content: 'x' }), /进展类型不合法/)
  await assert.rejects(() => svc.addProgress(p.id, { actor: ' ', type: 'progress', content: 'x' }), /写入身份不能为空/)

  const d1 = await svc.addDecision(p.id, { title: '采用租约', content: '不要让多个会话静默互相覆盖', actor: '会话A' })
  assert.equal(d1.dec, 1)
  assert.equal(d1.actor, '会话A')
  const d2 = await svc.addDecision(p.id, { title: '更正', content: '补充说明', actor: '会话B', refDec: d1.dec })
  assert.equal(d2.dec, 2)
  assert.equal(d2.refDec, 1)

  await svc.checkin(p.id, { id: 'ws-a', device: 'mac', branch: 'feat/a', doing: '改服务层', sessions: 1 })
  const brief = await svc.brief(p.id)
  assert.equal(brief.recentProgress.length, 3) // 领取自动记 start + 两条手动进展
  assert.equal(brief.recentProgress[0]!.content, '改了 service.ts')
  assert.equal(brief.recentDecisions.length, 2)
  assert.equal(brief.activeSessions.length, 1)
  assert.equal((await svc.listProgress(p.id)).length, 3)

  // 关闭任务释放租约并可继续写进展（任务不再持有租约）
  await svc.updateTask(t.id, { status: 'done', leaseToken: held.token })
  const closed = await svc.getTask(t.id)
  assert.equal(closed?.holder, undefined)
  assert.equal(closed?.leaseToken, undefined)
  await svc.addProgress(p.id, { actor: '会话A', type: 'handoff', taskId: t.id, content: '已交付' })
})

test('固定协作流：读现场 → startWork 自动开工留痕 → update → finishWork 收尾交接', async () => {
  const { svc } = makeSvc()
  const p = await svc.registerProject({ name: '一句话开工项目', repo: 'git@x/flow.git' })
  // 初始状态自带下一步 → 不带 goal 自动按 next 建任务并领取
  const first = await svc.startWork(p.id, { actor: '设备B-AI', scope: 'service.ts' })
  assert.equal(first.source, 'next')
  assert.equal(first.created, true)
  assert.equal(first.holder, '设备B-AI')
  assert.equal(first.task.status, 'doing')
  let progress = await svc.listProgress(p.id)
  assert.equal(progress.length, 1)
  assert.match(progress[0]!.content, /领取任务/)

  // 带 token 更新状态与下一步，自动记进展
  await svc.updateTask(first.task.id, { status: 'doing', nextStep: '补测试', leaseToken: first.token, actor: '设备B-AI' })
  progress = await svc.listProgress(p.id)
  assert.equal(progress.length, 2)
  assert.match(progress[0]!.content, /下一步：补测试/)

  // 投递一个 release 的 ready 任务 → 下一个 AI 不带 goal 自动领取它
  const queued = await svc.createTask({ projectId: p.id, goal: '待接任务', nextStep: '开始排查' })
  const second = await svc.startWork(p.id, { actor: '设备C-AI' })
  assert.equal(second.source, 'task')
  assert.equal(second.task.id, queued.id)
  assert.equal(second.created, false)

  // 收尾交接：完成任务、更新当前状态、写交接进展、释放占用
  const finished = await svc.finishWork(first.task.id, {
    actor: '设备B-AI', token: first.token, summary: '已修完 service', nextStep: '等复核', next: '设备C 复核',
  })
  assert.equal(finished.task.status, 'done')
  assert.equal(finished.task.holder, undefined)
  assert.equal(finished.status.summary, '已修完 service')
  assert.equal(finished.status.next, '设备C 复核')
  const brief = await svc.brief(p.id)
  assert.equal(brief.status.next, '设备C 复核')
  assert.ok(brief.recentProgress[0]!.content.includes('已修完 service'))
  assert.equal(brief.recentProgress[0]!.type, 'handoff')
  // 旧 token 不能再改已收尾任务
  await assert.rejects(() => svc.updateTask(first.task.id, { nextStep: '偷改', leaseToken: first.token, actor: '另一个' }))
})
