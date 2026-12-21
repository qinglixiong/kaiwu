/**
 * SQL 迁移测试：旧版全局服务 + bindings + project_configs.items JSON
 * 在 ensureHubSchema 后归位到项目子表，且重复执行幂等。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createSqliteStore } from '../backends/sqlite/sql-store.ts'
import { createRelationalSource } from '../../projects/cockpit/shared/data/registry.ts'
import { ensureHubSchema } from '../../projects/cockpit/shared/data/ensure-schema.ts'
import type { ConfigEntry, ProjectService, ServiceHistory } from '../../projects/cockpit/shared/domain/types.ts'

test('迁移：旧服务按绑定回填项目、未归属归 cockpit；旧配置 JSON 拆行并把 fromShared 解析为服务 id（幂等）', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'hs-migration-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const sql = createSqliteStore({ file: path.join(dir, 'hub.sql.sqlite') })
  // 旧表结构（无 project_id / status / config_key 等）
  await sql.batch([
    { text: `CREATE TABLE services (id TEXT PRIMARY KEY, name TEXT, kind TEXT, note TEXT, secret TEXT, schema_ver INTEGER, attrs TEXT, expires_at INTEGER, deleted_at INTEGER, created_at INTEGER, updated_at INTEGER)` },
    { text: `CREATE TABLE service_history (id TEXT PRIMARY KEY, service_id TEXT, by TEXT, at INTEGER, prev TEXT)` },
    { text: `CREATE TABLE service_bindings (id TEXT PRIMARY KEY, project_id TEXT, service_id TEXT, note TEXT, created_at INTEGER, updated_at INTEGER)` },
    { text: `CREATE TABLE project_configs (id TEXT PRIMARY KEY, project_id TEXT, items TEXT, updated_at INTEGER)` },
  ])
  await sql.exec(`INSERT INTO services (id,name,kind,note,secret,created_at,updated_at) VALUES ('s1','邮件密钥','mail','','m1',1,1)`)
  await sql.exec(`INSERT INTO services (id,name,kind,note,secret,created_at,updated_at) VALUES ('s2','别项目服务','database','','d1',1,1)`)
  await sql.exec(`INSERT INTO services (id,name,kind,note,secret,created_at,updated_at) VALUES ('s3','没绑定旧服务','deploy','','x',1,1)`)
  await sql.exec(`INSERT INTO service_bindings (id,project_id,service_id,note,created_at,updated_at) VALUES ('b1','p1','s1','',10,10)`)
  await sql.exec(`INSERT INTO service_bindings (id,project_id,service_id,note,created_at,updated_at) VALUES ('b2','old','s1','',20,20)`)
  await sql.exec(`INSERT INTO service_bindings (id,project_id,service_id,note,created_at,updated_at) VALUES ('b3','p2','s2','',10,10)`)
  await sql.exec(`INSERT INTO service_history (id,service_id,by,at,prev) VALUES ('h1','s1','AI',5,'{}')`)
  const items = JSON.stringify([
    { key: 'A', label: '', value: 'v1' },
    { key: 'MAIL_KEY', label: '邮件', fromShared: '邮件密钥' },
    { key: 'STALE', label: '丢引用的', fromShared: '早已删除' },
  ])
  await sql.exec(`INSERT INTO project_configs (id,project_id,items,updated_at) VALUES ('p1','p1',?,100)`, [items])
  await sql.exec(`INSERT INTO project_configs (id,project_id,items,updated_at) VALUES ('p2','p2','[]',100)`)

  await ensureHubSchema(sql)
  await ensureHubSchema(sql) // 幂等重跑

  const svcRows = (await sql.exec(`SELECT id, project_id, status FROM services ORDER BY id`)).map((r) => ({ ...r }))
  assert.deepEqual(svcRows, [
    { id: 's1', project_id: 'old', status: 'enabled' }, // 原记录归最近更新的绑定 b2
    { id: 's1:p1', project_id: 'p1', status: 'enabled' }, // 其余绑定项目克隆同配置，不丢访问
    { id: 's2', project_id: 'p2', status: 'enabled' },
    { id: 's3', project_id: 'cockpit', status: 'enabled' },
  ])
  assert.equal((await sql.exec(`SELECT project_id FROM service_history WHERE id='h1'`))[0]!.project_id, 'old')

  const source = createRelationalSource(sql)
  const cfg = source<ConfigEntry>('configs')!
  const p1 = await cfg.list({ where: { projectId: 'p1' } })
  assert.equal(p1.rows.length, 3, '旧行已拆成三行且不重复')
  const byKey = new Map(p1.rows.map((r) => [r.key, r]))
  assert.equal(byKey.get('A')!.value, 'v1')
  assert.equal(byKey.get('MAIL_KEY')!.fromServiceId, 's1:p1')
  assert.equal(byKey.get('STALE')!.fromServiceId, undefined)
  assert.equal((await cfg.list({ where: { projectId: 'p2' } })).rows.length, 0)
  assert.equal((await sql.exec(`SELECT id FROM project_configs WHERE items IS NOT NULL AND items != ''`)).length, 0)

  const services = await source<ProjectService>('services')!.list({ where: { projectId: 'cockpit' } })
  assert.deepEqual(services.rows.map((s) => s.id), ['s3'])
  const hist = await source<ServiceHistory>('service_history')!.list({})
  assert.equal(hist.rows.length, 1)
})

test('数据表声明：表名与集合唯一，关系表登记与壳表完整覆盖', async () => {
  const { TABLES } = await import('../../projects/cockpit/shared/data/tables.generated.ts')
  const { RELATIONAL_SCHEMAS } = await import('../../projects/cockpit/shared/data/registry.ts')
  assert.equal(TABLES.length, 19)
  assert.equal(new Set(TABLES.map((t) => t.schema.table)).size, TABLES.length)
  const collections = TABLES.map((t) => t.collection).filter((c): c is string => Boolean(c))
  assert.equal(new Set(collections).size, collections.length)
  assert.equal(Object.keys(RELATIONAL_SCHEMAS).length, collections.length)
  assert.ok(TABLES.some((t) => t.schema.table === 'ai_tokens' && t.collection === undefined))
  assert.ok(TABLES.some((t) => t.schema.table === 'help_atoms' && t.collection === 'help_atoms'))
})

test('ensureHubSchema：新库结构完整、指纹与迁移记录落地、重复执行幂等', async (t) => {
  const { TABLES, SCHEMA_FINGERPRINT, MIGRATIONS } = await import('../../projects/cockpit/shared/data/tables.generated.ts')
  const dir = mkdtempSync(path.join(tmpdir(), 'hs-schema-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const sql = createSqliteStore({ file: path.join(dir, 'hub.sqlite') })
  await ensureHubSchema(sql)
  await ensureHubSchema(sql)

  for (const table of TABLES) {
    const cols = new Set((await sql.exec(`PRAGMA table_info(${table.schema.table})`)).map((r) => String(r['name'])))
    const pk = table.schema.primaryKey ?? 'id'
    assert.ok(cols.has(pk), `${table.schema.table} 缺主键列 ${pk}`)
    for (const col of table.schema.columns) assert.ok(cols.has(col.col), `${table.schema.table} 缺列 ${col.col}`)
  }
  const fp = await sql.exec(`SELECT value FROM hub_meta WHERE key = 'schema_fingerprint'`)
  assert.equal(fp[0]?.value, SCHEMA_FINGERPRINT)
  const applied = await sql.exec(`SELECT id FROM schema_migrations ORDER BY id`)
  assert.deepEqual(applied.map((r) => r.id), MIGRATIONS.map((m) => m.id))
})

test('runSchemaMigrations：按序执行、已执行校验和校验、失败整步回滚不记录', async (t) => {
  const { runSchemaMigrations } = await import('../kernel/domain/relational.ts')
  const dir = mkdtempSync(path.join(tmpdir(), 'hs-mig-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const sql = createSqliteStore({ file: path.join(dir, 'hub.sqlite') })
  const migrations = [
    { id: '001-a', checksum: 'a1', async up(tx: typeof sql) { await tx.exec(`CREATE TABLE demo (id TEXT PRIMARY KEY, v INTEGER)`) } },
    { id: '002-b', checksum: 'b1', async up(tx: typeof sql) { await tx.exec(`INSERT INTO demo (id, v) VALUES ('x', 1)`) } },
  ]
  const first = await runSchemaMigrations(sql, { migrations, now: () => 100 })
  assert.deepEqual(first.applied, ['001-a', '002-b'])
  const second = await runSchemaMigrations(sql, { migrations })
  assert.deepEqual(second.applied, [])
  assert.deepEqual(second.skipped, ['001-a', '002-b'])

  await assert.rejects(() => runSchemaMigrations(sql, {
    migrations: [{ ...migrations[0]!, checksum: 'changed' }, migrations[1]!],
  }), /校验和不一致/)

  await assert.rejects(() => runSchemaMigrations(sql, {
    migrations: [
      ...migrations,
      {
        id: '003-fail', checksum: 'c1',
        async up(tx: typeof sql) {
          await tx.exec(`INSERT INTO demo (id, v) VALUES ('should-rollback', 2)`)
          throw new Error('boom')
        },
      },
    ],
  }), /boom/)
  assert.equal((await sql.exec(`SELECT id FROM demo ORDER BY id`)).length, 1)
  const ids = (await sql.exec(`SELECT id FROM schema_migrations ORDER BY id`)).map((r) => r.id)
  assert.deepEqual(ids, ['001-a', '002-b'])
})

test('tableCreateSql：支持自定义主键、非空与默认值', async () => {
  const { tableCreateSql } = await import('../kernel/domain/relational.ts')
  const ddl = tableCreateSql({
    table: 'demo_tokens',
    primaryKey: 'token',
    columns: [
      { field: 'token', col: 'token', type: 'TEXT' },
      { field: 'note', col: 'note', type: 'TEXT', notNull: true, default: "''" },
      { field: 'at', col: 'at', type: 'INTEGER', order: true },
    ],
  })
  assert.match(ddl, /token TEXT PRIMARY KEY/)
  assert.match(ddl, /note TEXT NOT NULL DEFAULT ''/)
  assert.match(ddl, /at INTEGER/)
})
