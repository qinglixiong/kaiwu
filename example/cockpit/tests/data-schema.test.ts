/**
 * 数据层结构测试：装配集合、关系表登记、旧表声明与单一 DDL 来源必须一致。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { TABLES } from '../shared/data/tables.generated.ts'
import { RELATIONAL_SCHEMAS } from '../shared/data/registry.ts'

const projectRoot = path.resolve(import.meta.dirname, '..')

/** 尚未迁入关系表、显式走 KV 兜底的集合；新集合要么登记表，要么在这里显式声明。 */
const KV_FALLBACK_COLLECTIONS = new Set([
  'tasks', 'leases', 'decisions', 'statuses', 'workspaces', 'logs',
  'helpdocs', 'help_checks', 'controlplanes', 'runtime_ids',
])

function walk(dir: string, suffix: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) out.push(...walk(full, suffix))
    else if (name.endsWith(suffix)) out.push(full)
  }
  return out
}

test('装配集合与数据表登记对齐：关系表全部接入或在生命周期上标 legacy，其余必须显式声明 KV 兜底', () => {
  const assembly = readFileSync(path.join(projectRoot, 'shared/app/assembly.ts'), 'utf8')
  const wired = new Set([...assembly.matchAll(/source\('([^']+)'\)/g)].map((m) => m[1]!))
  const relational = new Set(Object.keys(RELATIONAL_SCHEMAS))
  const legacy = new Set(TABLES.filter((t) => t.lifecycle === 'legacy' && t.collection).map((t) => t.collection!))

  for (const collection of wired) {
    assert.ok(relational.has(collection) || KV_FALLBACK_COLLECTIONS.has(collection),
      `装配集合 ${collection} 既无关系表声明，也不在 KV 兜底清单里`)
  }
  for (const collection of relational) {
    assert.ok(wired.has(collection) || legacy.has(collection),
      `关系表集合 ${collection} 未接入装配，也没有标记 legacy`)
  }
  for (const collection of legacy) {
    assert.ok(!wired.has(collection), `legacy 集合 ${collection} 不应再接入新业务`)
  }
})

test('建表语句只能出现在 shared/data：业务层与页面层不得手写 CREATE TABLE', () => {
  for (const dir of ['shared/app', 'shared/domain', 'shared/ui', 'modules']) {
    for (const file of walk(path.join(projectRoot, dir), '.ts')) {
      const text = readFileSync(file, 'utf8')
      assert.ok(!/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[a-z_]/i.test(text), `${path.relative(projectRoot, file)} 出现手写 CREATE TABLE`)
    }
  }
})
