/** 服务边界的数据范围：项目行可见性在服务调用处一次判完，越界按 404（不泄露存在性）。 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ScopeSubject } from '@kernel/domain/scope.ts'
import { SERVICE_BINDINGS, canSeeProject, scopedService } from '../shared/app/scope-service.ts'

const admin: ScopeSubject = { actorId: 'u-admin', global: true, memberships: {} }
const member: ScopeSubject = { actorId: 'u-1', global: false, memberships: { project: ['cockpit'] } }
const outsider: ScopeSubject = { actorId: 'u-2', global: false, memberships: { project: [] } }

const tasks: Record<string, { id: string; projectId: string }> = {
  't-cockpit': { id: 't-cockpit', projectId: 'cockpit' },
  't-floor': { id: 't-floor', projectId: 'floorplan' },
}
const services = [
  { id: 'svc-cockpit', projectId: 'cockpit' },
  { id: 'svc-floor', projectId: 'floorplan' },
]
const ledger: Record<string, { id: string; projectId: string }> = {
  'l-cockpit': { id: 'l-cockpit', projectId: 'cockpit' },
  'l-floor': { id: 'l-floor', projectId: 'floorplan' },
}
const projects = [
  { id: 'cockpit', name: '驾驶舱' },
  { id: 'floorplan', name: '户型设计站' },
]
const artifacts: Record<string, { projectId: string }[]> = {
  'a-cockpit': [{ projectId: 'cockpit' }],
  'a-floor': [{ projectId: 'floorplan' }],
}

function fakeService() {
  const calls: string[] = []
  const svc = {
    async brief(projectId: string) { calls.push(`brief:${projectId}`); return { projectId } },
    async listTasks(projectId: string) { calls.push(`listTasks:${projectId}`); return { tasks: [] as string[], projectId } },
    async getTask(id: string) { return tasks[id] ?? null },
    async updateTask(id: string) { calls.push(`updateTask:${id}`); return { id } },
    async registerArtifact(input: { projectId: string }) { calls.push(`registerArtifact:${input.projectId}`); return { projectId: input.projectId } },
    async listAllProjectServices() { return services },
    async updateProjectService(id: string) { calls.push(`updateProjectService:${id}`); return { id } },
    async getLedgerEntry(id: string) { return ledger[id] ?? null },
    async setLedgerStatus(id: string) { calls.push(`setLedgerStatus:${id}`); return { id } },
    async artifactChain(rootId: string) { return artifacts[rootId] ?? [] },
    async listOverviews() { calls.push('listOverviews'); return [] },
    async searchLedger(query: { projectId?: string }) { calls.push(`searchLedger:${query.projectId ?? '-'}`); return [] },
    async findProject(ref: string) { return projects.find((p) => p.id === ref || p.name === ref) ?? null },
    async getProject(id: string) { return projects.find((p) => p.id === id) ?? null },
    async listProjects(ids?: readonly string[]) { calls.push('listProjects'); return ids ? projects.filter((p) => ids.includes(p.id)) : projects },
    async resolveRuntime(id: string) { return id === 'rt-cockpit' ? { project: { id: 'cockpit' }, expired: false } : null },
    async sweepLedger() { calls.push('sweepLedger'); return { removed: 0 } },
    async getHelpTree() { return { ok: true } },
  }
  return { svc, calls }
}

async function status(p: Promise<unknown>): Promise<number> {
  try {
    await p
    return 200
  } catch (error) {
    return (error as { status?: number }).status ?? 0
  }
}

test('项目行可见性：管理员全量、成员只看自己的、无关系或空主体一律不可见', () => {
  assert.equal(canSeeProject(admin, 'floorplan'), true)
  assert.equal(canSeeProject(member, 'cockpit'), true)
  assert.equal(canSeeProject(member, 'floorplan'), false)
  assert.equal(canSeeProject(outsider, 'cockpit'), false)
  assert.equal(canSeeProject(null, 'cockpit'), false, '缺少主体失败关闭')
  assert.equal(canSeeProject(member, ''), false)
})

test('按项目 id 的方法：越界 404 且不触达原服务', async () => {
  const { svc, calls } = fakeService()
  const asMember = scopedService(svc as never, member)

  assert.deepEqual(await asMember.brief('cockpit'), { projectId: 'cockpit' })
  assert.equal(await status(asMember.brief('floorplan')), 404)
  assert.deepEqual(calls, ['brief:cockpit'], '越界调用必须在服务方法之前被拦下')

  assert.equal(await status(scopedService(svc as never, null).brief('cockpit')), 404, '公开入口不认项目数据')
  assert.equal(await status(scopedService(svc as never, admin).brief('floorplan')), 200)
})

test('按任务 id 的方法：先查所属项目再判', async () => {
  const { svc, calls } = fakeService()
  const asMember = scopedService(svc as never, member)
  await asMember.updateTask('t-cockpit', {})
  assert.equal(await status(asMember.updateTask('t-floor', {})), 404)
  assert.equal(await status(asMember.updateTask('t-missing', {})), 404)
  assert.deepEqual(calls, ['updateTask:t-cockpit'])
})

test('入参项目：交付物登记不能挂到别人项目下', async () => {
  const { svc, calls } = fakeService()
  const asMember = scopedService(svc as never, member)
  const artifact = { role: 'builder', summary: '测试交付物', kind: 'code', uri: 'git:abc' }
  assert.deepEqual(await asMember.registerArtifact({ ...artifact, projectId: 'cockpit' } as never), { projectId: 'cockpit' })
  assert.equal(await status(asMember.registerArtifact({ ...artifact, projectId: 'floorplan' } as never)), 404)
  assert.deepEqual(calls, ['registerArtifact:cockpit'], '越界登记必须在服务方法之前被拦下')
})

test('按服务 id / 流水 id / 交付物根 id 的方法：都折算到所属项目', async () => {
  const { svc } = fakeService()
  const asMember = scopedService(svc as never, member)
  assert.equal(await status(asMember.updateProjectService('svc-cockpit', {})), 200)
  assert.equal(await status(asMember.updateProjectService('svc-floor', {})), 404)
  assert.equal(await status(asMember.updateProjectService('svc-missing', {})), 404)
  assert.equal(await status(asMember.setLedgerStatus('l-cockpit', 'done')), 200)
  assert.equal(await status(asMember.setLedgerStatus('l-floor', 'done')), 404)
  assert.equal(await status(asMember.artifactChain('a-cockpit').then(() => undefined)), 200)
  assert.equal(await status(asMember.artifactChain('a-floor').then(() => undefined)), 404)
  assert.equal(await status(asMember.artifactChain('a-missing').then(() => undefined)), 404)
})

test('可选项目 / 跨项目聚合：无项目时只对全量主体放行', async () => {
  const { svc } = fakeService()
  const asMember = scopedService(svc as never, member)
  assert.equal(await status(asMember.searchLedger({ projectId: 'cockpit' })), 200)
  assert.equal(await status(asMember.searchLedger({ projectId: 'floorplan' })), 404)
  assert.equal(await status(asMember.searchLedger({})), 403, '跨项目检索对成员不可用')
  assert.equal(await status(asMember.listOverviews()), 403)
  assert.equal(await status(scopedService(svc as never, admin).listOverviews()), 200)
  assert.equal(await status(asMember.sweepLedger()), 403, '流水清理会影响所有项目：成员不可用')
  assert.equal(await status(scopedService(svc as never, admin).sweepLedger()), 200)
})

test('项目查询与运行标识：按名字/id 命中后照样判范围，全量清单只给全量主体', async () => {
  const { svc } = fakeService()
  const asMember = scopedService(svc as never, member)
  assert.deepEqual(await asMember.getProject('cockpit'), { id: 'cockpit', name: '驾驶舱' })
  assert.equal(await status(asMember.getProject('floorplan')), 404)
  assert.equal(await status(asMember.findProject('户型设计站')), 404, '按名字查也不能绕过')
  assert.equal(await status(asMember.listProjects()), 403, '不带裁剪条件的全量清单只给全量主体')
  assert.equal((await asMember.listProjects(['cockpit']) as unknown[]).length, 1)
  assert.equal(await status(asMember.resolveRuntime('rt-cockpit')), 200)
  assert.equal(await status(asMember.resolveRuntime('rt-other')), 404)
})

test('未登记的方法原样透传（与项目无关的域能力不受影响）', async () => {
  const { svc } = fakeService()
  const asMember = scopedService(svc as never, member)
  assert.deepEqual(await asMember.getHelpTree(), { ok: true })
})

test('绑定清单覆盖全部项目维度方法（删改必须是有意识的改动）', () => {
  const expected = [
    'addDecision', 'addProgress', 'appendLedger', 'archiveProject', 'artifactChain', 'brief', 'buildConfig', 'checkin', 'checkout',
    'claim', 'createTask', 'findProject', 'finishWork', 'forceReleaseTask', 'getProject', 'getProjectConfig',
    'getServiceReferences', 'getStatus', 'getTableViewSync', 'getTask', 'hasAudit', 'ledgerStats', 'listActiveTasks',
    'listAllProjectServices', 'listArchivedProjects', 'listArtifacts', 'listDecisions', 'listDueServices', 'listLogs', 'listOverviews',
    'listProgress', 'listProjectServices', 'listProjects', 'listServiceHistory', 'listServices', 'listServicesRaw',
    'listTasks', 'listWorkspaces', 'log', 'registerArtifact', 'registerProjectService', 'registerService', 'release',
    'removeConfigItem', 'removeProjectService', 'renewLease', 'replyLedger', 'reportProgress', 'resolveRuntime', 'restoreProject',
    'revealProjectServiceSecret', 'rotateRuntimeId', 'saveTableViewSync', 'searchLedger', 'searchLedgerGroups', 'searchLedgerKeys', 'searchLedgerPage', 'setConfigItem', 'setLedgerRule', 'setLedgerStatus',
    'startWork', 'sweepLedger', 'updateProjectService', 'updateTask', 'workbench',
  ]

  const actual = Object.keys(SERVICE_BINDINGS).sort()
  assert.deepEqual(actual, expected, '服务绑定清单发生变化：确认新方法是否需要项目范围')
})