/**
 * 一致性层：版本号比较写（乐观锁）+ 幂等键存储（SQL 唯一约束抢锁）。
 * 需要 SQLite，放在地基测试目录。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createSqliteStore } from '../backends/sqlite/sql-store.ts'
import { RelationalSqlDataSource, defineTable } from '../kernel/domain/relational.ts'
import { ConflictError, initialVersion, nextVersion, versionMatches } from '../kernel/domain/consistency.ts'
import {
  beginIdempotency,
  canonicalJson,
  completeIdempotency,
  decideIdempotency,
  fingerprintPayload,
  idempotencyId,
  isValidIdempotencyKey,
} from '../kernel/domain/idempotency.ts'
import { createSqlIdempotencyStore } from '../../projects/cockpit/shared/app/server-idempotency.ts'

interface Doc { id: string; title: string; version?: number }

const docTable = defineTable<Doc>({
  schema: {
    table: 'c_docs',
    columns: [
      { field: 'title', col: 'title', type: 'TEXT' },
      { field: 'version', col: 'version', type: 'INTEGER', notNull: true, default: '1' },
    ],
  },
  intFields: ['version'],
})

async function makeDocs(t: { after: (fn: () => void) => void }) {
  const dir = mkdtempSync(path.join(tmpdir(), 'hs-consistency-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const sql = createSqliteStore({ file: path.join(dir, 'c.sqlite') })
  const docs = new RelationalSqlDataSource<Doc>({ sql, schema: docTable.schema, intFields: ['version'] })
  await docs.ensureSchema()
  // 幂等表：壳自管，直接建（与项目表声明同结构）
  await sql.batch([
    { text: `CREATE TABLE IF NOT EXISTS idempotency_keys (id TEXT PRIMARY KEY, scope TEXT NOT NULL, fingerprint TEXT NOT NULL, status TEXT NOT NULL, response TEXT, status_code INTEGER, at INTEGER NOT NULL, expires_at INTEGER NOT NULL)` },
  ])
  return { sql, docs }
}

test('版本号比较写：新行 1、普通写自增、CAS 成功、陈旧版本 409', async (t) => {
  const { docs } = await makeDocs(t)
  const doc: Doc = { id: 'd1', title: '初稿' }
  await docs.save(doc)
  assert.equal(doc.version, initialVersion())
  await docs.save({ ...doc, title: '二稿' })
  const reloaded = await docs.get('d1')
  assert.equal(reloaded!.title, '二稿')
  assert.equal(reloaded!.version, 2)

  const cas: Doc = { ...reloaded!, title: '三稿', version: 2 }
  await docs.save(cas, { expectVersion: 2 })
  assert.equal(cas.version, nextVersion(2))
  assert.equal((await docs.get('d1'))!.version, 3)

  const stale: Doc = { id: 'd1', title: '并发覆盖', version: 2 }
  await assert.rejects(
    () => docs.save(stale, { expectVersion: 2 }),
    (error: unknown) => {
      assert.ok(error instanceof ConflictError)
      assert.equal((error as ConflictError).status, 409)
      assert.equal((error as ConflictError).expected, 2)
      assert.equal((error as ConflictError).actual, 3)
      return true
    },
  )
  assert.equal((await docs.get('d1'))!.title, '三稿')
  assert.ok(versionMatches(3, 3))
  assert.equal(versionMatches(undefined, 1), true)
})

test('幂等键：同键同体重放、同键异体 422、执行中 409、过期重占', async (t) => {
  const { sql } = await makeDocs(t)
  const store = createSqlIdempotencyStore(sql)
  const fp = fingerprintPayload({ amount: 10, note: 'x' })
  const record = beginIdempotency({ scope: 'actor:alice:ledger.append:POST', key: 'key-00000001', fingerprint: fp, now: 1000 })
  assert.equal((await store.claim(record)).claimed, true)
  assert.equal((await store.get(record.id))!.status, 'inflight')

  // 首次执行未完成，同键再来 → 409
  const again = await store.claim(beginIdempotency({ scope: record.scope, key: 'key-00000001', fingerprint: fp, now: 1001 }))
  assert.equal(again.claimed, false)
  assert.equal(decideIdempotency(again.record!, fp, 1001).kind, 'in-flight')

  // 完成后重放
  const done = completeIdempotency(record, JSON.stringify({ ok: true }), 200, 1002)
  await store.complete(record.id, done.response!, done.statusCode!, done.at)
  const replay = decideIdempotency(await store.get(record.id), fp, 1003)
  assert.equal(replay.kind, 'replay')
  assert.equal((replay as { record: { response: string } }).record.response, '{"ok":true}')

  // 同键不同体 → 用法错误
  const other = decideIdempotency(await store.get(record.id), fingerprintPayload({ amount: 11 }), 1004)
  assert.equal(other.kind, 'mismatch')

  // 过期后清理，同键可重占
  const expiredAt = done.expiresAt + 1
  await store.sweep(expiredAt)
  assert.equal(await store.get(record.id), null)
  const reclaimed = await store.claim(beginIdempotency({ scope: record.scope, key: 'key-00000001', fingerprint: fp, now: expiredAt }))
  assert.equal(reclaimed.claimed, true)
})

test('幂等规则：键格式、稳定指纹、状态判定', () => {
  assert.equal(isValidIdempotencyKey('short'), false)
  assert.equal(isValidIdempotencyKey('has space 12345'), false)
  assert.equal(isValidIdempotencyKey('order:2026-01-01_abc'), true)
  assert.throws(() => idempotencyId('scope', 'bad key!'), /幂等键格式不合法/)
  assert.equal(canonicalJson({ b: 1, a: [2, { d: 3, c: 4 }] }), '{"a":[2,{"c":4,"d":3}],"b":1}')
  assert.equal(fingerprintPayload({ a: 1, b: undefined }), '{"a":1}')
  assert.equal(decideIdempotency(null, 'x', 1).kind, 'execute')
  const long = fingerprintPayload({ text: 'x'.repeat(5000) })
  assert.ok(long.endsWith('#truncated:5014') || long.includes('#truncated:'), '超长指纹应截断并标注长度')
})
