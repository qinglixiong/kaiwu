#!/usr/bin/env node
/**
 * 生成 THIRD-PARTY-NOTICES.txt：静态部署 = 分发，MIT/Apache 要求随副本保留
 * 版权与许可声明。压缩打包会剥掉包内注释，所以必须随产物附这份清单。
 * 用法：node tools/build-notices.mjs [--out output/dev]
 * 收录全部已安装依赖（含构建期依赖，宁多勿漏）；按许可分组，每组附许可全文。
 */
import { collectInstalled, copyrightLines } from './licenses.mjs'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const outIdx = process.argv.indexOf('--out')
const outDir = path.resolve(root, outIdx >= 0 ? process.argv[outIdx + 1] : 'output/dev')

const pkgs = collectInstalled(root)
if (pkgs.length === 0) {
  console.error('✗ build-notices: 未找到 node_modules/.pnpm，先跑 pnpm install')
  process.exit(1)
}

const groups = new Map()
for (const p of pkgs) {
  if (!groups.has(p.license)) groups.set(p.license, [])
  groups.get(p.license).push(p)
}

const product = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
const lines = []
lines.push(`THIRD-PARTY NOTICES — ${product.name}@${product.version}`)
lines.push(`Generated: ${new Date().toISOString()} by tools/build-notices.mjs`)
lines.push('')
lines.push('This product includes third-party open source packages listed below.')
lines.push('They are used under the permissive licenses reproduced per group.')
lines.push('Package list covers all installed dependencies (runtime and build-time).')
lines.push('')

for (const [license, members] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  lines.push('='.repeat(72))
  lines.push(`LICENSE: ${license}  (${members.length} packages)`)
  lines.push('='.repeat(72))
  lines.push('')
  for (const p of members) {
    lines.push(`- ${p.name}@${p.version}`)
    for (const c of copyrightLines(p)) lines.push(`    ${c}`)
    if (p.repo) lines.push(`    ${p.repo}`)
    if (!p.licenseFile) lines.push('    (license text not bundled in npm package; see repository above)')
  }
  lines.push('')
  // 许可全文：取组内第一份随包许可证；组内都没有则注明（不伪造文本）
  const withText = members.find((p) => p.licenseFile)
  if (withText) {
    lines.push(`--- Full license text (from ${withText.name}@${withText.version}) ---`)
    lines.push(readFileSync(withText.licenseFile, 'utf8').trim())
  } else {
    lines.push(`--- Full license text unavailable locally for ${license}; consult the package repositories listed above. ---`)
  }
  lines.push('')
}

mkdirSync(outDir, { recursive: true })
const outFile = path.join(outDir, 'THIRD-PARTY-NOTICES.txt')
writeFileSync(outFile, lines.join('\n'))
console.log(`✓ build-notices: ${pkgs.length} 个依赖 → ${path.relative(root, outFile)}（${groups.size} 类许可）`)