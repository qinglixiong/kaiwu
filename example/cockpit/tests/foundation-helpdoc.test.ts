/**
 * 帮助文档 领域测试（项目自己的测试）。
 * 注：地基登记已从驾驶舱移除——项目用什么技术形态是项目自己的自由，驾驶舱只管开发过程。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHelpDoc, updateHelpDoc, pickHelpDoc } from '../shared/domain/helpdoc.ts'
import type { Clock } from '@kernel/ports/clock.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'

const ids: IdGenerator = { newId: () => `x${Math.random().toString(36).slice(2, 9)}` }
const clock: Clock = { now: () => 1797000000000 }

test('帮助文档可建/可改/可按 scope 取', () => {
  const h = createHelpDoc({ ids, clock }, { scope: 'global', title: '接入帮助', content: '拉地基、拉项目…' })
  assert.equal(h.scope, 'global')
  const updated = updateHelpDoc(h, { url: 'https://…/help' }, clock)
  assert.ok(updated.updatedAt >= h.updatedAt)
  assert.equal(pickHelpDoc([updated], 'project:other')?.id, h.id) // global 兜底
})

test('帮助文档必须有内容', () => {
  assert.throws(() => createHelpDoc({ ids, clock }, { scope: 'global', title: '空', content: '' }), /内容不能为空/)
})
