/** 流水查询层：QuerySpec 组装与内存求值（项目测试不依赖具体后端，SQL 下推一致性在地基测试里守）。 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MemSource } from './_mem-source.ts'
import {
  countLedgerEntries,
  groupLedgerEntries,
  ledgerSearchSpec,
  ledgerStatsByCategory,
  ledgerCategoryUsageAgg,
  listLedgerEntryIds,
  searchLedgerEntries,
} from '../shared/data/queries/ledger.ts'
import { categoryId } from '../shared/domain/ledger.ts'
import type { LedgerEntry } from '../shared/domain/types.ts'

const DEALS = categoryId('报价')

function entry(id: string, patch: Partial<LedgerEntry>): LedgerEntry {
  return { id, projectId: 'p1', category: DEALS, subject: '', summary: `条目 ${id}`, content: '', by: '', at: 1000, ...patch }
}

async function seeded(): Promise<MemSource<LedgerEntry>> {
  const source = new MemSource<LedgerEntry>()
  await source.save(entry('e1', { at: 1000, status: 'open', summary: '铜线报价' }))
  await source.save(entry('e2', { at: 3000, status: 'done', summary: '开关报价', content: '含安装' }))
  await source.save(entry('e3', { at: 2000, subject: '遵义', content: '折扣 10% 与下划线_口径' }))
  await source.save(entry('e4', { at: 4000, projectId: 'p2', status: 'doing', summary: '别的项目' }))
  return source
}

test('检索规格：条件齐全、最新在前、limit 生效、返回内存执行路径', async () => {
  const source = await seeded()
  const page = await searchLedgerEntries(source, { projectId: 'p1' })
  assert.deepEqual(page.rows.map((r) => r.id), ['e2', 'e3', 'e1'])
  assert.equal(page.engine, 'memory')
  assert.equal((await searchLedgerEntries(source, { projectId: 'p1', limit: 1 })).rows.length, 1)
  assert.deepEqual((await searchLedgerEntries(source, { projectId: 'p1', status: 'done' })).rows.map((r) => r.id), ['e2'])
  assert.deepEqual((await searchLedgerEntries(source, { projectId: 'p1', subject: '遵义' })).rows.map((r) => r.id), ['e3'])
  assert.deepEqual((await searchLedgerEntries(source, { projectId: 'p1', category: DEALS, q: '安装' })).rows.map((r) => r.id), ['e2'])
})

test('关键词按字面匹配：% 与 _ 是普通字符，不会变成通配符', async () => {
  const source = await seeded()
  assert.deepEqual((await searchLedgerEntries(source, { q: '10%' })).rows.map((r) => r.id), ['e3'])
  assert.deepEqual((await searchLedgerEntries(source, { q: '_口径' })).rows.map((r) => r.id), ['e3'])
})

test('键集游标：逐页翻完不重不漏（同一排序下）', async () => {
  const source = await seeded()
  const first = await searchLedgerEntries(source, { projectId: 'p1', limit: 2 })
  assert.deepEqual(first.rows.map((r) => r.id), ['e2', 'e3'])
  assert.ok(first.nextCursor)
  const second = await searchLedgerEntries(source, { projectId: 'p1', limit: 2, cursor: first.nextCursor })
  assert.deepEqual(second.rows.map((r) => r.id), ['e1'])
  assert.equal(second.nextCursor, undefined)
})

test('统计与用量：交叉表与首末时间都按读时聚合给出', async () => {
  const source = await seeded()
  const stats = await ledgerStatsByCategory(source, 'p1')
  assert.deepEqual(stats.get(DEALS), { open: 1, doing: 0, done: 1, total: 3 })
  const usage = await ledgerCategoryUsageAgg(source, 'p1')
  assert.deepEqual(usage.get(DEALS), { count: 3, firstAt: 1000, lastAt: 3000 })
  // 缺省 = 全项目聚合
  assert.equal((await ledgerCategoryUsageAgg(source)).get(DEALS)?.count, 4)
})

test('规格只含声明的字段与操作：不会静默塞入未声明条件', () => {
  const spec = ledgerSearchSpec({ projectId: 'p1', category: DEALS, q: '  报价  ', limit: 5 })
  assert.deepEqual(spec.filters, [
    { field: 'projectId', op: 'eq', value: 'p1' },
    { field: 'category', op: 'eq', value: DEALS },
  ])
  assert.deepEqual(spec.match, { fields: ['summary', 'content', 'subject', 'by'], term: '报价' })
  assert.deepEqual(spec.sort, [{ field: 'at', direction: 'desc' }])
  assert.equal(spec.limit, 5)
  assert.equal(ledgerSearchSpec({ q: '   ' }).match, undefined)
})


test('偏移分页与总数：同条件总数稳定，offset 翻页不重不漏', async () => {
  const source = await seeded()
  const input = { projectId: 'p1', sort: [{ field: 'at' as const, direction: 'asc' as const }] }
  assert.equal(await countLedgerEntries(source, input), 3)
  const p1 = await searchLedgerEntries(source, { ...input, limit: 2, offset: 0 })
  const p2 = await searchLedgerEntries(source, { ...input, limit: 2, offset: 2 })
  assert.deepEqual(p1.rows.map((r) => r.id), ['e1', 'e3'])
  assert.deepEqual(p2.rows.map((r) => r.id), ['e2'])
  assert.equal(await countLedgerEntries(source, { ...input, q: '报价' }), 2)
  assert.equal(await countLedgerEntries(source, { projectId: 'p1', status: 'done' }), 1)
})

test('分组查询：组游标不拆组、逐页取完与一次取全一致；组内排序生效', async () => {
  const source = await seeded()
  const input = { projectId: 'p1', groupBy: 'status', sort: [{ field: 'at' as const, direction: 'desc' as const }], limit: 1 }
  const oneShot = await groupLedgerEntries(source, { ...input, limit: 100 })
  const pages: typeof oneShot.groups = []
  let cursor: string | undefined
  for (let guard = 0; guard < 10; guard += 1) {
    const page = await groupLedgerEntries(source, { ...input, cursor })
    pages.push(...page.groups)
    cursor = page.nextCursor
    if (!cursor) break
  }
  assert.deepEqual(pages, oneShot.groups)
  const done = oneShot.groups.find((g) => g.keys.status === 'done')
  assert.ok(done)
  assert.equal(done.count, 1)
})

test('全选结果键：只回 id、按 id 升序、支持与检索一致的多选筛选', async () => {
  const source = await seeded()
  const all = await listLedgerEntryIds(source, { projectId: 'p1' })
  assert.deepEqual(all.ids, ['e1', 'e2', 'e3'])
  assert.equal(all.engine, 'memory')
  const openOrDone = await listLedgerEntryIds(source, { projectId: 'p1', statuses: ['open', 'done'] })
  assert.deepEqual(openOrDone.ids, ['e1', 'e2'])
  const orLogic = await listLedgerEntryIds(source, { projectId: 'p1', statuses: ['done'], categories: [], filterLogic: 'or', q: '安装' })
  assert.deepEqual(orLogic.ids, ['e2'])
})
