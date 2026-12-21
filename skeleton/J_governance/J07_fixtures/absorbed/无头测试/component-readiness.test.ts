/**
 * 组件就绪度：每个地基组件的"契约-图纸-绑定-预览"四件套齐全，
 * 是组件护照升 certified 的真实证据（不是只补字符串）。
 * 单一真相源：registry.json（binding/variants）+ 护照（contract）+ 文件系统。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))
const registry = JSON.parse(readFileSync(new URL('../frontends/web/react/ui/registry.json', import.meta.url), 'utf8')) as {
  components: Array<{
    name: string
    binding: string | null
    variants: Array<{ name: string; contractPath: string; specPath: string }>
  }>
}
const passportDir = new URL('../kernel/design/passports/', import.meta.url)
const passports = readdirSync(passportDir)
  .filter((name) => name.endsWith('.passport.json'))
  .map((name) => JSON.parse(readFileSync(new URL(name, passportDir), 'utf8')) as {
    id: string
    layer: string
    status: string
    contract: string
  })

test('每个地基组件四件套齐全：binding + contract + spec + preview', () => {
  assert.ok(registry.components.length > 0, 'registry 无组件')
  for (const comp of registry.components) {
    assert.ok(comp.binding && existsSync(root + comp.binding), `${comp.name}: binding 不存在 ${comp.binding}`)
    assert.ok(comp.variants.length > 0, `${comp.name}: 无变体`)
    for (const variant of comp.variants) {
      assert.ok(existsSync(root + variant.contractPath), `${comp.name}/${variant.name}: contract 不存在`)
      assert.ok(existsSync(root + variant.specPath), `${comp.name}/${variant.name}: spec 不存在`)
    }
    const preview = `foundation/frontends/web/react/demo/ui/previews/${comp.name}.preview.tsx`
    assert.ok(existsSync(root + preview), `${comp.name}: preview 不存在 ${preview}`)
  }
})

test('certified 组件护照：contract 指向真实文件、a11y 声明非空、tests 至少 2 项', () => {
  const certified = passports.filter((p) => p.status === 'certified')
  assert.ok(certified.length > 0, '没有任何 certified 资产')
  for (const p of certified) {
    assert.ok(existsSync(root + p.contract), `${p.id}: contract 不存在 ${p.contract}`)
    if (p.layer === 'component' || p.layer === 'recipe') {
      const full = JSON.parse(readFileSync(new URL(`${p.id}.passport.json`, passportDir), 'utf8')) as { behavior?: { a11y?: string } }
      assert.ok(full.behavior?.a11y, `${p.id}: certified 可视资产缺 behavior.a11y`)
    }
    const full = JSON.parse(readFileSync(new URL(`${p.id}.passport.json`, passportDir), 'utf8')) as { tests?: unknown[] }
    assert.ok((full.tests?.length ?? 0) >= 2, `${p.id}: certified 的 tests 少于 2 项`)
  }
})
