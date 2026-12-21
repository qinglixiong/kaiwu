#!/usr/bin/env node
/**
 * migrate-imports：把项目里够地基的相对路径改写成契约别名。
 * 用法：node foundation/tools/migrate-imports.mjs [--write] [--project=<id>]
 *   - 默认 dry-run，只打印将要发生的改写，不动文件；
 *   - --write 才真正写盘；
 *   - --project 限定单个项目（项目是独立仓库，逐个迁移更可控）。
 *
 * 映射取自 foundation/contract.json 的 publicSurface（逻辑名 → 物理位置），不硬编码。
 * 地基内部挪目录时只改契约的值，项目源码不用动；本脚本只处理"新写了裸相对路径"的场景，
 * 把它翻译成已经登记过的逻辑名——绝不产出未登记的子路径。
 * 注：存量已清零、契约门禁为零豁免硬约束，新出现的裸路径会被门禁直接拦下。
 */
import fs from 'node:fs'
import path from 'node:path'
import { createContext } from './verify/lib.mjs'

const root = process.cwd()
const argv = process.argv.slice(2)
const write = argv.includes('--write')
const only = argv.find((a) => a.startsWith('--project='))?.split('=')[1]
const contractPath = path.join(root, 'foundation/contract.json')

const contract = JSON.parse(fs.readFileSync(contractPath, 'utf8'))
// 公开名优先：迁移结果必须是白名单里登记过的逻辑名，否则门禁立即红。
const surface = Object.entries(contract.publicSurface ?? {}).map(([name, target]) => ({ alias: name, target: target.replace(/\/+$/, '') }))
const ctx = createContext(root)

function rewrite(spec, fromFile) {
  if (!spec.startsWith('.')) return null
  const abs = path.resolve(path.dirname(path.join(root, fromFile)), spec)
  const rel = path.relative(root, abs).split(path.sep).join('/')
  const fromProject = fromFile.startsWith('projects/') ? fromFile.split('/')[1] : null
  const toProject = rel.startsWith('projects/') ? rel.split('/')[1] : null

  // 项目内部引用（含同项目跨分区）保持相对路径——它们不绑地基结构，改了反而噪。
  const isFoundation = rel.startsWith('foundation/')
  const isOtherProject = rel.startsWith('projects/') && toProject !== fromProject
  if (!isFoundation && !isOtherProject) return null

  let best = null
  for (const { alias, target } of surface) {
    if (rel === target || rel.startsWith(`${target}/`)) {
      const rest = rel.slice(target.length).replace(/^\//, '')
      const candidate = `${alias}/${rest}`
      if (!best || candidate.length < best.length) best = candidate
    }
  }
  return best
}

const changes = []
for (const abs of ctx.walk('projects', /\.(ts|tsx)$/)) {
  const rel = ctx.rel(abs)
  if (rel.endsWith('.generated.ts')) continue
  if (only && !rel.startsWith(`projects/${only}/`)) continue
  const text = fs.readFileSync(abs, 'utf8')
  const next = text.replace(/(from\s+|import\s*\()(['"])(\.[^'"]+)\2/g, (full, prefix, quote, spec) => {
    const alias = rewrite(spec, rel)
    if (!alias) return full
    changes.push({ file: rel, from: spec, to: alias })
    return `${prefix}${quote}${alias}${quote}`
  })
  if (next !== text && write) fs.writeFileSync(abs, next)
}

if (!changes.length) {
  console.log(only ? `✓ ${only} 无待迁移引用` : '✓ 无待迁移引用')
  process.exit(0)
}

console.log(`${write ? '已迁移' : '待迁移'} ${changes.length} 处跨层引用（${new Set(changes.map((c) => c.file)).size} 个文件）：`)
for (const c of changes.slice(0, 30)) console.log(`  ${c.file}: ${c.from} → ${c.to}`)
if (changes.length > 30) console.log(`  ... 另有 ${changes.length - 30} 处`)

if (write) {
  console.log('✓ 已写入。下一步：npm run check 验证全量门禁。')
} else {
  console.log('\n这是 dry-run。确认后加 --write 落盘。')
}
