/** 数据范围落地：项目清单按成员关系裁剪，管理员全量，无成员关系 = 空清单（失败关闭）。 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ScopeSubject } from '@kernel/domain/scope.ts'
import { scopeValues } from '@kernel/domain/scope.ts'
import { DASHBOARD_ACTIONS } from '../shared/app/generated/project.generated.ts'
import { PROJECT_ACTION_ACCESS, RPC_METHOD_ACCESS } from '../shared/app/action-access.ts'
import type { Project } from '../shared/domain/types.ts'

const admin: ScopeSubject = { actorId: 'u-admin', global: true, memberships: {} }
const member: ScopeSubject = { actorId: 'u-1', global: false, memberships: { project: ['cockpit'] } }
const outsider: ScopeSubject = { actorId: 'u-2', global: false, memberships: { project: [] } }

const rows: Project[] = [
  { id: 'cockpit', name: '驾驶舱' },
  { id: 'floorplan', name: '户型设计站' },
] as unknown as Project[]

function fakeSvc(seen: { ids?: readonly string[] }) {
  return {
    async listProjects(ids?: readonly string[]) {
      seen.ids = ids
      return ids ? rows.filter((r) => ids.includes(r.id)) : rows
    },
  }
}

function ctx(viewer: ScopeSubject | null) {
  return { holder: 'admin', headers: {}, query: {}, catalog: {}, viewer }
}

test('项目清单：管理员全量、成员只看自己的、无成员关系返回空（不泄露全集）', async () => {
  const action = DASHBOARD_ACTIONS['projects']!

  const adminSeen: { ids?: readonly string[] } = {}
  const adminOut = await action.run(fakeSvc(adminSeen) as never, {}, ctx(admin) as never) as { projects: Project[] }
  assert.equal(adminOut.projects.length, 2)
  assert.equal(adminSeen.ids, undefined, '全量范围不应带裁剪条件')

  const memberOut = await action.run(fakeSvc({}) as never, {}, ctx(member) as never) as { projects: Project[] }
  assert.deepEqual(memberOut.projects.map((p) => p.id), ['cockpit'])

  const outsiderOut = await action.run(fakeSvc({}) as never, {}, ctx(outsider) as never) as { projects: Project[] }
  assert.deepEqual(outsiderOut.projects, [])

  const anonymousOut = await action.run(fakeSvc({}) as never, {}, ctx(null) as never) as { projects: Project[] }
  assert.deepEqual(anonymousOut.projects, [], '没有主体就不给数据')
})

test('策略声明：项目动作必须显式声明数据范围，rpc 通用分发只允许 all', () => {
  for (const [key, access] of Object.entries(PROJECT_ACTION_ACCESS)) {
    assert.ok(access.scope, `${key} 必须显式声明数据范围`)
    assert.ok(['all', 'member', 'own'].includes(access.scope.kind), `${key} 数据范围类型非法：${access.scope.kind}`)
  }
  assert.equal(PROJECT_ACTION_ACCESS.projects?.scope?.kind, 'member')
  assert.deepEqual(scopeValues(PROJECT_ACTION_ACCESS.projects?.scope, member), ['cockpit'])
  assert.equal(scopeValues(PROJECT_ACTION_ACCESS.projects?.scope, outsider), 'deny')
  const scopedRpc = Object.entries(RPC_METHOD_ACCESS).filter(([, access]) => access.scope?.kind !== 'all').map(([m]) => m)
  assert.deepEqual(scopedRpc.sort(), ['listOverviews', 'workbench'], '带范围裁剪的 rpc 只允许这份清单（通用分发只对全量主体放行）')
  for (const [method, access] of Object.entries(RPC_METHOD_ACCESS)) {
    assert.ok(access.scope, `rpc.${method} 必须显式声明数据范围`)
    if (access.scope!.kind !== 'all') assert.equal(access.scope!.field, 'id', `${method} 的范围字段必须是行主键`)
  }
})