/** Turso HTTP 适配器：用假 fetch 验证 Hrana v2 请求/响应，不打真实网络。 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTursoSql } from './http.ts'
import { TursoDataSource } from './data.ts'

interface Todo { id: string; title: string; done: boolean }

function fakeFetch(store: Map<string, string>) {
  return (async (_input: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as {
      requests: { type: string; stmt?: { sql: string; args?: { type: string; value?: string }[] } }[]
    }
    const statement = body.requests.find((r) => r.type === 'execute')?.stmt
    if (!statement) throw new Error('缺少 execute')
    const sql = statement.sql
    const arg = (i: number) => statement.args?.[i]?.value ?? ''
    let cols: { name: string }[] = []
    let rows: { type: string; value?: string }[][] = []

    if (sql.startsWith('SELECT data FROM todos WHERE id')) {
      const data = store.get(arg(0))
      cols = [{ name: 'data' }]
      rows = data ? [[{ type: 'text', value: data }]] : []
    } else if (sql.startsWith('SELECT data FROM todos')) {
      cols = [{ name: 'data' }]
      rows = [...store.values()].map((data) => [{ type: 'text', value: data }])
    } else if (sql.startsWith('INSERT INTO todos')) {
      store.set(arg(0), arg(1))
    } else if (sql.startsWith('DELETE FROM todos')) {
      store.delete(arg(0))
    } else {
      throw new Error(`未知 SQL：${sql}`)
    }
    return {
      ok: true,
      status: 200,
      async json() {
        return { results: [{ type: 'ok', response: { result: { cols, rows } } }] }
      },
    } as Response
  }) as typeof fetch
}

test('TursoDataSource 满足 DataSource 契约', async () => {
  const store = new Map<string, string>()
  const fetchStub = fakeFetch(store)
  const ds = new TursoDataSource<Todo>({
    url: 'libsql://example.turso.io', token: 'test-token', table: 'todos', fetch: fetchStub,
  })

  await ds.save({ id: '1', title: '写文档', done: false })
  await ds.save({ id: '2', title: '写代码', done: true })
  assert.deepEqual(await ds.get('1'), { id: '1', title: '写文档', done: false })
  const all = await ds.list()
  assert.equal(all.rows.length, 2)
  const done = await ds.list({ where: { done: true } })
  assert.deepEqual(done.rows.map((r) => r.id), ['2'])
  await ds.remove('1')
  assert.equal(await ds.get('1'), null)
})

test('createTursoSql 不回显凭据', async () => {
  const fetchStub = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    assert.equal(url, 'https://example.turso.io/v2/pipeline')
    const headers = new Headers(init?.headers)
    assert.match(headers.get('authorization') ?? '', /^Bearer /)
    assert.ok(!JSON.stringify(init?.body).includes('secret-should-not-appear-in-body'))
    return { ok: true, status: 200, async json() { return { results: [{ type: 'ok', response: { result: { cols: [], rows: [] } } }] } } } as Response
  }) as typeof fetch
  const sql = createTursoSql({ url: 'libsql://example.turso.io', token: 'secret-should-not-appear-in-body', fetch: fetchStub })
  assert.deepEqual(await sql('SELECT 1'), [])
})
