/**
 * 令牌治理：只存哈希、列表只给前缀、撤销按哈希、历史明文懒升级；授权写入先验后写、失败不清空。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createSqliteStore } from '../backends/sqlite/sql-store.ts'
import { ensureHubSchema } from '../../projects/cockpit/shared/data/ensure-schema.ts'
import { listAiTokens, readAiToken, revokeAiToken, saveAiToken, tokenHash } from '../../projects/cockpit/shared/app/server-store.ts'
import { relationsOf, setRelations } from '../../projects/cockpit/shared/app/account-admin.ts'

const emptyDb = { get: async () => null, set: () => {}, delete: () => {}, listKeys: async () => [] }
const clock = { now: () => 1000 }

async function withSql(t: { after: (fn: () => void) => void }) {
  const dir = mkdtempSync(path.join(tmpdir(), 'hs-token-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const sql = createSqliteStore({ file: path.join(dir, 'hub.sqlite') })
  await ensureHubSchema(sql)
  return sql
}

test('令牌：落库哈希、明文只读一次、列表只给前缀、撤销按哈希生效', async (t) => {
  const sql = await withSql(t)
  const secret = 'hs_auth_token_plain_secret_value'
  await saveAiToken(sql, emptyDb, { token: secret, note: 'CI', createdAt: 1000, expiresAt: 9_000_000 })

  const rows = await sql.exec('SELECT token, prefix, scope FROM ai_tokens')
  assert.equal(rows[0]!['token'], tokenHash(secret))
  assert.notEqual(rows[0]!['prefix'], secret)
  assert.equal(rows[0]!['scope'], 'write')

  const hit = await readAiToken(sql, emptyDb, secret, clock)
  assert.equal(hit?.note, 'CI')
  assert.equal(hit?.lastUsedAt, 1000)

  const listed = await listAiTokens(sql, emptyDb)
  assert.equal(listed.length, 1)
  assert.equal(listed[0]!.token.startsWith('sha256:'), true)
  assert.ok(String(listed[0]!.prefix).endsWith('…'))

  await revokeAiToken(sql, emptyDb, listed[0]!.token)
  assert.equal(await readAiToken(sql, emptyDb, secret, clock), null)
})

test('令牌：历史明文行首次使用后原地升级为哈希；只读范围可读', async (t) => {
  const sql = await withSql(t)
  const legacy = 'hs_auth_token_legacy_plain'
  await sql.exec('INSERT INTO ai_tokens (token, note, created_at, expires_at, scope) VALUES (?, ?, ?, ?, ?)', [legacy, '旧', 1000, 9_000_000, 'read'])
  const hit = await readAiToken(sql, emptyDb, legacy, clock)
  assert.equal(hit?.scope, 'read')
  const rows = await sql.exec('SELECT token FROM ai_tokens')
  assert.equal(rows[0]!['token'], tokenHash(legacy))
  assert.ok(await readAiToken(sql, emptyDb, legacy, clock))
})

test('授权写入：非法类型在动库前被拒，已有授权不被清空', async (t) => {
  const sql = await withSql(t)
  await setRelations(sql, 'u1', 'member', 'project', ['cockpit'], 'tester')
  assert.deepEqual(await relationsOf(sql, 'u1', 'member', 'project'), ['cockpit'])
  await assert.rejects(() => setRelations(sql, 'u1', 'member', 'pro%ect', ['evil'], 'tester'), /对象类型不合法/)
  assert.deepEqual(await relationsOf(sql, 'u1', 'member', 'project'), ['cockpit'])
})
