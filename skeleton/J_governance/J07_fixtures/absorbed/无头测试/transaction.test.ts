import test from 'node:test'
import assert from 'node:assert/strict'
import { createSqliteStore } from '../backends/sqlite/sql-store.ts'
import { createTursoStore } from '../backends/turso/sql-store.ts'
import { RelationalSqlDataSource } from '../kernel/domain/relational.ts'
import { planApiResponse } from '../kernel/domain/http-response.ts'
import { sendApiResult } from '../deploys/hotbox/server/api.ts'

test('sqlite SqlStore：事务提交与抛错回滚', async () => {
  const sql = createSqliteStore({ file: ':memory:' })
  await sql.exec('CREATE TABLE t (id TEXT PRIMARY KEY, v INTEGER)')
  const committed = await sql.transaction!(async (tx) => {
    await tx.exec('INSERT INTO t (id, v) VALUES (?, ?)', ['a', 1])
    return 'ok'
  })
  assert.equal(committed, 'ok')
  assert.equal((await sql.exec('SELECT * FROM t')).length, 1)

  await assert.rejects(() => sql.transaction!(async (tx) => {
    await tx.exec('INSERT INTO t (id, v) VALUES (?, ?)', ['b', 2])
    throw new Error('boom')
  }), /boom/)
  const rows = await sql.exec('SELECT * FROM t')
  assert.deepEqual(rows.map((r) => r.id), ['a'])
})

test('RelationalSqlDataSource：事务透传到底层 SqlStore', async () => {
  const sql = createSqliteStore({ file: ':memory:' })
  const ds = new RelationalSqlDataSource<{ id: string; projectId: string }>({
    sql,
    schema: {
      table: 'items',
      columns: [{ field: 'projectId', col: 'project_id', type: 'TEXT', filter: true }],
    },
  })
  await ds.ensureSchema()
  assert.ok(ds.transaction)
  await assert.rejects(() => ds.transaction!(async (tx) => {
    await tx.save({ id: '1', projectId: 'p1' })
    throw new Error('abort')
  }), /abort/)
  assert.equal((await ds.list()).rows.length, 0)
  await ds.transaction!(async (tx) => { await tx.save({ id: '2', projectId: 'p1' }) })
  assert.equal((await ds.list()).rows.length, 1)
})

test('Turso SqlStore：事务通过 Hrana baton 串联，失败时发送 ROLLBACK + close', async () => {
  const requests: { baton?: string; requests: { type: string; stmt?: { sql: string } }[] }[] = []
  const fetchImpl = (async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { baton?: string; requests: { type: string; stmt?: { sql: string } }[] }
    requests.push(body)
    const isClose = body.requests.some((r) => r.type === 'close')
    return new Response(JSON.stringify({
      baton: isClose ? null : `baton-${requests.length}`,
      base_url: null,
      results: body.requests.map((r) => r.type === 'execute'
        ? { type: 'ok', response: { result: { cols: [{ name: 'v' }], rows: [[{ type: 'integer', value: '7' }]] } } }
        : { type: 'ok' }),
    }), { status: 200 })
  }) as typeof fetch
  const store = createTursoStore({ url: 'libsql://example.test', token: 't', fetch: fetchImpl })
  const value = await store.transaction!(async (tx) => {
    const rows = await tx.exec('SELECT v FROM t')
    return rows[0]!.v
  })
  assert.equal(value, 7)
  assert.equal(requests[0]!.requests[0]!.stmt!.sql, 'BEGIN')
  assert.equal(requests[1]!.baton, 'baton-1')
  assert.equal(requests[2]!.baton, 'baton-2')
  assert.ok(requests[2]!.requests.some((r) => r.stmt?.sql === 'COMMIT'))
  assert.ok(requests[2]!.requests.some((r) => r.type === 'close'))

  requests.length = 0
  await assert.rejects(() => store.transaction!(async () => { throw new Error('fail') }), /fail/)
  assert.ok(requests.at(-1)!.requests.some((r) => r.stmt?.sql === 'ROLLBACK'))
  assert.ok(requests.at(-1)!.requests.some((r) => r.type === 'close'))
})

test('planApiResponse：统一安全头/缓存头/ETag/304', () => {
  const planned = planApiResponse({
    result: { status: 200, body: { ok: true }, headers: { 'Cache-Control': 'public, max-age=15' } },
    method: 'GET',
    requestHeaders: {},
  })
  assert.equal(planned.headers['x-content-type-options'], 'nosniff')
  assert.ok(planned.headers['x-request-id'])
  assert.equal(planned.headers['cache-control'], 'public, max-age=15')
  assert.ok(planned.headers.etag)
  const again = planApiResponse({
    result: { status: 200, body: { ok: true }, headers: { 'cache-control': 'public, max-age=15' } },
    method: 'GET',
    requestHeaders: { 'If-None-Match': planned.headers.etag },
  })
  assert.equal(again.notModified, true)
  const privateResp = planApiResponse({
    result: { status: 200, body: { ok: true } },
    method: 'GET',
    requestHeaders: { 'If-None-Match': planned.headers.etag },
  })
  assert.equal(privateResp.notModified, false)
  assert.equal(privateResp.headers['cache-control'], 'no-store')
  assert.equal(privateResp.headers.etag, undefined)
})

test('热铁盒 sendApiResult：统一写回安全头、缓存头、cookie 与 304', async () => {
  const headers: Record<string, string> = {}
  const cookies: string[] = []
  let status = 0
  let jsonBody: unknown
  let ended = false
  const res = {
    status(code: number) { status = code; return res },
    setHeader(name: string, value: string) { headers[name] = value },
    json(data: unknown) { jsonBody = data },
    end() { ended = true },
    cookie(name: string) { cookies.push(name) },
  }
  await sendApiResult(async () => ({
    status: 200,
    body: { ok: true },
    headers: { 'cache-control': 'public, max-age=15' },
    cookies: [{ name: 'sid', value: 'x', options: {} }],
  }), { method: 'GET', action: 'help', query: {}, headers: {}, cookies: {}, body: {} }, res)
  assert.equal(status, 200)
  assert.deepEqual(jsonBody, { ok: true })
  assert.equal(headers['x-content-type-options'], 'nosniff')
  assert.ok(headers['x-request-id'])
  assert.equal(headers['cache-control'], 'public, max-age=15')
  assert.ok(headers.etag)
  assert.deepEqual(cookies, ['sid'])

  await sendApiResult(async () => ({ status: 200, body: { ok: true }, headers: { 'cache-control': 'public, max-age=15' } }),
    { method: 'GET', action: 'help', query: {}, headers: { 'if-none-match': headers.etag! }, cookies: {}, body: {} }, res)
  assert.equal(status, 304)
  assert.equal(ended, true)
})
