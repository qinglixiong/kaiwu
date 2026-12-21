/**
 * 查询层一致性测试：同一份 QuerySpec 在 SQL 下推与内存求值两条路径上必须给出同样结果。
 * 这条测试是"业务只写一种查询、部署形态随便换"的守门人。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createSqliteStore } from '../backends/sqlite/sql-store.ts'
import { RelationalSqlDataSource, defineTable, type TableDefinition } from '../kernel/domain/relational.ts'
import {
  aggregateSource,
  encodeCursor,
  groupedQuerySource,
  queryKeysSource,
  querySource,
  runAggregateInMemory,
  runGroupedQueryInMemory,
  runKeyQueryInMemory,
  runQueryInMemory,
  type AggregateSpec,
  type GroupedQuerySpec,
  type KeyQuerySpec,
  type QuerySpec,
} from '../kernel/domain/query.ts'
import type { DataSource, Entity } from '../kernel/ports/data-source.ts'

interface Note extends Entity {
  projectId: string
  category?: string | null
  title: string
  body: string
  at: number
  pinned: boolean
  score?: number
}

const table: TableDefinition = defineTable<Note>({
  collection: 'notes',
  schema: {
    table: 'q_notes',
    columns: [
      { field: 'projectId', col: 'project_id', type: 'TEXT', filter: true },
      { field: 'category', col: 'category', type: 'TEXT', filter: true },
      { field: 'title', col: 'title', type: 'TEXT' },
      { field: 'body', col: 'body', type: 'TEXT' },
      { field: 'at', col: 'at', type: 'INTEGER', filter: true, order: true },
      { field: 'pinned', col: 'pinned', type: 'INTEGER', filter: true },
      { field: 'score', col: 'score', type: 'INTEGER' },
    ],
    ddl: [`CREATE INDEX IF NOT EXISTS idx_q_notes_project_at ON q_notes (project_id, at DESC)`],
  },
  boolFields: ['pinned'],
  intFields: ['at', 'score'],
})

const NOTES: Note[] = [
  { id: 'n1', projectId: 'p1', category: 'a', title: 'Alpha 报价', body: '铜线 2.5 平方', at: 100, pinned: true, score: 5 },
  { id: 'n2', projectId: 'p1', category: 'b', title: 'Beta 施工', body: '墙面找平', at: 200, pinned: false, score: 3 },
  { id: 'n3', projectId: 'p2', category: 'a', title: 'Gamma 报价', body: '开关面板', at: 300, pinned: false },
  { id: 'n4', projectId: 'p1', category: 'a', title: 'Delta 10% 折扣', body: '下划线_测试', at: 150, pinned: true, score: 8 },
  { id: 'n5', projectId: 'p2', category: 'c', title: 'Epsilon', body: '无状态', at: 250, pinned: false, score: 1 },
  { id: 'n7', projectId: 'p9', title: 'Zeta 未分类', body: '空分类测试', at: 50, pinned: false },
]

async function makePair(t: { after: (fn: () => void) => void }): Promise<{ sqlSource: DataSource<Note>; memSource: DataSource<Note> }> {
  const dir = mkdtempSync(path.join(tmpdir(), 'hs-query-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const sql = createSqliteStore({ file: path.join(dir, 'query.sqlite') })
  const sqlSource = new RelationalSqlDataSource<Note>({
    sql,
    schema: table.schema,
    boolFields: [...(table.boolFields ?? [])],
    intFields: [...(table.intFields ?? [])],
    jsonFields: [...(table.jsonFields ?? [])],
  })
  await (sqlSource as RelationalSqlDataSource<Note>).ensureSchema()
  for (const note of NOTES) await sqlSource.save(note)
  const memory = new Map(NOTES.map((n) => [n.id, n]))
  const memSource: DataSource<Note> = {
    get: async (id) => memory.get(id) ?? null,
    list: async () => ({ rows: [...memory.values()] }),
    save: async (e) => { memory.set(e.id, e) },
    remove: async (id) => { memory.delete(id) },
  }
  return { sqlSource, memSource }
}

const specs: { name: string; spec: QuerySpec }[] = [
  { name: '无条件默认分页', spec: {} },
  { name: '等值过滤 + 时间倒序', spec: { filters: [{ field: 'projectId', op: 'eq', value: 'p1' }], sort: [{ field: 'at', direction: 'desc' }], limit: 2 } },
  { name: 'in + 布尔过滤', spec: { filters: [{ field: 'pinned', op: 'eq', value: true }, { field: 'category', op: 'in', value: ['a', 'b'] }], sort: [{ field: 'at', direction: 'desc' }] } },
  { name: '区间 + 非空', spec: { filters: [{ field: 'at', op: 'between', value: [150, 300] }, { field: 'score', op: 'notNull' }], sort: [{ field: 'at', direction: 'asc' }] } },
  { name: '关键字跨字段匹配（大小写不敏感）', spec: { match: { fields: ['title', 'body'], term: '报价' }, sort: [{ field: 'at', direction: 'desc' }] } },
  { name: 'LIKE 转义（% 与 _ 按字面）', spec: { filters: [{ field: 'title', op: 'like', value: '10% 折' }] } },
  { name: 'LIKE 转义下划线', spec: { filters: [{ field: 'body', op: 'like', value: '_测试' }] } },
  { name: '前缀匹配', spec: { filters: [{ field: 'title', op: 'prefix', value: 'Gamma' }] } },
  { name: '不包含（notLike）', spec: { filters: [{ field: 'body', op: 'notLike', value: '铜线' }], sort: [{ field: 'at', direction: 'asc' }] } },
  { name: '空值（isEmpty / isNotEmpty）', spec: { filters: [{ field: 'category', op: 'isEmpty' }] } },
  { name: '非空（isNotEmpty）', spec: { filters: [{ field: 'category', op: 'isNotEmpty' }, { field: 'projectId', op: 'eq', value: 'p1' }], sort: [{ field: 'at', direction: 'asc' }] } },
  { name: '条件组 OR（orFilters）', spec: { filters: [{ field: 'projectId', op: 'eq', value: 'p1' }], orFilters: [{ field: 'category', op: 'eq', value: 'b' }, { field: 'at', op: 'gte', value: 150 }], sort: [{ field: 'at', direction: 'asc' }] } },
  { name: '多字段排序 + id 兜底', spec: { sort: [{ field: 'category', direction: 'asc' }, { field: 'at', direction: 'desc' }] } },
  { name: '偏移分页（无游标）', spec: { sort: [{ field: 'at', direction: 'asc' }], limit: 2, offset: 2 } },
]

test('SQL 下推与内存求值：同一 QuerySpec 结果逐行一致', async (t) => {
  const { sqlSource, memSource } = await makePair(t)
  for (const { name, spec } of specs) {
    const viaSql = await querySource(sqlSource, spec)
    const viaMem = runQueryInMemory(NOTES, spec)
    assert.deepEqual(viaSql.rows, viaMem.rows, `结果不一致：${name}`)
    assert.equal(viaSql.engine, 'sql')
    assert.equal(viaMem.engine, 'memory')
  }
  const viaMemAdapter = await querySource(memSource, specs[1]!.spec)
  assert.equal(viaMemAdapter.engine, 'memory')
  assert.deepEqual(viaMemAdapter.rows, (await querySource(sqlSource, specs[1]!.spec)).rows)
})

test('键集游标：逐页取完与一次取全同序同集合，且不因插入重复/遗漏', async (t) => {
  const { sqlSource, memSource } = await makePair(t)
  const spec: QuerySpec = { sort: [{ field: 'at', direction: 'desc' }] }
  const oneShot = NOTES.slice().sort((a, b) => b.at - a.at || a.id.localeCompare(b.id))

  for (const source of [sqlSource, memSource]) {
    const collected: string[] = []
    let cursor: string | undefined
    for (let guard = 0; guard < 10; guard += 1) {
      const page = await querySource(source, { ...spec, limit: 2, cursor })
      collected.push(...page.rows.map((r) => r.id))
      cursor = page.nextCursor
      if (!cursor) break
    }
    assert.deepEqual(collected, oneShot.map((n) => n.id))
  }

  // 翻页途中插入新行（at 更大，落在已读区）不应导致旧页内容重复或跳过
  const first = await querySource(sqlSource, { ...spec, limit: 2 })
  await sqlSource.save({ id: 'n6', projectId: 'p9', category: 'z', title: '新条目', body: '', at: 999, pinned: false })
  const second = await querySource(sqlSource, { ...spec, limit: 2, cursor: first.nextCursor })
  assert.ok(!second.rows.some((r) => first.rows.some((f) => f.id === r.id)), '第二页不应重复第一页')
  assert.ok(!second.rows.some((r) => r.id === 'n6'), '新插入的更晚条目不应跳进已翻过的页')
})

const aggs: { name: string; spec: AggregateSpec }[] = [
  {
    name: '按类别计数 + 分数汇总',
    spec: { groupBy: ['category'], metrics: [{ kind: 'count', as: 'total' }, { kind: 'sum', field: 'score', as: 'score' }, { kind: 'max', field: 'at', as: 'latest' }] },
  },
  { name: '按状态计数（含 null 分组）', spec: { groupBy: ['category'], metrics: [{ kind: 'countDistinct', field: 'projectId', as: 'projects' }] } },
  { name: '整体平均分（无分组）', spec: { metrics: [{ kind: 'avg', field: 'score', as: 'avgScore' }, { kind: 'count', as: 'n' }] } },
]

test('聚合：SQL 与内存同一 AggregateSpec 结果一致', async (t) => {
  const { sqlSource, memSource } = await makePair(t)
  for (const { name, spec } of aggs) {
    const viaSql = await aggregateSource(sqlSource, spec)
    const viaMem = runAggregateInMemory(NOTES, spec)
    assert.deepEqual(viaSql, viaMem, `聚合不一致：${name}`)
  }
  const filtered = await aggregateSource(memSource, { filters: [{ field: 'projectId', op: 'eq', value: 'p1' }], metrics: [{ kind: 'count', as: 'n' }] })
  assert.equal(filtered[0]!.metrics.n, 3)
})

const groupedSpecs: { name: string; spec: GroupedQuerySpec }[] = [
  {
    name: '按类别分组 + 全部统计口径 + 组内时间倒序（缺省统计名）',
    spec: {
      groupBy: ['category'],
      sort: [{ field: 'at', direction: 'desc' }],
      metrics: [
        { kind: 'count' },
        { kind: 'countDistinct', field: 'projectId' },
        { kind: 'sum', field: 'score' },
        { kind: 'avg', field: 'score' },
        { kind: 'min', field: 'at' },
        { kind: 'max', field: 'at' },
      ],
    },
  },
  {
    name: '过滤 + 关键字 + 多键组内排序 + 组内小计',
    spec: {
      filters: [{ field: 'projectId', op: 'eq', value: 'p1' }],
      match: { fields: ['title', 'body', 'category'], term: '报价' },
      groupBy: ['category'],
      sort: [{ field: 'pinned', direction: 'desc' }, { field: 'at', direction: 'asc' }],
      metrics: [{ kind: 'count', as: 'n' }, { kind: 'sum', field: 'score', as: 'sumScore' }],
    },
  },
  {
    name: '多字段分组（含布尔列）',
    spec: {
      groupBy: ['category', 'pinned'],
      sort: [{ field: 'at', direction: 'asc' }],
      metrics: [{ kind: 'count', as: 'n' }, { kind: 'avg', field: 'score', as: 'avgScore' }],
    },
  },
]

test('分组查询：SQL 下推与内存求值逐组、逐行、逐指标一致', async (t) => {
  const { sqlSource, memSource } = await makePair(t)
  for (const { name, spec } of groupedSpecs) {
    const viaSql = await groupedQuerySource(sqlSource, spec)
    const viaMem = runGroupedQueryInMemory(NOTES, spec)
    assert.equal(viaSql.engine, 'sql')
    assert.equal(viaMem.engine, 'memory')
    assert.deepEqual(viaSql.groups, viaMem.groups, `分组结果不一致：${name}`)
    assert.equal(viaSql.nextCursor, viaMem.nextCursor, `分组游标不一致：${name}`)
  }
  const viaMemAdapter = await groupedQuerySource(memSource, groupedSpecs[0]!.spec)
  assert.equal(viaMemAdapter.engine, 'memory')
  assert.deepEqual(viaMemAdapter.groups, (await groupedQuerySource(sqlSource, groupedSpecs[0]!.spec)).groups)
})

test('分组游标：按组翻页不拆分同一组，逐页取完与一次取全同序同集合', async (t) => {
  const { sqlSource, memSource } = await makePair(t)
  const spec: GroupedQuerySpec = {
    groupBy: ['category'],
    sort: [{ field: 'at', direction: 'desc' }],
    metrics: [{ kind: 'count', as: 'n' }, { kind: 'sum', field: 'score', as: 'sumScore' }],
  }
  const oneShot = await groupedQuerySource(sqlSource, { ...spec, limit: 100 })
  const expectedGroups = oneShot.groups.map((group) => ({
    keys: group.keys,
    count: group.count,
    metrics: group.metrics,
    ids: group.rows.map((row) => row.id),
  }))
  // 分组键含 null，按 SQLite 语义 NULL 最小排在最前；组内整组返回，绝不把一组拆到两页
  assert.deepEqual(expectedGroups.map((group) => group.keys.category ?? null), [null, 'a', 'b', 'c'])
  for (const source of [sqlSource, memSource]) {
    const pages: typeof expectedGroups = []
    let cursor: string | undefined
    for (let guard = 0; guard < 10; guard += 1) {
      const page = await groupedQuerySource(source, { ...spec, limit: 2, cursor })
      assert.equal(page.groups.length <= 2, true)
      for (const group of page.groups) {
        pages.push({ keys: group.keys, count: group.count, metrics: group.metrics, ids: group.rows.map((row) => row.id) })
      }
      cursor = page.nextCursor
      if (!cursor) break
    }
    assert.deepEqual(pages, expectedGroups)
  }
})

const keySpecs: { name: string; spec: KeyQuerySpec }[] = [
  { name: '全部结果 id', spec: {} },
  { name: '等值过滤 + id 集合', spec: { filters: [{ field: 'projectId', op: 'eq', value: 'p1' }] } },
  { name: '关键字 + OR 条件', spec: { orFilters: [{ field: 'category', op: 'eq', value: 'a' }, { field: 'at', op: 'gte', value: 250 }] } },
]

test('匹配键查询：SQL 与内存只产出 id 且逐页一致', async (t) => {
  const { sqlSource, memSource } = await makePair(t)
  for (const { name, spec } of keySpecs) {
    const viaSql = await queryKeysSource(sqlSource, { ...spec, limit: 2 })
    const viaMem = await queryKeysSource(memSource, { ...spec, limit: 2 })
    const direct = runKeyQueryInMemory(NOTES, { ...spec, limit: 2 })
    assert.equal(viaSql.engine, 'sql')
    assert.equal(viaMem.engine, 'memory')
    assert.equal(direct.engine, 'memory')
    assert.deepEqual(viaSql.ids, viaMem.ids, `键查询不一致：${name}`)
    assert.deepEqual(viaSql.ids, direct.ids, `键查询内存直算不一致：${name}`)
    assert.equal(viaSql.nextCursor, viaMem.nextCursor, `键查询游标不一致：${name}`)
    assert.equal(viaSql.nextCursor, direct.nextCursor, `键查询游标内存直算不一致：${name}`)
  }
  const all = await queryKeysSource(sqlSource, { limit: 100 })
  const ids = await (async () => {
    const collected: string[] = []
    let cursor: string | undefined
    for (let guard = 0; guard < 10; guard += 1) {
      const page = await queryKeysSource(sqlSource, { limit: 2, cursor })
      collected.push(...page.ids)
      cursor = page.nextCursor
      if (!cursor) break
    }
    return collected
  })()
  assert.deepEqual(ids, all.ids)
  assert.deepEqual(all.ids, all.ids.slice().sort())
})

test('分组与键查询：非法分组/游标直接报错', async (t) => {
  const { sqlSource, memSource } = await makePair(t)
  await assert.rejects(() => groupedQuerySource(sqlSource, { groupBy: [] }), /分组查询至少需要一个分组字段/)
  await assert.rejects(() => groupedQuerySource(memSource, { groupBy: [] }), /分组查询至少需要一个分组字段/)
  await assert.rejects(() => groupedQuerySource(sqlSource, { groupBy: ['category'], cursor: encodeCursor(['a', 'b']) }), /游标与分组字段不匹配/)
  await assert.rejects(() => groupedQuerySource(memSource, { groupBy: ['category'], cursor: encodeCursor(['a', 'b']) }), /游标与分组字段不匹配/)
  await assert.rejects(() => queryKeysSource(sqlSource, { cursor: encodeCursor(['a', 'b']) }), /游标与键查询不匹配/)
  await assert.rejects(() => queryKeysSource(memSource, { cursor: encodeCursor(['a', 'b']) }), /游标与键查询不匹配/)
  await assert.rejects(() => groupedQuerySource(sqlSource, { groupBy: ['nope'] }), /字段不支持查询/)
  await assert.rejects(() => queryKeysSource(sqlSource, { filters: [{ field: 'nope', op: 'eq', value: 1 }] }), /字段不支持查询/)
  await assert.rejects(
    async () => runKeyQueryInMemory(NOTES, { filters: [{ field: 'nope', op: 'eq', value: 1 }] }, { fields: ['id', ...table.schema.columns.map((c) => c.field)] }),
    /字段不支持查询/,
  )
})

test('非法字段与坏游标：直接报错，不静默返回错数据', async (t) => {
  const { sqlSource, memSource } = await makePair(t)
  await assert.rejects(() => querySource(sqlSource, { filters: [{ field: 'nope', op: 'eq', value: 1 }] }), /字段不支持查询/)
  await assert.rejects(async () => runQueryInMemory(NOTES, { filters: [{ field: 'nope', op: 'eq', value: 1 }] }, { fields: table.schema.columns.map((c) => c.field) }), /字段不支持查询/)
  await assert.rejects(() => querySource(memSource, { cursor: 'xxx-not-base64' }), /游标不合法/)
})
