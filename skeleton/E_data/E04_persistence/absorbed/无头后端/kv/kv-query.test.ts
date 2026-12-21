/** KV 适配器查询契约：无服务端索引，select* 单次批量读取后按内核语义等价求值。 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HotboxDataSource, type HotboxDatabase } from './data.ts'
import {
  aggregateSource,
  groupedQuerySource,
  queryKeysSource,
  querySource,
  runAggregateInMemory,
  runGroupedQueryInMemory,
  runKeyQueryInMemory,
  runQueryInMemory,
  type AggregateSpec,
  type GroupedQuerySpec,
  type QuerySpec,
} from '../../kernel/domain/query.ts'
import type { Entity } from '../../kernel/ports/data-source.ts'

interface Item extends Entity {
  group: string
  title: string
  at: number
  score?: number
}

const ITEMS: Item[] = [
  { id: 'i1', group: 'a', title: 'Alpha', at: 100, score: 5 },
  { id: 'i2', group: 'b', title: 'Beta', at: 200, score: 3 },
  { id: 'i3', group: 'a', title: 'Gamma 测试', at: 300 },
  { id: 'i4', group: 'b', title: 'Delta_测试', at: 150, score: 8 },
]

function makeKv() {
  const store = new Map<string, string>()
  let getManyCalls = 0
  const db: HotboxDatabase = {
    async get(key) { return store.get(key) ?? null },
    async getMany(keys) {
      getManyCalls += 1
      return new Map(keys.map((key) => [key, store.get(key) ?? null]))
    },
    set(key, value) { store.set(key, value) },
    delete(key) { store.delete(key) },
    async listKeys() { return [...store.keys()] },
  }
  const source = new HotboxDataSource<Item>(db, 'items')
  return { source, calls: () => getManyCalls }
}

test('KV 适配器 queries：单次扫描并保持 SQL/内存等价语义', async () => {
  const { source, calls } = makeKv()
  for (const item of ITEMS) await source.save(item)

  const spec: QuerySpec = {
    filters: [{ field: 'at', op: 'gte', value: 150 }],
    sort: [{ field: 'at', direction: 'desc' }],
    limit: 2,
  }
  const page = await querySource(source, spec)
  assert.deepEqual(page.rows, runQueryInMemory(ITEMS, spec).rows)
  assert.equal(page.engine, 'memory')
  assert.equal(calls(), 1)

  const groupedSpec: GroupedQuerySpec = {
    groupBy: ['group'],
    sort: [{ field: 'at', direction: 'asc' }],
    metrics: [{ kind: 'count', as: 'n' }, { kind: 'sum', field: 'score', as: 'sumScore' }],
  }
  const grouped = await groupedQuerySource(source, groupedSpec)
  assert.deepEqual(grouped.groups, runGroupedQueryInMemory(ITEMS, groupedSpec).groups)
  assert.equal(calls(), 2)

  const keys = await queryKeysSource(source, { filters: [{ field: 'group', op: 'eq', value: 'a' }], limit: 10 })
  assert.deepEqual(keys, runKeyQueryInMemory(ITEMS, { filters: [{ field: 'group', op: 'eq', value: 'a' }], limit: 10 }))
  assert.equal(calls(), 3)

  const aggSpec: AggregateSpec = { groupBy: ['group'], metrics: [{ kind: 'count', as: 'n' }, { kind: 'max', field: 'at', as: 'latest' }] }
  assert.deepEqual(await aggregateSource(source, aggSpec), runAggregateInMemory(ITEMS, aggSpec))
  assert.equal(calls(), 4)
})
