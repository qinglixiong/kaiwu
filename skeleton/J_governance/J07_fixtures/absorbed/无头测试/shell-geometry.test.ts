/**
 * 外壳几何一致性：契约 geometry 的行高与生成令牌必须一致，且锁定在真机校准值 30。
 * 防止 30/32 漂移回潮（历史症结：contract 写 32、SPEC/验收写 30，生成物跟了 32）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const contract = JSON.parse(readFileSync(new URL('../kernel/design/shell/console/contract.json', import.meta.url), 'utf8')) as {
  geometry: { rowHeight: number; topbarHeight: number; tabbarHeight: number }
}
const css = readFileSync(new URL('../kernel/design/tokens/qoder/shell-geometry.generated.css', import.meta.url), 'utf8')

test('外壳行高锁定 30：契约三处同值', () => {
  assert.equal(contract.geometry.rowHeight, 30, 'geometry.rowHeight 应为 30')
  assert.equal(contract.geometry.topbarHeight, 30, 'geometry.topbarHeight 应为 30')
  assert.equal(contract.geometry.tabbarHeight, 30, 'geometry.tabbarHeight 应为 30')
})

test('生成令牌 --hs-c-shell-row-height 与契约一致且为 30px', () => {
  const m = css.match(/--hs-c-shell-row-height:\s*(\d+)px/)
  assert.ok(m, '生成 CSS 缺 --hs-c-shell-row-height')
  assert.equal(m![1], '30', '--hs-c-shell-row-height 应为 30px（与契约/SPEC/真机校准一致）')
  assert.equal(Number(m![1]), contract.geometry.rowHeight, '生成令牌与契约 geometry 不一致')
})
