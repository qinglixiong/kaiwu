/**
 * 凭据测试（项目自己的测试，随 cockpit 仓库走）。
 * 守 2026-12-17 口径：所有级别都存明文；列表一律脱敏；明文经 reveal（服务层）凭口令取用并写审计；scope 可见性不变。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  createCredential, updateCredential, publicView, visibleTo,
} from '../shared/domain/credential.ts'
import type { Clock } from '@kernel/ports/clock.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'

const ids: IdGenerator = { newId: () => `c${Math.random().toString(36).slice(2, 9)}` }
const clock: Clock = { now: () => 1797000000000 }

test('L3 私钥同样存明文 value（驾驶舱是凭据集中登记处）', () => {
  const c = createCredential({ ids, clock }, {
    name: 'Mac SSH 私钥', kind: 'vcs', level: 'L3', scope: 'global',
    fingerprint: 'SHA256:abc', value: '-----BEGIN OPENSSH PRIVATE KEY-----',
  })
  assert.equal(c.value, '-----BEGIN OPENSSH PRIVATE KEY-----')
  assert.equal(c.fingerprint, 'SHA256:abc')
  assert.equal(publicView(c).value, '')
  assert.match(publicView(c).hint ?? '', /reveal/)
})

test('所有级别列表视图一律脱敏，value 恒空', () => {
  for (const level of ['L1', 'L2', 'L3'] as const) {
    const c = createCredential({ ids, clock }, { name: `k-${level}`, kind: 'vcs', level, scope: 'global', value: 'secret' })
    assert.equal(c.value, 'secret')
    const view = publicView(c)
    assert.equal(view.value, '')
    assert.match(view.hint ?? '', /reveal/)
  }
})

test('任何级别都要求明文 value', () => {
  for (const level of ['L1', 'L2', 'L3'] as const) {
    assert.throws(() => createCredential({ ids, clock }, { name: 'k', kind: 'vcs', level, scope: 'global' }), /必须有明文 value/)
  }
})

test('更新：换值成功记 rotatedAt；清空 value 被拒', () => {
  const c = createCredential({ ids, clock }, { name: 'key', kind: 'vcs', level: 'L3', scope: 'global', value: 'old' })
  const next = updateCredential(c, { value: 'new' }, clock)
  assert.equal(next.value, 'new')
  assert.ok(next.rotatedAt)
  assert.throws(() => updateCredential(c, { value: '   ' }, clock), /必须有明文 value/)
})

test('scope 可见性：global 全局可见，project:<id> 仅本项目', () => {
  const g = createCredential({ ids, clock }, { name: 'g', kind: 'vcs', level: 'L1', scope: 'global', value: 'v' })
  const p = createCredential({ ids, clock }, { name: 'p', kind: 'vcs', level: 'L1', scope: 'project:cockpit', value: 'v' })
  assert.equal(visibleTo(g, 'project:other'), true)
  assert.equal(visibleTo(p, 'project:cockpit'), true)
  assert.equal(visibleTo(p, 'project:other'), false)
})
