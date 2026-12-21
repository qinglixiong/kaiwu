/**
 * 信息流水 ledger（纯函数，零 IO）。
 * 005 v2 机制：任何信息一张表、追加式、存端不分类型不分敏感（安全在读端：authed 动作/令牌/适配层）；
 * 类别先行：写入前必须先在类别表登记（说明必填 = 协作契约），流水按类别 ID 关联（数据库范式）；
 * 每类可绑清理规则（数据，随时可绑可解绑），规则驱动清理，不靠上下文提醒；
 * 成熟升级是概念路径：某类信息规律明确后独立设计新结构，此后新数据写新结构，流水历史原样保留继续运作。
 */

import type { Clock } from '@kernel/ports/clock.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'
import type { LedgerCategoryReg, LedgerEntry, LedgerRule, LedgerStatus } from './types.ts'

/** 内置全局项目：跨项目的全局信息（控制面登记等）统一挂到它名下 */
export const GLOBAL_PROJECT_ID = 'global'

export interface NewLedgerInput {
  /** 必填：所属项目（第一维度）；全局信息填 'global' */
  projectId: string
  category: string
  /** 缺省 = 'global'（无明确主体） */
  subject?: string
  summary: string
  /** 缺省 = 空串：只有摘要头的流水也允许 */
  content?: string
  /** 缺省 = 无状态（留痕类）；有状态类登记时置 'open' */
  status?: LedgerStatus
  /** 关联原条目 id（跟进/回复）；缺省 = 独立条目 */
  refId?: string
}

export function createLedgerEntry(
  deps: { ids: IdGenerator; clock: Clock },
  input: NewLedgerInput,
  by: string,
): LedgerEntry {
  const summary = input.summary.trim()
  const category = input.category.trim()
  const projectId = input.projectId?.trim()
  if (!projectId) throw new Error(`登记流水必须挂项目：projectId 必填（跨项目全局信息填 '${GLOBAL_PROJECT_ID}'）`)
  if (!summary) throw new Error('流水摘要头不能为空')
  if (!category) throw new Error('流水类别不能为空')
  const status = input.status ? validLedgerStatus(input.status) : undefined
  return {
    id: deps.ids.newId(),
    // 第一维度：项目外键（按项目分类，项目的方方面面都挂在项目下）
    projectId,
    // 范式：条目存类别外键（categoryId），类别名由类别表关联，不冗余存储
    category: categoryId(category),
    subject: input.subject?.trim() || 'global',
    summary,
    content: input.content ?? '',
    by,
    at: deps.clock.now(),
    status,
    refId: input.refId?.trim() || undefined,
  }
}

const LEDGER_STATUSES: readonly LedgerStatus[] = ['open', 'doing', 'done']

function validLedgerStatus(status: string): LedgerStatus {
  if (!LEDGER_STATUSES.includes(status as LedgerStatus)) {
    throw new Error(`非法流水状态"${status}"——只允许 ${LEDGER_STATUSES.join('/')}`)
  }
  return status as LedgerStatus
}

/** 状态推进（协作闭环）：只许前进、允许跳步（open→done 直接收口）；回退被拒 */
export function advanceLedgerStatus(current: LedgerStatus | undefined, next: string): LedgerStatus {
  const target = validLedgerStatus(next)
  if (current === target) throw new Error(`状态已是 ${target}，无需重复推进`)
  const order = LEDGER_STATUSES.indexOf(target)
  const cur = current ? LEDGER_STATUSES.indexOf(current) : -1
  if (order <= cur) {
    throw new Error(`状态只许前进（open→doing→done，可跳步）：不允许 ${current ?? '（无状态）'} → ${target}`)
  }
  return target
}

/** 汇聚某条流水的全部跟进（读时关联，不加新接口）：按时间正序（对话顺序） */
export function gatherLedgerFollowups(rows: readonly LedgerEntry[], id: string): LedgerEntry[] {
  return rows.filter((r) => r.refId === id).sort((a, b) => a.at - b.at)
}

export interface LedgerCategoryStats {
  open: number
  doing: number
  done: number
  /** 该类全部条目数（含无状态留痕） */
  total: number
}

/** 类别注册存储标识：ASCII 安全编码（KV 键名只允许字母/数字/_/-，中文会撞键） */
export function categoryId(name: string): string {
  return `cat_${encodeURIComponent(name)}`
}

/** 类别登记（人工/AI 主动建立，说明必填 = 协作契约）；计数与时间读时从流水行聚合，不落库 */
export function createLedgerCategoryReg(
  deps: { clock: Clock },
  name: string,
  description: string,
): LedgerCategoryReg {
  return { id: categoryId(name), name, description, updatedAt: deps.clock.now() }
}

export interface LedgerQuery {
  /** 项目过滤（第一维度）：缺省 = 全部项目 */
  projectId?: string
  category?: string
  /** 类别多选（同一维度 OR）：与 category 同时给时取交集（AND） */
  categories?: string[]
  subject?: string
  /** 状态过滤：缺省 = 不过滤（含无状态条目） */
  status?: LedgerStatus
  /** 状态多选（同一维度 OR）：与 status 同时给时取交集（AND） */
  statuses?: LedgerStatus[]
  /** 类别维度与状态维度的组合方式：缺省 and（都满足）；or 表示（类别条件）OR（状态条件） */
  filterLogic?: 'and' | 'or'
  /** 关键词：对摘要头 + 正文做大小写不敏感的子串匹配 */
  q?: string
  /** 缺省 50，最新在前 */
  limit?: number
}

/** 表格服务端查询排序规则（字段必须属于流水白名单） */
export interface LedgerSort {
  field: string
  direction: 'asc' | 'desc'
}

/** 台账表格分页查询：在 LedgerQuery 之上加排序与偏移分页 */
export interface LedgerPageQuery extends LedgerQuery {
  sort?: readonly LedgerSort[]
  /** 页码偏移：仅无 cursor 时生效，用于表格页码跳转 */
  offset?: number
  cursor?: string | null
}

/** 台账分组查询：由服务端分组并分页（组游标） */
export interface LedgerGroupQuery extends LedgerQuery {
  groupBy: string
  /** 组内行排序规则（缺省最新在前） */
  sort?: readonly LedgerSort[]
  /** 每页最大组数，缺省 50 */
  limit?: number
  cursor?: string | null
}

/** 台账表格行：条目 + 关联出的类别名 */
export interface LedgerTableView extends LedgerEntry {
  categoryName: string
}

/** 台账表格分页结果（服务端查询契约） */
export interface LedgerPageResult {
  rows: LedgerTableView[]
  total: number
  nextCursor?: string
  engine: 'sql' | 'memory'
}

/** 台账表格分组项：组键 + 可读标签 + 组内行与统计 */
export interface LedgerGroupItem {
  key: string
  label: string
  count: number
  rows: LedgerTableView[]
  metrics: Record<string, number | null>
}

/** 台账表格分组结果（组游标分页） */
export interface LedgerGroupResult {
  groups: LedgerGroupItem[]
  nextCursor?: string
  engine: 'sql' | 'memory'
}

/** 台账“选择全部结果”键查询结果 */
export interface LedgerKeysResult {
  ids: string[]
  engine: 'sql' | 'memory'
}

/** 清理规则求值（纯函数）：给某类的全部流水（乱序），返回应移除的 id 集合；无规则 = 永久保留。
 * protectedIds：被 refId 引用的原条（RESTRICT 语义，参照关系库 FK ON DELETE RESTRICT）——候选剔除，跟进不悬空。 */
export function ledgerIdsToRemove(
  rows: readonly LedgerEntry[],
  rule: LedgerRule | undefined,
  now: number,
  protectedIds?: ReadonlySet<string>,
): string[] {
  if (!rule || rule.value <= 0) return []
  const candidates = [...rows].sort((a, b) => b.at - a.at)
  const removable = (r: LedgerEntry) => !protectedIds?.has(r.id)
  if (rule.kind === 'count') return candidates.slice(rule.value).filter(removable).map((r) => r.id)
  const cutoff = now - rule.value * 24 * 60 * 60 * 1000
  return candidates.filter((r) => r.at < cutoff && removable(r)).map((r) => r.id)
}
