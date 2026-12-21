/**
 * DataSource 端口契约测试：同一套断言，分别跑 memory / http / kv 三个后端。
 * 证明"切数据源不改内核"——业务只认端口，换电器行为不变。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { DataSource, Entity, ListQuery } from '../kernel/ports/data-source.ts'
import { MemoryDataSource } from '../backends/memory/data.ts'
import { HttpDataSource } from '../backends/remote/data.ts'
import { HotboxDataSource, type HotboxDatabase } from '../backends/kv/data.ts'
import { SqliteDataSource } from '../backends/sqlite/data.ts'
import { PostgresDataSource, type SqlQuery } from '../backends/postgres/data.ts'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

interface Todo extends Entity {
  id: string
  title: string
  done: boolean
  priority: number
}

async function runContract(make: () => DataSource<Todo>): Promise<void> {
  const ds = make()
  const t1: Todo = { id: '1', title: '写文档', done: false, priority: 3 }
  const t2: Todo = { id: '2', title: '写代码', done: true, priority: 1 }
  const t3: Todo = { id: '3', title: '写测试', done: false, priority: 2 }

  await ds.save(t1)
  await ds.save(t2)
  await ds.save(t3)

  // get
  assert.deepEqual(await ds.get('1'), t1)
  assert.equal(await ds.get('missing'), null)

  // list 全量
  assert.equal((await ds.list()).rows.length, 3)

  // where 过滤
  const done = await ds.list({ where: { done: true } })
  assert.equal(done.rows.length, 1)
  assert.equal(done.rows[0]!.id, '2')

  // 偏移分页
  const paged = await ds.list({ limit: 2, offset: 1 })
  assert.equal(paged.rows.length, 2)

  // 数字排序（priority 升序 → 1,2,3）
  const byPriority = await ds.list({ orderBy: { field: 'priority', direction: 'asc' } })
  assert.deepEqual(byPriority.rows.map((r) => r.id), ['2', '3', '1'])

  // 字符串排序（中文按拼音）
  const byTitle = await ds.list({ orderBy: { field: 'title', direction: 'asc' } })
  assert.deepEqual(byTitle.rows.map((r) => r.title), ['写测试', '写代码', '写文档'])

  // 删除
  await ds.remove('2')
  assert.equal((await ds.list()).rows.length, 2)
}

test('memory 适配器满足 DataSource 契约', async () => {
  await runContract(() => new MemoryDataSource<Todo>())
})

test('http 适配器满足 DataSource 契约（fetch 替身 → 内存后端）', async () => {
  const backend = new MemoryDataSource<Todo>()

  const fetchStub: typeof fetch = async (input, init) => {
    const url = new URL(String(input))
    const method = (init?.method ?? 'GET').toUpperCase()
    const parts = url.pathname.replace(/^\//, '').split('/')
    const id = parts.length > 1 ? decodeURIComponent(parts[1]!) : undefined

    if (method === 'GET' && id) {
      const row = await backend.get(id)
      if (!row) return new Response(null, { status: 404 })
      return new Response(JSON.stringify(row), { status: 200 })
    }
    if (method === 'GET') {
      const q: ListQuery = {}
      const limit = url.searchParams.get('limit')
      if (limit) q.limit = Number(limit)
      const offset = url.searchParams.get('offset')
      if (offset) q.offset = Number(offset)
      const cursor = url.searchParams.get('cursor')
      if (cursor) q.cursor = cursor
      const orderBy = url.searchParams.get('orderBy')
      if (orderBy) q.orderBy = { field: orderBy, direction: url.searchParams.get('direction') === 'desc' ? 'desc' : 'asc' }
      const where = url.searchParams.get('where')
      if (where) q.where = JSON.parse(where) as Record<string, unknown>
      return new Response(JSON.stringify(await backend.list(q)), { status: 200 })
    }
    if (method === 'PUT' && init?.body) {
      await backend.save(JSON.parse(String(init.body)) as Todo)
      return new Response(null, { status: 200 })
    }
    if (method === 'DELETE' && id) {
      await backend.remove(id)
      return new Response(null, { status: 200 })
    }
    return new Response(null, { status: 405 })
  }

  const ds = new HttpDataSource<Todo>({
    baseUrl: 'http://api',
    resource: 'todos',
    fetchImpl: fetchStub,
  })
  await runContract(() => ds)
})

test('kv（热铁盒）满足 DataSource 契约', async () => {
  // 平台注入的 Database 用内存假件顶替：get/listKeys 异步、set/delete 同步，与热铁盒一致。
  const store = new Map<string, string>()
  const fake: HotboxDatabase = {
    async get(key) {
      return store.get(key) ?? null
    },
    set(key, value) {
      store.set(key, value)
    },
    delete(key) {
      store.delete(key)
    },
    async listKeys() {
      return [...store.keys()]
    },
  }
  await runContract(() => new HotboxDataSource<Todo>(fake, 'todos'))
})

test('sqlite（Node 内置 SQLite）满足 DataSource 契约', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'hs-sqlite-'))
  const ds = new SqliteDataSource<Todo>({ file: path.join(dir, 'test.sqlite'), table: 'todos' })
  await runContract(() => ds)
  ds.close()
  rmSync(dir, { recursive: true, force: true })
})

test('postgres（注入 SQL 执行器）满足 DataSource 契约', async () => {
  const rows = new Map<string, string>()
  const query: SqlQuery = async (text, params = []) => {
    if (text.startsWith('SELECT data')) {
      if (params.length) {
        const data = rows.get(String(params[0]))
        return data ? [{ data }] : []
      }
      return [...rows.values()].map((data) => ({ data }))
    }
    if (text.startsWith('INSERT INTO')) {
      rows.set(String(params[0]), String(params[1]))
      return []
    }
    if (text.startsWith('DELETE FROM')) {
      rows.delete(String(params[0]))
      return []
    }
    throw new Error(`未知 SQL：${text}`)
  }
  await runContract(() => new PostgresDataSource<Todo>({ query, table: 'todos' }))
})

// local 需要浏览器 IndexedDB，归 Playwright，不在 node --test 里。
test.skip('local（IndexedDB）满足 DataSource 契约', () => {})
