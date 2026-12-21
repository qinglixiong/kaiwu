#!/usr/bin/env node
/**
 * 帮助中心存储清理与校验：代码种子是默认内容（单一真相源），数据库只存增量。
 * 增量 = 管理员覆盖（id 在种子里但内容不同）、自建文档（id 不在种子里）、以及默认条目删除墓碑。
 * - 默认查看统计；--check 发现冗余整份副本退出 1；--apply 清理冗余行与旧种子清单。
 * - 只删除与当前种子完全一致（忽略 updatedAt）或已退役的默认副本，绝不碰真实覆盖/自建/墓碑。
 */
import { defaultHelpAtoms, helpAtomContentEqual } from '../shared/domain/helpatom.ts'
import { pipeline, rowsOf, textArg } from './help-store.mjs'

const seed = defaultHelpAtoms({ now: () => Date.now() })
const baseById = new Map(seed.map((atom) => [atom.id, atom]))
const prefix = 'hs_help_atoms_'
const manifestKey = 'hs_help_seed_manifest'

const existingResults = await pipeline([{
  type: 'execute',
  stmt: { sql: "SELECT key, value FROM hs_kv WHERE key LIKE 'hs_help_atoms_%' OR key = ?", args: [textArg(manifestKey)] },
}])
const existing = new Map()
let hasManifest = false
let previousManaged = new Set()
for (const row of rowsOf(existingResults)) {
  const key = row[0]?.value
  const value = row[1]?.value ?? ''
  if (key === manifestKey) {
    hasManifest = true
    try {
      const parsed = JSON.parse(value)
      if (Array.isArray(parsed)) previousManaged = new Set(parsed.map(String))
    } catch { /* 清单损坏时按空处理：不清理未知文档，避免误删 */ }
  } else if (typeof key === 'string' && key.startsWith(prefix)) {
    existing.set(key, value)
  }
}

const redundantKeys = []
let overrides = 0
let custom = 0
let tombstones = 0
let unknown = 0
for (const [key, value] of existing) {
  const id = key.slice(prefix.length)
  let parsed
  try { parsed = JSON.parse(value) } catch { unknown += 1; continue }
  const baseAtom = baseById.get(id)
  if (parsed?.deleted) {
    if (baseAtom) tombstones += 1
    else redundantKeys.push(key) // 退役默认条目的墓碑不再有意义
    continue
  }
  if (baseAtom) {
    const normalized = { ...parsed, scope: parsed.scope ?? baseAtom.scope }
    if (helpAtomContentEqual(baseAtom, normalized)) redundantKeys.push(key)
    else overrides += 1
  } else if (previousManaged.has(id)) {
    redundantKeys.push(key) // 旧版同步写入、现已从种子退役的默认副本
  } else {
    custom += 1
  }
}

const incremental = overrides + custom + tombstones
const apply = process.argv.includes('--apply')
const check = process.argv.includes('--check')
console.log(`默认种子：${seed.length} 条；库内增量：${incremental} 条（覆盖 ${overrides}、自建 ${custom}、隐藏 ${tombstones}）；冗余副本：${redundantKeys.length} 条${unknown ? `；无法解析保留：${unknown} 条` : ''}`)
if (redundantKeys.length) console.log(`  待清理：${redundantKeys.map((key) => key.slice(prefix.length)).join(', ')}`)

if (apply) {
  const requests = [{
    type: 'execute',
    stmt: { sql: 'CREATE TABLE IF NOT EXISTS hs_kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)', args: [] },
  }]
  for (const key of redundantKeys) {
    requests.push({ type: 'execute', stmt: { sql: 'DELETE FROM hs_kv WHERE key = ?', args: [textArg(key)] } })
  }
  if (hasManifest) {
    requests.push({ type: 'execute', stmt: { sql: 'DELETE FROM hs_kv WHERE key = ?', args: [textArg(manifestKey)] } })
  }
  await pipeline(requests)
  console.log(`✓ 已清理 ${redundantKeys.length} 条冗余副本${hasManifest ? '，并移除旧种子清单' : ''}；库内保留 ${incremental} 条增量`)
} else if (check && redundantKeys.length) {
  console.error('✗ 帮助存储存在冗余整份副本：运行 npm run help:sync:apply 清理')
  process.exit(1)
} else {
  console.log(apply ? '' : '（未写入：加 --apply 清理；加 --check 用于校验）')
}
