import type { Artifact } from '@kernel/domain/artifact.ts'
/** 信息流水 ledger（005 v2 类别先行）：类别说明必填、流水按类别 ID 关联、未知类别写入被程序护栏拒绝。 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDashboardService } from '../shared/app/service.ts'
import { categoryId } from '../shared/domain/ledger.ts'
import { MemSource } from './_mem-source.ts'
import { UlidGenerator } from '@kernel/defaults/id.ts'
import type { Clock } from '@kernel/ports/clock.ts'
import type {
  ControlPlane, Credential, CurrentStatus, Decision, HelpDoc, LedgerCategoryReg, LedgerEntry, Lease, LogEntry, ServiceBinding,
  ServiceHistory,
  Project, ProjectConfig, ConfigEntry, RuntimeIndex, ServiceSecret, Task, Workspace,
} from '../shared/domain/types.ts'

/** 递增假时钟：保证每条流水时间严格递增，排序断言不依赖毫秒巧合 */
function makeSvc() {
  let t = 0
  const clock: Clock = { now: () => (t += 1000) }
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
    ledgerCategories: new MemSource<LedgerCategoryReg>(), artifacts: new MemSource<Artifact>(),
    ids: new UlidGenerator(), clock,
  })
}

test('类别登记：说明必填、重名拒绝、注册表记录说明与计数', async () => {
  const svc = makeSvc()
  await assert.rejects(() => svc.addLedgerCategory('决策', ''), /必须附说明/)
  await assert.rejects(() => svc.addLedgerCategory('', '有说明没名字'), /类别名不能为空/)
  const reg = await svc.addLedgerCategory('决策', '拍板事项与口径变化，summary 一句话，content 放细节与出处')
  assert.equal(reg.name, '决策')
  assert.ok(reg.id.startsWith('cat_'))
  assert.ok(reg.description.includes('细节'))
  await assert.rejects(() => svc.addLedgerCategory('决策', '再建一次'), /已登记/)
})

test('写入护栏：未知类别 append 被拒，错误信息带现有类别与建类指引', async () => {
  const svc = makeSvc()
  await svc.addLedgerCategory('决策', '拍板事项')
  await assert.rejects(
    () => svc.appendLedger({ projectId: 'global', category: '部署', summary: 'x' }),
    (err: Error) => {
      assert.ok(err.message.includes('未知类别"部署"'))
      assert.ok(err.message.includes('ledger.category.add'))
      assert.ok(err.message.includes('决策'))
      return true
    },
  )
})

test('建类后写入成功：流水按类别 ID 存储，检索按类别名过滤并关联出名字', async () => {
  const svc = makeSvc()
  await svc.addLedgerCategory('决策', '拍板事项')
  const entry = await svc.appendLedger({
    projectId: 'global',
    category: '决策',
    subject: 'cockpit',
    summary: '拍板信息流水先行机制',
    content: '详见 005 决策文档',
  }, 'AI')
  assert.equal(entry.category, categoryId('决策')) // 范式：条目存类别外键
  const hit = await svc.searchLedger({ category: '决策' })
  assert.equal(hit.length, 1)
  assert.equal(hit[0]!.id, entry.id)
  assert.equal(hit[0]!.categoryName, '决策') // 展示层关联，不冗余存储
  const cats = await svc.listLedgerCategories()
  assert.equal(cats.length, 1)
  assert.equal(cats[0]!.count, 1)
  await svc.appendLedger({ projectId: 'global', category: '决策', summary: '第二条' })
  assert.equal((await svc.listLedgerCategories())[0]!.count, 2)
})

test('关键词命中摘要头或正文，未命中返回空', async () => {
  const svc = makeSvc()
  await svc.addLedgerCategory('问题', '线上问题记录')
  await svc.addLedgerCategory('部署', '部署事件')
  await svc.appendLedger({ projectId: 'global', category: '问题', summary: '热铁盒订阅过期', content: '线上跑旧版，换站需要目标服务器。' })
  await svc.appendLedger({ projectId: 'global', category: '部署', summary: 'full-server 冒烟通过', content: '本机可读云端数据。' })
  assert.equal((await svc.searchLedger({ q: '订阅' })).length, 1)
  assert.equal((await svc.searchLedger({ q: '冒烟' })).length, 1)
  assert.equal((await svc.searchLedger({ q: '不存在的词' })).length, 0)
})

test('多选筛选：同一维度 OR、维度间 AND（类别多选 + 状态多选）', async () => {
  const svc = makeSvc()
  await svc.addLedgerCategory('开发', '开发过程')
  await svc.addLedgerCategory('部署', '部署事件')
  await svc.addLedgerCategory('问题', '问题记录')
  await svc.appendLedger({ projectId: 'global', category: '开发', summary: 'a', status: 'open' })
  await svc.appendLedger({ projectId: 'global', category: '部署', summary: 'b', status: 'done' })
  await svc.appendLedger({ projectId: 'global', category: '问题', summary: 'c', status: 'doing' })
  assert.deepEqual((await svc.searchLedger({ categories: ['开发', '部署'] })).map((r) => r.summary).sort(), ['a', 'b'])
  assert.deepEqual((await svc.searchLedger({ categories: ['开发', '部署'], statuses: ['open'] })).map((r) => r.summary), ['a'])
  assert.deepEqual((await svc.searchLedger({ statuses: ['done', 'doing'] })).map((r) => r.summary).sort(), ['b', 'c'])
  // 维度间任一满足：类别命中或状态命中都返回
  assert.deepEqual(
    (await svc.searchLedger({ categories: ['部署'], statuses: ['open'], filterLogic: 'or' })).map((r) => r.summary).sort(),
    ['a', 'b'],
  )
  // 项目/关键词等固定条件仍与 OR 组取交集
  assert.deepEqual(
    (await svc.searchLedger({ categories: ['部署'], statuses: ['open'], filterLogic: 'or', q: '不存在的词' })).length,
    0,
  )
})

test('按主体过滤：subject 缺省落为 global', async () => {
  const svc = makeSvc()
  await svc.addLedgerCategory('开发', '开发过程事件')
  await svc.appendLedger({ projectId: 'global', category: '开发', summary: '无主体登记' })
  await svc.appendLedger({ projectId: 'global', category: '开发', subject: 'cockpit', summary: '有主体登记' })
  assert.equal((await svc.searchLedger({ subject: 'cockpit' })).length, 1)
  assert.equal((await svc.searchLedger({ subject: 'global' })).length, 1)
})

test('审计字段：by 记录登记者；rule.set 对未登记类别拒绝', async () => {
  const svc = makeSvc()
  await svc.addLedgerCategory('开发', '开发过程事件')
  const e = await svc.appendLedger({ projectId: 'global', category: '开发', summary: 'x' }, 'AI')
  assert.equal(e.by, 'AI')
  assert.equal((await svc.appendLedger({ projectId: 'global', category: '开发', summary: 'y' })).by, '未知')
  await assert.rejects(() => svc.setLedgerRule('不存在的类', { kind: 'count', value: 2 }), /未知类别/)
})

test('条数规则：写入惰性清理，只清本类、保留最新 N 条', async () => {
  const svc = makeSvc()
  await svc.addLedgerCategory('开发', '开发过程事件')
  await svc.addLedgerCategory('部署', '部署事件')
  await svc.setLedgerRule('开发', { kind: 'count', value: 2 })
  for (let i = 0; i < 5; i++) await svc.appendLedger({ projectId: 'global', category: '开发', subject: 'cockpit', summary: `第 ${i} 条` })
  await svc.appendLedger({ projectId: 'global', category: '部署', summary: '别的类别不受影响' })
  const rows = await svc.searchLedger({ category: '开发', limit: 10 })
  assert.equal(rows.length, 2)
  assert.ok(rows[0]!.summary.includes('4'))
  assert.equal((await svc.searchLedger({ category: '部署' })).length, 1)
})

test('天数规则：sweep 清扫过期流水，days 规则不依赖写入', async () => {
  let t = Date.now()
  const svc = createDashboardService({
    projects: new MemSource<Project>(), tasks: new MemSource<Task>(), leases: new MemSource<Lease>(),
    decisions: new MemSource<Decision>(), statuses: new MemSource<CurrentStatus>(), workspaces: new MemSource<Workspace>(),
    logs: new MemSource<LogEntry>(), services: new MemSource<ServiceSecret>(), serviceHistory: new MemSource<ServiceHistory>(),
    bindings: new MemSource<ServiceBinding>(), configs: new MemSource<ConfigEntry>(), credentials: new MemSource<Credential>(),
    helpdocs: new MemSource<HelpDoc>(), controlplanes: new MemSource<ControlPlane>(), runtimeIds: new MemSource<RuntimeIndex>(),
    ledger: new MemSource<LedgerEntry>(), ledgerCategories: new MemSource<LedgerCategoryReg>(), artifacts: new MemSource<Artifact>(),
    ids: new UlidGenerator(), clock: { now: () => (t += 1000) },
  })
  await svc.addLedgerCategory('部署', '部署事件')
  await svc.appendLedger({ projectId: 'global', category: '部署', summary: '旧记录' })
  await svc.setLedgerRule('部署', { kind: 'days', value: 7 })
  // 时间推进 30 天后 sweep：旧记录应被清掉
  t += 30 * 24 * 60 * 60 * 1000
  const r = await svc.sweepLedger()
  assert.equal(r.removed, 1)
  assert.equal((await svc.searchLedger({ category: '部署' })).length, 0)
})

// ---------- 清扫孤儿防护（RESTRICT：被 refId 引用的原条保留，跟进不悬空） ----------

test('count 规则：被 refId 引用的原条跳过清扫，未引用候选照删（append 自带清扫）', async () => {
  const svc = makeSvc()
  await svc.addLedgerCategory('问题', '线上问题记录')
  await svc.addLedgerCategory('协作留言', '对原条的跟进')
  await svc.setLedgerRule('问题', { kind: 'count', value: 2 })
  const a = await svc.appendLedger({ projectId: 'global', category: '问题', summary: 'a' })
  await svc.appendLedger({ projectId: 'global', category: '问题', summary: 'b' })
  await svc.replyLedger(a.id, { summary: '跟进 a' }, 'AI')
  // append c 触发自动清扫：候选 [b, a]，a 被引用 → b 删、a 保
  await svc.appendLedger({ projectId: 'global', category: '问题', summary: 'c' })
  // append d 触发自动清扫：候选 [c, a]，a 被引用 → c 留在窗口内、a 保
  await svc.appendLedger({ projectId: 'global', category: '问题', summary: 'd' })
  const left = await svc.searchLedger({ category: '问题', limit: 10 })
  // b（未引用的旧条）被清掉；a（被引用）越过保留窗口仍在
  assert.deepEqual(left.map((r) => r.summary[0]).sort(), ['a', 'c', 'd'])
  // 跟进条还在，且 refId 指向的原条仍存在——不悬空
  const reply = await svc.searchLedger({ q: '跟进 a' })
  assert.equal(reply.length, 1)
  assert.ok(await svc.searchLedger({ q: '' }).then((rows) => rows.some((r) => r.id === reply[0]!.refId)))
})

test('days 规则：被引用的过期原条保留，未引用的过期条照删', async () => {
  let t = Date.now()
  const svc = createDashboardService({
    projects: new MemSource<Project>(), tasks: new MemSource<Task>(), leases: new MemSource<Lease>(),
    decisions: new MemSource<Decision>(), statuses: new MemSource<CurrentStatus>(), workspaces: new MemSource<Workspace>(),
    logs: new MemSource<LogEntry>(), services: new MemSource<ServiceSecret>(), serviceHistory: new MemSource<ServiceHistory>(),
    bindings: new MemSource<ServiceBinding>(), configs: new MemSource<ConfigEntry>(), credentials: new MemSource<Credential>(),
    helpdocs: new MemSource<HelpDoc>(), controlplanes: new MemSource<ControlPlane>(), runtimeIds: new MemSource<RuntimeIndex>(),
    ledger: new MemSource<LedgerEntry>(), ledgerCategories: new MemSource<LedgerCategoryReg>(), artifacts: new MemSource<Artifact>(),
    ids: new UlidGenerator(), clock: { now: () => (t += 1000) },
  })
  await svc.addLedgerCategory('部署', '部署事件')
  await svc.addLedgerCategory('协作留言', '对原条的跟进')
  await svc.setLedgerRule('部署', { kind: 'days', value: 7 })
  const a = await svc.appendLedger({ projectId: 'global', category: '部署', summary: '被引用的旧记录' })
  await svc.appendLedger({ projectId: 'global', category: '部署', summary: '普通旧记录' })
  await svc.replyLedger(a.id, { summary: '跟进被引用条' }, 'AI')
  t += 30 * 24 * 60 * 60 * 1000
  // 两条都过期：被引用的 a 保留，普通条删除
  const r = await svc.sweepLedger()
  assert.equal(r.removed, 1)
  const left = await svc.searchLedger({ category: '部署' })
  assert.equal(left.length, 1)
  assert.ok(left[0]!.summary.includes('被引用'))
})

test('悬空自检：refId 指向的原条消失时，清扫自动登记问题缺陷且幂等', async () => {
  let t = Date.now()
  const ledgerSource = new MemSource<LedgerEntry>()
  const svc = createDashboardService({
    projects: new MemSource<Project>(), tasks: new MemSource<Task>(), leases: new MemSource<Lease>(),
    decisions: new MemSource<Decision>(), statuses: new MemSource<CurrentStatus>(), workspaces: new MemSource<Workspace>(),
    logs: new MemSource<LogEntry>(), services: new MemSource<ServiceSecret>(), serviceHistory: new MemSource<ServiceHistory>(),
    bindings: new MemSource<ServiceBinding>(), configs: new MemSource<ConfigEntry>(), credentials: new MemSource<Credential>(),
    helpdocs: new MemSource<HelpDoc>(), controlplanes: new MemSource<ControlPlane>(), runtimeIds: new MemSource<RuntimeIndex>(),
    ledger: ledgerSource, ledgerCategories: new MemSource<LedgerCategoryReg>(), artifacts: new MemSource<Artifact>(),
    ids: new UlidGenerator(), clock: { now: () => (t += 1000) },
  })
  await svc.addLedgerCategory('部署', '部署事件')
  await svc.addLedgerCategory('协作留言', '对原条的跟进')
  await svc.addLedgerCategory('问题缺陷', '现象四段式记录')
  const a = await svc.appendLedger({ projectId: 'global', category: '部署', summary: '原条' })
  await svc.replyLedger(a.id, { summary: '跟进 a' }, 'AI')
  // 模拟并发竞态：绕过清扫直接删原条，制造悬空
  await ledgerSource.remove(a.id)
  await svc.sweepLedger()
  const defects = await svc.searchLedger({ category: '问题缺陷', q: '跟进悬空' })
  assert.equal(defects.length, 1)
  assert.ok(defects[0]!.summary.includes(a.id))
  // 再跑一遍清扫：同一条悬空不重复登记
  await svc.sweepLedger()
  assert.equal((await svc.searchLedger({ category: '问题缺陷', q: '跟进悬空' })).length, 1)
})

test('解绑规则 = 永久保留；最新在前、limit 截断生效', async () => {
  const svc = makeSvc()
  await svc.addLedgerCategory('问题', '线上问题记录')
  await svc.setLedgerRule('问题', { kind: 'count', value: 1 })
  await svc.appendLedger({ projectId: 'global', category: '问题', summary: 'a' })
  await svc.setLedgerRule('问题', null)
  for (const s of ['b', 'c']) await svc.appendLedger({ projectId: 'global', category: '问题', summary: s })
  const rows = await svc.searchLedger({ category: '问题', limit: 10 })
  assert.equal(rows.length, 3)
  assert.ok(rows[0]!.summary.includes('c'))
  assert.equal((await svc.searchLedger({ category: '问题', limit: 1 })).length, 1)
})

// ---------- 协作闭环（状态单向推进 + refId 跟进 + 统计） ----------

test('状态只许前进可跳步：open→doing→done 合法，open→done 直接收口合法，回退/重复被拒', async () => {
  const svc = makeSvc()
  await svc.addLedgerCategory('任务待办', '目标/验收/唯一下一步三要素压缩一条')
  const e = await svc.appendLedger({ projectId: 'global', category: '任务待办', summary: '做协作闭环', status: 'open' })
  assert.equal(e.status, 'open')
  assert.equal((await svc.setLedgerStatus(e.id, 'doing')).status, 'doing')
  assert.equal((await svc.setLedgerStatus(e.id, 'done')).status, 'done')
  await assert.rejects(() => svc.setLedgerStatus(e.id, 'open'), /只许前进/)
  await assert.rejects(() => svc.setLedgerStatus(e.id, 'doing'), /只许前进/)
  // 跳步：open 直接收口（小事一步完成是常态）
  const quick = await svc.appendLedger({ projectId: 'global', category: '任务待办', summary: '小事直接收口', status: 'open' })
  assert.equal((await svc.setLedgerStatus(quick.id, 'done')).status, 'done')
  // 无状态条目也可补状态
  const plain = await svc.appendLedger({ projectId: 'global', category: '任务待办', summary: '忘了带状态' })
  assert.equal((await svc.setLedgerStatus(plain.id, 'open')).status, 'open')
  // 非法状态值在登记与推进时都被拒
  await assert.rejects(() => svc.appendLedger({ projectId: 'global', category: '任务待办', summary: 'x', status: 'won' as never }), /非法流水状态/)
  await assert.rejects(() => svc.setLedgerStatus(plain.id, 'won'), /非法流水状态/)
})

test('跟进：原条不存在拒绝；协作留言类未登记拒绝并给指引；回复挂 refId 按对话序汇聚', async () => {
  const svc = makeSvc()
  await svc.addLedgerCategory('问题缺陷', '现象/影响/定位/解决四段')
  const origin = await svc.appendLedger({ projectId: 'global', category: '问题缺陷', summary: '5173 掉线', status: 'open' })
  await assert.rejects(() => svc.replyLedger(origin.id, { summary: 'x' }), /协作留言"未登记/)
  await assert.rejects(() => svc.replyLedger('不存在的id', { summary: 'x' }), /不存在/)
  await svc.addLedgerCategory('协作留言', '对某条流水的跟进/追问，done = 被回复方确认')
  await svc.replyLedger(origin.id, { summary: '先查 vite 进程' }, 'AI-豆包')
  await svc.replyLedger(origin.id, { summary: '已重启恢复', content: '5173 回来了' }, 'AI-豆包')
  const replies = await svc.searchLedger({ category: '协作留言', limit: 10 })
  assert.equal(replies.length, 2)
  assert.ok(replies.every((r) => r.refId === origin.id))
  assert.ok(replies[0]!.summary.includes('已重启')) // 检索最新在前
  assert.equal(replies[0]!.by, 'AI-豆包')
  // 无关条目不混入
  await svc.appendLedger({ projectId: 'global', category: '问题缺陷', summary: '另一件事' })
  assert.equal((await svc.searchLedger({ category: '协作留言' })).length, 2)
})

test('统计：按类别名给出 open/doing/done/total，无状态条目只进 total', async () => {
  const svc = makeSvc()
  await svc.addLedgerCategory('任务待办', '任务卡压缩')
  await svc.addLedgerCategory('决策', '拍板口径')
  const t1 = await svc.appendLedger({ projectId: 'global', category: '任务待办', summary: 'a', status: 'open' })
  const t2 = await svc.appendLedger({ projectId: 'global', category: '任务待办', summary: 'b', status: 'open' })
  await svc.setLedgerStatus(t2.id, 'doing')
  await svc.setLedgerStatus(t1.id, 'done')
  await svc.appendLedger({ projectId: 'global', category: '任务待办', summary: 'c' }) // 无状态
  await svc.appendLedger({ projectId: 'global', category: '决策', summary: 'd' })
  const stats = await svc.ledgerStats()
  assert.deepEqual(stats['任务待办'], { open: 0, doing: 1, done: 1, total: 3 })
  assert.deepEqual(stats['决策'], { open: 0, doing: 0, done: 0, total: 1 })
})

test('类别说明修订：说明与 updatedAt 更新、计数读时聚合不受修订影响；空说明/未登记类别被拒', async () => {
  const svc = makeSvc()
  await svc.addLedgerCategory('决策', '旧说明')
  await svc.appendLedger({ projectId: 'global', category: '决策', summary: 'x' })
  const before = (await svc.listLedgerCategories())[0]!
  const after = await svc.updateLedgerCategory('决策', '新说明：summary 一句话口径，content 细节+出处（DEC 模式）')
  assert.ok(after.description.includes('DEC 模式'))
  const view = (await svc.listLedgerCategories())[0]!
  assert.equal(view.count, 1) // 计数从流水行实时聚合，修订只动说明不碰计数
  assert.equal(view.count, before.count)
  assert.ok(after.updatedAt >= before.updatedAt)
  await assert.rejects(() => svc.updateLedgerCategory('决策', ''), /说明不能为空/)
  await assert.rejects(() => svc.updateLedgerCategory('不存在的类', 'x'), /未知类别/)
})

test('按项目登记（第一维度）：projectId 必填，非 global 项目必须已在项目表登记；检索与统计按项目过滤', async () => {
  const svc = makeSvc()
  await svc.addLedgerCategory('开发记录', '开发留痕')
  await svc.addLedgerCategory('协作留言', '跨会话协作留言')
  // 不挂项目 → 拒绝（强制挂项目）
  await assert.rejects(() => svc.appendLedger({ category: '开发记录', summary: 'x' } as never), /必须挂项目/)
  // 未登记的项目 → 拒绝
  await assert.rejects(() => svc.appendLedger({ projectId: 'ghost', category: '开发记录', summary: 'x' }), /项目不存在/)
  // 登记项目后即可写入
  const p = await svc.registerProject({ id: 'cockpit', name: '驾驶舱' })
  await svc.appendLedger({ projectId: p.id, category: '开发记录', summary: '驾驶舱的流水' })
  await svc.appendLedger({ projectId: 'global', category: '开发记录', summary: '全局流水' })
  assert.equal((await svc.searchLedger({ projectId: 'cockpit' })).length, 1)
  assert.equal((await svc.searchLedger({ projectId: 'global' })).length, 1)
  assert.equal((await svc.searchLedger({ projectId: 'cockpit' }))[0]!.summary, '驾驶舱的流水')
  // 统计也按项目隔离
  const stats = await svc.ledgerStats('cockpit')
  assert.deepEqual(stats['开发记录'], { open: 0, doing: 0, done: 0, total: 1 })
  // 跟进继承原条所属项目
  const origin = (await svc.searchLedger({ projectId: 'cockpit' }))[0]!
  await svc.replyLedger(origin.id, { summary: '跟进一下' }, 'AI')
  const followups = await svc.searchLedger({ projectId: 'cockpit' })
  assert.equal(followups.length, 2)
  assert.ok(followups.every((f) => f.projectId === 'cockpit'))
})


test('台账服务端表格查询：分页/总数/多键排序/类别名映射', async () => {
  const svc = makeSvc()
  await svc.addLedgerCategory('开发', '开发过程')
  await svc.addLedgerCategory('部署', '部署事件')
  const a = await svc.appendLedger({ projectId: 'global', category: '开发', summary: 'a' })
  const b = await svc.appendLedger({ projectId: 'global', category: '部署', summary: 'b', status: 'open' })
  const c = await svc.appendLedger({ projectId: 'global', category: '开发', summary: 'c', status: 'done' })
  const page = await svc.searchLedgerPage({
    projectId: 'global',
    sort: [{ field: 'at', direction: 'asc' }],
    limit: 2,
    offset: 0,
  })
  assert.equal(page.total, 3)
  assert.equal(page.engine, 'memory')
  assert.deepEqual(page.rows.map((r) => r.id), [a.id, b.id])
  assert.equal(page.rows[0]!.categoryName, '开发')
  assert.equal(page.rows[1]!.categoryName, '部署')
  const second = await svc.searchLedgerPage({ projectId: 'global', sort: [{ field: 'at', direction: 'asc' }], limit: 2, offset: 2 })
  assert.equal(second.total, 3)
  assert.deepEqual(second.rows.map((r) => r.id), [c.id])
  // 多选 + OR 下推到服务端查询
  const filtered = await svc.searchLedgerPage({
    projectId: 'global',
    categories: ['部署'],
    statuses: ['done'],
    filterLogic: 'or',
  })
  assert.deepEqual(new Set(filtered.rows.map((r) => r.id)), new Set([b.id, c.id]))
  await assert.rejects(() => svc.searchLedgerPage({ sort: [{ field: 'bad', direction: 'asc' }] }), /不支持的台账排序字段/)
})

test('台账服务端分组查询：组标签可读、组游标不拆组、组内行带类别名', async () => {
  const svc = makeSvc()
  await svc.addLedgerCategory('开发', '开发过程')
  await svc.addLedgerCategory('部署', '部署事件')
  const a = await svc.appendLedger({ projectId: 'global', category: '开发', summary: 'a', status: 'open' })
  const b = await svc.appendLedger({ projectId: 'global', category: '部署', summary: 'b', status: 'done' })
  await svc.appendLedger({ projectId: 'global', category: '开发', summary: 'c', status: 'done' })
  const oneShot = await svc.searchLedgerGroups({ projectId: 'global', groupBy: 'category', limit: 100 })
  const labels = oneShot.groups.map((g) => g.label)
  assert.ok(labels.includes('开发'))
  assert.ok(labels.includes('部署'))
  const collected: typeof oneShot.groups = []
  let cursor: string | undefined
  for (let guard = 0; guard < 10; guard += 1) {
    const page = await svc.searchLedgerGroups({ projectId: 'global', groupBy: 'category', limit: 1, cursor })
    collected.push(...page.groups)
    cursor = page.nextCursor
    if (!cursor) break
  }
  assert.deepEqual(collected, oneShot.groups)
  const dev = oneShot.groups.find((g) => g.label === '开发')!
  assert.equal(dev.count, 2)
  assert.ok(dev.rows.every((r) => r.categoryName === '开发'))
  assert.deepEqual(new Set(dev.rows.map((r) => r.id)), new Set([a.id, (await svc.searchLedger({ projectId: 'global', q: 'c' }))[0]!.id]))
  const byStatus = await svc.searchLedgerGroups({ projectId: 'global', groupBy: 'status' })
  assert.ok(byStatus.groups.some((g) => g.label === '待办'))
  await assert.rejects(() => svc.searchLedgerGroups({ groupBy: 'nope' }), /不支持的分组字段/)
  assert.ok(b.id)
})

test('台账服务端全选键：只返回当前条件命中 id，不返回行数据', async () => {
  const svc = makeSvc()
  await svc.addLedgerCategory('开发', '开发过程')
  await svc.addLedgerCategory('部署', '部署事件')
  const a = await svc.appendLedger({ projectId: 'global', category: '开发', summary: 'a' })
  const b = await svc.appendLedger({ projectId: 'global', category: '部署', summary: 'b' })
  const result = await svc.searchLedgerKeys({ projectId: 'global', categories: ['部署'] })
  assert.deepEqual(result.ids, [b.id])
  assert.ok(!result.ids.includes(a.id))
  assert.equal(result.engine, 'memory')
})
