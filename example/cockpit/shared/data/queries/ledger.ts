/**
 * 信息流水的类型化查询（项目侧业务查询，规则在内核 query.ts）。
 *
 * 为什么单独一层：检索、状态看板、类别用量都是"查哪些行 + 怎么排 + 怎么统计"，
 * 统一写成 QuerySpec 后由内核 querySource/aggregateSource 执行——SQL 部署下推到数据库，
 * KV/内存部署走等价求值（返回里的 engine 说明实际路径），业务代码不判断适配器类型。
 */
import {
  aggregateSource,
  groupedQuerySource,
  queryKeysSource,
  querySource,
  type QueryEngine,
  type QuerySpec,
  type SortSpec,
} from '@kernel/domain/query.ts'
import type { DataSource } from '@kernel/ports/data-source.ts'
import type { LedgerCategoryStats } from '../../domain/ledger.ts'
import type { LedgerEntry } from '../../domain/types.ts'

/** 关键词检索覆盖的字段（与人工检索口径一致：摘要头、正文、主体、登记者） */
export const LEDGER_SEARCH_FIELDS = ['summary', 'content', 'subject', 'by'] as const

export interface LedgerSearchInput {
  projectId?: string
  /** 类别 ID（业务层已把类别名转成 ID） */
  category?: string
  /** 类别 ID 多选（同维度 OR） */
  categories?: string[]
  subject?: string
  status?: string
  /** 状态多选（同维度 OR） */
  statuses?: string[]
  /** 类别维度与状态维度的组合方式：缺省 and；or 走 QuerySpec.orFilters 下推 */
  filterLogic?: 'and' | 'or'
  /** 关键词：大小写不敏感，命中任一检索字段 */
  q?: string
  /** 缺省 50，最新在前 */
  limit?: number
  /** 排序规则：缺省最新在前（at desc） */
  sort?: readonly SortSpec[]
  /** 偏移分页（仅无 cursor 时生效）：后台表格页码跳转 */
  offset?: number
  /** 键集游标：上一页的 nextCursor，翻页不随写入漂移 */
  cursor?: string | null
}

/** 同维度内单值 + 多选取交集，收敛为一个可放进 orFilters 的条件 */
function dimensionFilter(field: string, single: string | undefined, multi: readonly string[] | undefined) {
  const unique = multi?.length ? [...new Set(multi)] : []
  if (single && unique.length) return { field, op: 'in' as const, value: unique.includes(single) ? [single] : [] }
  if (single) return { field, op: 'eq' as const, value: single }
  if (unique.length) return { field, op: 'in' as const, value: unique }
  return undefined
}

function ledgerWhereSpec(input: LedgerSearchInput): Pick<QuerySpec, 'filters' | 'orFilters' | 'match'> {
  const filters: NonNullable<QuerySpec['filters']>[number][] = []
  if (input.projectId) filters.push({ field: 'projectId', op: 'eq', value: input.projectId })
  const categoryFilter = dimensionFilter('category', input.category, input.categories)
  const statusFilter = dimensionFilter('status', input.status, input.statuses)
  const term = input.q?.trim()
  const match = term ? { fields: [...LEDGER_SEARCH_FIELDS], term } : undefined
  if (input.filterLogic === 'or' && categoryFilter && statusFilter) {
    // 维度间任一满足：固定条件（项目/主体）仍 AND，类别/状态进 OR 组
    if (input.subject) filters.push({ field: 'subject', op: 'eq', value: input.subject })
    return { filters, orFilters: [categoryFilter, statusFilter], match }
  }
  if (categoryFilter) filters.push(categoryFilter)
  if (input.subject) filters.push({ field: 'subject', op: 'eq', value: input.subject })
  if (statusFilter) filters.push(statusFilter)
  return { filters, match }
}

export function ledgerSearchSpec(input: LedgerSearchInput): QuerySpec {
  const where = ledgerWhereSpec(input)
  return {
    ...where,
    sort: input.sort?.length ? input.sort : [{ field: 'at', direction: 'desc' }],
    limit: input.limit ?? 50,
    offset: input.offset,
    cursor: input.cursor,
  }
}

/** 检索一页流水（最新在前） */
export async function searchLedgerEntries(
  source: DataSource<LedgerEntry>,
  input: LedgerSearchInput,
): Promise<{ rows: LedgerEntry[]; nextCursor?: string; engine: QueryEngine }> {
  return querySource(source, ledgerSearchSpec(input))
}

/** 与检索同条件的总条数（表格服务端模式页码用） */
export async function countLedgerEntries(
  source: DataSource<LedgerEntry>,
  input: LedgerSearchInput,
): Promise<number> {
  const where = ledgerWhereSpec(input)
  const rows = await aggregateSource(source, {
    ...where,
    metrics: [{ kind: 'count', as: 'total' }],
  })
  return Number(rows[0]?.metrics.total ?? 0)
}

/** 分组查询一页（组间按组键升序，组内按 input.sort，游标按组翻页不拆组） */
export async function groupLedgerEntries(
  source: DataSource<LedgerEntry>,
  input: LedgerSearchInput & { groupBy: string },
): Promise<{
  groups: { keys: Record<string, unknown>; count: number; metrics: Record<string, number | null>; rows: LedgerEntry[] }[]
  nextCursor?: string
  engine: QueryEngine
}> {
  const where = ledgerWhereSpec(input)
  const spec = ledgerSearchSpec(input)
  return groupedQuerySource(source, {
    ...where,
    groupBy: [input.groupBy],
    sort: spec.sort,
    limit: input.limit ?? 50,
    cursor: input.cursor,
  })
}

/** 当前条件命中的全部行 id（只取 id，按 id 升序游标遍历；用于服务端“选择全部结果”） */
export async function listLedgerEntryIds(
  source: DataSource<LedgerEntry>,
  input: LedgerSearchInput,
): Promise<{ ids: string[]; engine: QueryEngine }> {
  const where = ledgerWhereSpec(input)
  const ids: string[] = []
  let cursor: string | undefined
  let engine: QueryEngine = 'memory'
  for (let guard = 0; guard < 10000; guard += 1) {
    const page = await queryKeysSource(source, { ...where, limit: 1000, cursor })
    ids.push(...page.ids)
    engine = page.engine
    cursor = page.nextCursor
    if (!cursor) break
  }
  return { ids, engine }
}

/** 类别 × 状态计数：一个聚合查询出交叉表，不把行拉进内存逐条累加 */
export async function ledgerStatsByCategory(
  source: DataSource<LedgerEntry>,
  projectId?: string,
): Promise<Map<string, LedgerCategoryStats>> {
  const rows = await aggregateSource(source, {
    filters: projectId ? [{ field: 'projectId', op: 'eq', value: projectId }] : [],
    groupBy: ['category', 'status'],
    metrics: [{ kind: 'count', as: 'count' }],
  })
  const out = new Map<string, LedgerCategoryStats>()
  for (const row of rows) {
    const category = String(row.keys.category ?? '')
    const stats = out.get(category) ?? { open: 0, doing: 0, done: 0, total: 0 }
    const count = row.metrics.count ?? 0
    stats.total += count
    const status = row.keys.status
    if (status === 'open' || status === 'doing' || status === 'done') stats[status] += count
    out.set(category, stats)
  }
  return out
}

/** 类别用量：count + 首末时间（读时聚合，条目是唯一事实） */
export async function ledgerCategoryUsageAgg(
  source: DataSource<LedgerEntry>,
  projectId?: string,
): Promise<Map<string, { count: number; firstAt: number; lastAt: number }>> {
  const rows = await aggregateSource(source, {
    filters: projectId ? [{ field: 'projectId', op: 'eq', value: projectId }] : [],
    groupBy: ['category'],
    metrics: [
      { kind: 'count', as: 'count' },
      { kind: 'min', field: 'at', as: 'firstAt' },
      { kind: 'max', field: 'at', as: 'lastAt' },
    ],
  })
  const out = new Map<string, { count: number; firstAt: number; lastAt: number }>()
  for (const row of rows) {
    out.set(String(row.keys.category ?? ''), {
      count: row.metrics.count ?? 0,
      firstAt: Number(row.metrics.firstAt ?? 0),
      lastAt: Number(row.metrics.lastAt ?? 0),
    })
  }
  return out
}
