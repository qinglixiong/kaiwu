/**
 * look.css 键名归一：glob 键（相对绑定入口）→ 内核视角键。
 * 这条曾经静默坏过一整层长相，所以单独立测。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toKernelLookKeys } from './look-glob.ts'

test('glob 键归一到内核视角', () => {
  const glob = {
    '../../../../kernel/design/components/toolbar/base/look.css': () => {},
    '../../../../kernel/design/components/table/classic/look.css': () => {},
  }
  const mapped = toKernelLookKeys(glob)
  assert.deepEqual(Object.keys(mapped).sort(), [
    '../design/components/table/classic/look.css',
    '../design/components/toolbar/base/look.css',
  ])
})

test('引到更深目录的 glob 键同样归一', () => {
  const mapped = toKernelLookKeys({ '/kernel/design/components/icon/base/look.css': 1 })
  assert.deepEqual(Object.keys(mapped), ['../design/components/icon/base/look.css'])
})

test('非 look.css 键被丢弃，不制造假命中', () => {
  const mapped = toKernelLookKeys({
    '../../../../kernel/design/components/badge/classic/spec.generated.css': 1,
    '../../../../kernel/design/components/badge/classic/other.css': 2,
  })
  assert.equal(Object.keys(mapped).length, 0)
})
