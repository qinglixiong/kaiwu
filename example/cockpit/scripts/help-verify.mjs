#!/usr/bin/env node
/**
 * 运行架构门禁并记录每个 check 的通过状态到 hs_kv（hs_help_checks_latest），
 * 供帮助中心每个架构方面展示“最近检查状态”。--dry 只打印不写入。
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { pipeline, repoRoot, textArg } from './help-store.mjs'

const gates = ['contract', 'architecture', 'design', 'modules', 'generated', 'boundaries', 'multiend']
const result = spawnSync(
  process.execPath,
  ['--import', path.join(repoRoot, 'foundation/tools/node-alias.mjs'), path.join(repoRoot, 'verify.mjs'), '--json'],
  { cwd: repoRoot, encoding: 'utf8', timeout: 120_000 },
)
let parsed = null
try {
  const text = result.stdout || ''
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start >= 0 && end > start) parsed = JSON.parse(text.slice(start, end + 1))
} catch { parsed = null }
const errors = Array.isArray(parsed?.errors) ? parsed.errors : []
const gateStatus = Object.fromEntries(gates.map((gate) => [
  gate,
  errors.some((item) => item.check === gate) ? 'fail' : 'pass',
]))
const issues = errors.slice(0, 60).map((item) => {
  const issue = { check: String(item.check ?? ''), message: String(item.message ?? '') }
  if (item.file) issue.file = String(item.file)
  if (Number.isFinite(item.line)) issue.line = Number(item.line)
  if (item.fix) issue.fix = String(item.fix)
  return issue
})
const ok = Boolean(parsed) && errors.length === 0 && result.status === 0
const run = {
  id: 'latest',
  at: Date.now(),
  ok,
  gates: gateStatus,
  issues,
  source: parsed ? 'verify.mjs' : `verify.mjs（输出解析失败，退出码 ${result.status}）`,
}
console.log(`门禁检查：${ok ? '通过' : '存在失败'}（${gates.map((g) => `${g}=${gateStatus[g]}`).join(' ')}）`)
if (process.argv.includes('--dry')) {
  console.log(JSON.stringify(run, null, 2))
} else {
  await pipeline([
    { type: 'execute', stmt: { sql: 'CREATE TABLE IF NOT EXISTS hs_kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)', args: [] } },
    {
      type: 'execute',
      stmt: {
        sql: 'INSERT INTO hs_kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
        args: [textArg('hs_help_checks_latest'), textArg(JSON.stringify(run))],
      },
    },
  ])
  console.log('✓ 已记录最新门禁状态：hs_help_checks_latest')
}
if (!ok) process.exitCode = 1
