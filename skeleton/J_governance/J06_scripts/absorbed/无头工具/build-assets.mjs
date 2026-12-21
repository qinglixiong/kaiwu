#!/usr/bin/env node
/**
 * build-assets.mjs — 扫描 8 类地基资产 + 护照，生成 kernel/design/catalog.json。
 * 源是资产，护照是元数据；缺护照的资产也进目录（status=draft），不阻塞。
 * 业务模块（projects/<项目>/modules/）永远不进入目录。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const check = process.argv.includes('--check')
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'))
const exists = (p) => fs.existsSync(path.join(root, p))
const dirs = (p) => exists(p) ? fs.readdirSync(path.join(root, p), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : []
const files = (p, ext) => exists(p) ? fs.readdirSync(path.join(root, p), { withFileTypes: true }).filter((e) => e.isFile() && e.name.endsWith(ext)).map((e) => e.name).sort() : []
const humanize = (value) => String(value).replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
const rel = (p) => p.split(path.sep).join('/')

const registry = exists('foundation/frontends/web/react/ui/registry.json') ? readJson('foundation/frontends/web/react/ui/registry.json') : { components: [] }
const componentMeta = new Map((registry.components ?? []).map((c) => [c.name, c]))

const passportByContract = new Map()
const passportFiles = files('foundation/kernel/design/passports', '.passport.json')
for (const file of passportFiles) {
  const data = readJson(`foundation/kernel/design/passports/${file}`)
  if (data.contract) passportByContract.set(rel(data.contract), { file: `foundation/kernel/design/passports/${file}`, data })
}
const passportFor = (contract, source) => passportByContract.get(rel(contract)) ?? [...passportByContract.entries()].find(([key]) => key.startsWith(rel(source) + '/'))?.[1] ?? null

function entry(type, name, source, contract, extra = {}) {
  const passport = passportFor(contract, source)
  const p = passport?.data
  const meta = type === 'components' ? componentMeta.get(name) : null
  return {
    id: `${type}/${name}`,
    name: meta?.zh ?? p?.name ?? humanize(name),
    type,
    layer: type,
    status: p?.status ?? 'draft',
    version: p?.version ?? '0.1.0',
    owner: p?.owner ?? 'Qoder',
    provenance: p?.provenance ?? { mode: 'original', repo: '.', license: 'MIT' },
    source: rel(source),
    contract: rel(contract),
    passport: passport?.file ?? null,
    tokens: p?.tokens ?? [],
    tests: p?.tests ?? [],
    docs: p?.docs ?? [],
    migration: p?.migration ?? '',
    summary: meta?.summary ?? p?.provenance?.note ?? '',
    ...extra,
  }
}

const types = {
  tokens: dirs('foundation/kernel/design/tokens').map((name) => entry('tokens', name, `foundation/kernel/design/tokens/${name}`, `foundation/kernel/design/tokens/${name}/tokens.css`)),
  themes: dirs('foundation/kernel/design/themes').map((name) => entry('themes', name, `foundation/kernel/design/themes/${name}`, `foundation/kernel/design/themes/${name}/theme.css`)),
  primitives: dirs('foundation/kernel/design/primitives').map((name) => entry('primitives', name, `foundation/kernel/design/primitives/${name}`, `foundation/kernel/design/primitives/${name}/contract.json`)),
  components: dirs('foundation/kernel/design/components').filter((name) => name !== 'README.md').map((name) => {
    const variants = dirs(`foundation/kernel/design/components/${name}`)
    const contract = variants[0] ? `foundation/kernel/design/components/${name}/${variants[0]}/contract.json` : `foundation/kernel/design/components/${name}`
    const meta = componentMeta.get(name)
    return entry('components', name, `foundation/kernel/design/components/${name}`, contract, {
      variants: variants.map((variant) => ({ name: variant, contract: `foundation/kernel/design/components/${name}/${variant}/contract.json` })),
      binding: meta?.binding ?? null,
      category: meta?.category ?? 'misc',
    })
  }),
  recipes: files('foundation/frontends/web/react/ui/recipes', '.tsx').map((file) => {
    const name = file.replace(/\.tsx$/, '')
    return entry('recipes', name, `foundation/frontends/web/react/ui/recipes/${file}`, `foundation/frontends/web/react/ui/recipes/${file}`)
  }),
  layouts: dirs('foundation/frontends/web/react/shell/layouts').map((name) => entry('layouts', name, `foundation/frontends/web/react/shell/layouts/${name}`, `foundation/frontends/web/react/shell/layouts/${name}/Layout.tsx`)),
  shell: dirs('foundation/kernel/design/shell').map((name) => entry('shell', name, `foundation/kernel/design/shell/${name}`, `foundation/kernel/design/shell/${name}/contract.json`)),
  'page-templates': files('foundation/frontends/web/react/ui/page-templates', '.tsx').map((file) => {
    const name = file.replace(/\.tsx$/, '')
    return entry('page-templates', name, `foundation/frontends/web/react/ui/page-templates/${file}`, `foundation/frontends/web/react/ui/page-templates/${file}`)
  }),
}

const total = Object.values(types).reduce((sum, list) => sum + list.length, 0)
const catalog = { schemaVersion: 1, generatedBy: 'foundation/tools/build-assets.mjs', total, types }

const file = path.join(root, 'foundation/kernel/design/catalog.json')
const text = JSON.stringify(catalog, null, 2) + '\n'
if (check) {
  const current = exists('foundation/kernel/design/catalog.json') ? fs.readFileSync(file, 'utf8') : ''
  if (current !== text) {
    console.error('✗ kernel/design/catalog.json 与资产源/护照不同步（请跑 node foundation/tools/build-assets.mjs）')
    process.exit(1)
  }
  console.log(`✓ build-assets: ${total} 个地基资产与 catalog 同步`)
} else {
  fs.writeFileSync(file, text)
  console.log(`✓ build-assets: ${total} 个地基资产 → kernel/design/catalog.json`)
}