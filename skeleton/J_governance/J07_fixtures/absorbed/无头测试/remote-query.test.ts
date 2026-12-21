/**
 * 远程 HTTP 数据源查询下推契约：
 * POST /:resource/{query,grouped,keys,aggregate} 在服务端执行统一查询契约，
 * 客户端只拿结果页；底层 RelationalSqlDataSource 继续下推 SQL（engine='sql'）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Hono } from 'hono'
import { createSqliteStore } from '../backends/sqlite/sql-store.ts'
import { RelationalSqlDataSource, defineTable } from '../kernel/domain/relational.ts'
import { HttpDataSource } from '../backends/remote/data.ts'
import { mountCrud } from '../backends/remote/wire/server-routes.ts'
import {
  aggregateSource,
  groupedQuerySource,
  queryKeysSource,
  querySource,
  type AggregateSpec,
  type GroupedQuerySpec,
  type KeyQuerySpec,
  type QuerySpec,
} from '../kernel/domain/query.ts'
import type { Entity } from '../kernel/ports/data-source.ts'

interface Todo extends Entity {
  projectId: string
  title: string
  done: boolean
  priority: number
  score?: number
}

const table = defineTable<Todo>({
  collection: 'todos',
  schema: {
    table: 'remote_todos',
    columns: [
      { field: 'projectId', col: 'project_id', type: 'TEXT', filter: true },
      { field: 'title', col: 'title', type: 'TEXT' },
      { field: 'done', col: 'done', type: 'INTEGER', filter: true },
      { field: 'priority', col: 'priority', type: 'INTEGER', order: true },
      { field: 'score', col: 'score', type: 'INTEGER' },
    ],
  },
  boolFields: ['done'],
  intFields: ['priority', 'score'],
})

const TODOS: Todo[] = [
  { id: 't1', projectId: 'p1', title: '写文档', done: false, priority: 3, score: 5 },
  { id: 't2', projectId: 'p1', title: '写代码', done: true, priority: 1, score: 3 },
  { id: 't3', projectId: 'p2', title: '写测试', done: false, priority: 2, score: 8 },
  { id: 't4', projectId: 'p1', title: '发版检查', done: false, priority: 4 },
  { id: 't5', projectId: 'p2', title: '补文档', done: true, priority: 5, score: 1 },
]

async function makeRemote(t: { after: (fn: () => void) => void }) {
  const dir = mkdtempSync(path.join(tmpdir(), 'hs-remote-query-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const sql = createSqliteStore({ file: path.join(dir, 'remote.sqlite') })
  const source = new RelationalSqlDataSource<Todo>({
    sql,
    schema: table.schema,
    boolFields: [...(table.boolFields ?? [])],
    intFields: [...(table.intFields ?? [])],
  })
  await source.ensureSchema()
  for (const todo of TODOS) await source.save(todo)

  const app = new Hono()
  mountCrud(app, 'todos', source)
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(String(input))
    return app.request(`${url.pathname}${url.search}`, init)
  }
  const remote = new HttpDataSource<Todo>({ baseUrl: 'http://api.test', resource: 'todos', fetchImpl })
  return { source, remote }
}

test('HTTP 远程查询：select/grouped/keys/aggregate 在服务端执行并把 SQL 下推给关系源', async (t) => {
  const { source, remote } = await makeRemote(t)

  const specs: QuerySpec[] = [
    {},
    { filters: [{ field: 'projectId', op: 'eq', value: 'p1' }], sort: [{ field: 'priority', direction: 'desc' }], limit: 2 },
    { orFilters: [{ field: 'done', op: 'eq', value: true }, { field: 'priority', op: 'gte', value: 4 }], sort: [{ field: 'priority', direction: 'asc' }] },
    { sort: [{ field: 'priority', direction: 'asc' }], limit: 2, offset: 1 },
  ]
  for (const spec of specs) {
    const viaRemote = await querySource(remote, spec)
    const local = await querySource(source, spec)
    assert.deepEqual(viaRemote.rows, local.rows)
    assert.equal(viaRemote.nextCursor, local.nextCursor)
    assert.equal(viaRemote.engine, 'sql')
  }

  const groupedSpec: GroupedQuerySpec = {
    groupBy: ['projectId'],
    sort: [{ field: 'priority', direction: 'desc' }],
    metrics: [{ kind: 'count', as: 'n' }, { kind: 'sum', field: 'score', as: 'sumScore' }],
    limit: 1,
  }
  const grouped = await groupedQuerySource(remote, groupedSpec)
  const groupedLocal = await groupedQuerySource(source, groupedSpec)
  assert.deepEqual(grouped, groupedLocal)
  assert.equal(grouped.engine, 'sql')
  const groupedNext = await groupedQuerySource(remote, { ...groupedSpec, cursor: grouped.nextCursor })
  assert.ok(groupedNext.groups.length >= 1)
  assert.ok(groupedNext.groups.every((group) => group.keys.projectId !== 'p1'))

  const keySpec: KeyQuerySpec = { orFilters: [{ field: 'projectId', op: 'eq', value: 'p1' }, { field: 'done', op: 'eq', value: true }], limit: 2 }
  const keys = await queryKeysSource(remote, keySpec)
  const keysLocal = await queryKeysSource(source, keySpec)
  assert.deepEqual(keys, keysLocal)
  assert.equal(keys.engine, 'sql')

  const aggSpec: AggregateSpec = {
    groupBy: ['projectId'],
    metrics: [{ kind: 'count', as: 'n' }, { kind: 'avg', field: 'score', as: 'avgScore' }, { kind: 'countDistinct', field: 'title', as: 'titles' }],
  }
  assert.deepEqual(await aggregateSource(remote, aggSpec), await aggregateSource(source, aggSpec))
})

test('HTTP 远程 list：where/orderBy/direction/offset/cursor 参数在服务端生效', async (t) => {
  const { source, remote } = await makeRemote(t)
  const query = {
    where: { projectId: 'p1' },
    orderBy: { field: 'priority', direction: 'desc' as const },
    limit: 2,
    offset: 1,
  }
  assert.deepEqual(await remote.list(query), await source.list(query))

  const first = await remote.list({ orderBy: { field: 'priority', direction: 'asc' as const }, limit: 2 })
  const second = await remote.list({ orderBy: { field: 'priority', direction: 'asc' as const }, limit: 2, cursor: first.nextCursor })
  assert.deepEqual([...first.rows, ...second.rows].map((row) => row.priority), [1, 2, 3, 4])
})

test('HTTP 远程查询：非法字段/坏请求返回 400 并透传服务端错误文案', async (t) => {
  const { remote } = await makeRemote(t)
  await assert.rejects(
    () => remote.select({ filters: [{ field: 'nope', op: 'eq', value: 1 }] }),
    /字段不支持查询/,
  )
  await assert.rejects(
    () => remote.selectGrouped({ groupBy: [] }),
    /分组查询至少需要一个分组字段/,
  )
  await assert.rejects(
    () => remote.selectKeys({ cursor: 'not-a-valid-cursor' }),
    /游标不合法/,
  )
})
