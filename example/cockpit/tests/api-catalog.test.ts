/**
 * 接口目录与动作表的一致性测试。
 * 目录是给人和 agent 看的唯一接口清单，名字必须真的存在，否则目录会变成谎言。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BESPOKE_ACTIONS, DASHBOARD_ACTIONS, DASHBOARD_API_CATALOG } from '../shared/app/actions.ts'

test('目录里的每个接口都有实现，auth 取值合法', () => {
  for (const api of DASHBOARD_API_CATALOG) {
    assert.ok(DASHBOARD_ACTIONS[api.name] || BESPOKE_ACTIONS.has(api.name), `目录里的 ${api.name} 没有对应动作`)
    assert.ok(
      ['none', 'session', 'project-id'].includes(api.auth),
      `${api.name} 的 auth 只能是 none / session / project-id`,
    )
    assert.ok(api.description.trim().length > 0, `${api.name} 缺中文说明`)
  }
})

test('目录接口自身公开，且被列在目录里', () => {
  assert.equal(DASHBOARD_ACTIONS['list']?.level, 'public')
  assert.ok(DASHBOARD_API_CATALOG.some((a) => a.name === 'list' && a.auth === 'none'))
  assert.equal(DASHBOARD_ACTIONS['controlplanes']?.level, 'public')
  assert.ok(DASHBOARD_API_CATALOG.some((a) => a.name === 'controlplanes' && a.auth === 'none'))
  assert.equal(DASHBOARD_ACTIONS['controlplane.upsert']?.level, 'manage')
})
