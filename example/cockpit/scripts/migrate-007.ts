/**
 * 007 数据搬迁：hs_kv（旧 KV 表）→ 范式关系表。
 * 步骤：快照备份 → 幂等建表 → 按键前缀拆行写入 → 行数校验。
 * 幂等可重跑；hs_meta/cs_/hs_auth_sess 等元数据与遗留键直接跳过。
 */
import { readFileSync, writeFileSync } from 'node:fs'
import type { SqlStore } from '@kernel/ports/server.ts'
import { createRelationalSource } from '../shared/data/registry.ts'
import { ensureHubSchema } from '../shared/data/ensure-schema.ts'

const envFile = new URL('../../../foundation/deploys/full-server/.local/env.local', import.meta.url)
const env: Record<string, string> = {}
for (const line of readFileSync(envFile, 'utf8').split('\n')) {
  const m = /^([A-Z_]+)=(.*)$/.exec(line.trim())
  if (m) env[m[1]!] = m[2]!
}

/** 项目层内嵌 Turso 执行器（运维脚本专用；运行时适配器仍归 backends 层）。 */
function inlineTurso(url: string, token: string): SqlStore {
  const base = url.replace(/^libsql:\/\//, 'https://').replace(/\/$/, '')
  const toArg = (v: unknown) =>
    v == null ? { type: 'null' } : typeof v === 'number' ? { type: 'integer', value: String(Math.trunc(v)) } : { type: 'text', value: String(v) }
  return {
    async exec(text, params = []) {
      const res = await fetch(`${base}/v2/pipeline`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ requests: [{ type: 'execute', stmt: { sql: text, args: params.map(toArg), want_rows: true } }] }),
      })
      if (!res.ok) throw new Error(`Turso HTTP ${res.status}`)
      const json = await res.json() as { results?: { type: string; response?: { result?: { cols?: { name: string }[]; rows?: { type: string; value?: string | null }[][] } } }[] }
      const first = json.results?.[0]
      if (!first || first.type !== 'ok') throw new Error(`执行失败：${text.slice(0, 60)}`)
      const result = first.response?.result
      const cols = result?.cols?.map((c) => c.name) ?? []
      return (result?.rows ?? []).map((cells) => Object.fromEntries(cells.map((cell, i) => [cols[i] ?? `c${i}`, cell.type === 'integer' ? Number.parseInt(cell.value ?? '0', 10) : cell.value ?? null])))
    },
    async batch(statements) {
      for (const s of statements) await this.exec(s.text, s.params ?? [])
    },
  }
}
const sql = inlineTurso(env.TURSO_DATABASE_URL!, env.TURSO_AUTH_TOKEN!)

// 1) 快照备份（搬迁前强制）
const kvRows = await sql.exec('SELECT key, value FROM hs_kv')
const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
const snapFile = new URL(`../../../foundation/deploys/full-server/.local/turso-snapshot-${stamp}.json`, import.meta.url)
writeFileSync(snapFile, JSON.stringify({ exportedAt: new Date().toISOString(), rows: kvRows }, null, 2))
console.log(`✓ 快照备份 ${kvRows.length} 行 → ${snapFile.pathname}`)

// 2) 建表
await ensureHubSchema(sql)
console.log('✓ 真表已就绪（credentials/ledger/ledger_categories/services/service_history/service_bindings/project_configs/ai_tokens/audit_log）')

// 3) 按前缀搬迁
const source = createRelationalSource(sql)
const mergedConfigs = new Map<string, { id: string; projectId: string; items: { key: string; value: string; label: string }[]; updatedAt: number }>()
const PREFIXES: { prefix: string; collection: string }[] = [
  { prefix: 'hs_credentials_', collection: 'credentials' },
  { prefix: 'hs_ledger_', collection: 'ledger' },
  { prefix: 'hs_ledgerreg_', collection: 'ledgerreg' },
  { prefix: 'hs_services_', collection: 'services' },
  { prefix: 'hs_service_history_', collection: 'service_history' },
  { prefix: 'hs_bindings_', collection: 'bindings' },
  { prefix: 'hs_configs_', collection: 'configs' },
]
const counts: Record<string, number> = {}
for (const row of kvRows) {
  const key = String(row.key)
  if (key.startsWith('hs_auth_token_')) {
    const v = JSON.parse(String(row.value))
    await sql.exec('INSERT INTO ai_tokens (token, note, created_at, expires_at) VALUES (?, ?, ?, ?) ON CONFLICT(token) DO NOTHING',
      [v.token, v.note ?? '', v.createdAt, v.expiresAt])
    counts['ai_tokens'] = (counts['ai_tokens'] ?? 0) + 1
    continue
  }
  if (key.startsWith('hs_audit_')) {
    const v = JSON.parse(String(row.value))
    const actorLabel = String(v.actorLabel ?? v.by ?? 'anonymous')
    await sql.exec('INSERT INTO audit_log (id, at, request_id, actor_label, actor_kind, action, outcome) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING',
      [key.slice('hs_audit_'.length), v.at, v.requestId ?? '', actorLabel, v.actorKind ?? (actorLabel === 'anonymous' ? 'anonymous' : 'session'), v.action, v.outcome ?? 'success'])
    counts['audit_log'] = (counts['audit_log'] ?? 0) + 1
    continue
  }
  const hit = PREFIXES.find((p) => key.startsWith(p.prefix))
  if (!hit) continue // hs_meta_audit_day / cs_* / hs_auth_sess_* / hs_auth_admin：元数据与遗留，不搬
  const store = source(hit.collection)
  if (!store) continue
  const entity = JSON.parse(String(row.value))
  // v1 旧格式护栏：configs 的单键值行合并为 v2 ProjectConfig（items 数组）
  if (hit.collection === 'configs' && entity.key !== undefined) {
    const pid = entity.projectId
    const prev = mergedConfigs.get(pid) ?? { id: pid, projectId: pid, items: [] as { key: string; value: string; label: string }[], updatedAt: 0 }
    prev.items.push({ key: entity.key, value: entity.value ?? '', label: entity.label ?? entity.key })
    prev.updatedAt = Math.max(prev.updatedAt, entity.updatedAt ?? 0)
    mergedConfigs.set(pid, prev)
    continue
  }
  await store.save(entity)
  counts[hit.collection] = (counts[hit.collection] ?? 0) + 1
}
for (const cfg of mergedConfigs.values()) {
  await source('configs')!.save(cfg)
  counts['configs'] = (counts['configs'] ?? 0) + 1
}

// 4) 校验：搬迁计数必须与快照里可搬迁键计数一致（写死数字会随业务增长失真）
console.log('--- 搬迁计数 ---')
let fail = 0
for (const [table, n] of Object.entries(counts)) console.log(`  ${table}: ${n}`)
const expect: Record<string, number> = {}
for (const row of kvRows) {
  const key = String(row.key)
  const hit = PREFIXES.find((p) => key.startsWith(p.prefix))
  if (key.startsWith('hs_auth_token_')) expect['ai_tokens'] = (expect['ai_tokens'] ?? 0) + 1
  else if (key.startsWith('hs_audit_')) expect['audit_log'] = (expect['audit_log'] ?? 0) + 1
  else if (hit) {
    // configs 的 v1 单键值行已按 projectId 合并 → 期望 = 合并后行数；其余逐行累计
    if (hit.collection === 'configs') expect['configs'] = mergedConfigs.size
    else expect[hit.collection] = (expect[hit.collection] ?? 0) + 1
  }
}
for (const [table, n] of Object.entries(expect)) {
  const actual = (counts[table] ?? 0)
  if (actual !== n) { console.log(`✗ ${table} 期望 ${n} 实际 ${actual}`); fail++ }
}
if (fail) { console.log(`✗ 校验未通过 ${fail} 项（hs_kv 数据未删，可排查重跑）`); process.exit(1) }
console.log('✓ 搬迁校验全部通过；hs_kv 保留只读（一个版本期后退役）')
