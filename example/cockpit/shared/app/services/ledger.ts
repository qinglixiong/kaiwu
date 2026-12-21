/**
 * 驾驶舱信息流水域：类别注册（协作契约）+ 追加式条目 + 跟进链 + 规则清扫 + 读时统计。
 * 项目先行、类别先行；清扫只动本类规则，被引用原条保留，悬空跟进自动登记缺陷。
 */

import type { DataSource } from '@kernel/ports/data-source.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'
import type { Clock } from '@kernel/ports/clock.ts'
import type { Logger } from '@kernel/ports/logger.ts'
import {
  categoryId,
  createLedgerCategoryReg,
  createLedgerEntry,
  advanceLedgerStatus,
  ledgerIdsToRemove,
  GLOBAL_PROJECT_ID,
  type LedgerGroupQuery,
  type LedgerGroupResult,
  type LedgerKeysResult,
  type LedgerPageQuery,
  type LedgerPageResult,
  type LedgerQuery,
  type LedgerTableView,
  type NewLedgerInput,
} from '../../domain/ledger.ts'
import {
  countLedgerEntries,
  groupLedgerEntries,
  ledgerCategoryUsageAgg,
  ledgerStatsByCategory,
  listLedgerEntryIds,
  searchLedgerEntries,
} from '../../data/queries/ledger.ts'
import type { SortSpec } from '@kernel/domain/query.ts'
import type {
  LedgerCategoryReg,
  LedgerCategoryView,
  LedgerEntry,
  Project,
} from '../../domain/types.ts'
import type { DashboardService } from '../service.ts'

export interface LedgerServiceDeps {
  ledger: DataSource<LedgerEntry>
  ledgerCategories: DataSource<LedgerCategoryReg>
  ids: IdGenerator
  clock: Clock
  logger?: Logger
  requireProject: (projectId: string) => Promise<Project>
}

export type LedgerService = Pick<DashboardService,
  | 'addLedgerCategory' | 'updateLedgerCategory' | 'appendLedger' | 'searchLedger'
  | 'searchLedgerPage' | 'searchLedgerGroups' | 'searchLedgerKeys'
  | 'listLedgerCategories' | 'setLedgerRule' | 'sweepLedger' | 'getLedgerEntry'
  | 'setLedgerStatus' | 'replyLedger' | 'ledgerStats'>

/** 台账可排序/分组字段白名单：避免把任意列名带进查询内核 */
const LEDGER_TABLE_FIELDS = new Set(['id', 'projectId', 'category', 'subject', 'summary', 'content', 'by', 'at', 'status', 'refId'])

const LEDGER_STATUS_LABELS: Record<string, string> = { open: '待办', doing: '处理中', done: '完成' }

export function createLedgerService(deps: LedgerServiceDeps): LedgerService {
  const { ledger, ledgerCategories, ids, clock, logger, requireProject } = deps

  /** 收集全库 refId（引用跨类别，必须全库收集）：清扫时被引用的原条保留（RESTRICT 语义） */
  const protectedLedgerIds = (rows: readonly { refId?: string | null }[]): Set<string> =>
    new Set(rows.map((r) => r.refId).filter((v): v is string => Boolean(v)))

  /** 悬空跟进自检（清扫出口必跑）：refId 指向不存在的原条 → 自动登记问题缺陷（发现即登记，跟进永不无声悬空）。
   * 幂等：同一条悬空跟进只登记一次（缺陷摘要含跟进 id，按此去重）；缺陷条不挂 refId，避免缺陷链。 */
  const reportDanglingFollowups = async (): Promise<void> => {
    const defectReg = await ledgerCategories.get(categoryId('问题缺陷'))
    if (!defectReg) return
    const rows = (await ledger.list()).rows
    const alive = new Set(rows.map((r) => r.id))
    const dangling = rows.filter((r) => r.refId && !alive.has(r.refId))
    for (const d of dangling) {
      if (rows.some((r) => r.category === defectReg.id && r.summary.includes(d.id))) continue
      const entry = createLedgerEntry({ ids, clock }, {
        projectId: d.projectId ?? GLOBAL_PROJECT_ID,
        category: '问题缺陷',
        subject: d.subject ?? 'cockpit',
        summary: `跟进悬空：${d.id} 指向的原条 ${d.refId} 不存在`,
        content: `跟进条「${d.summary}」的 refId 指向已被清扫的原条——多为并发清扫竞态（引用保留之外的极窄窗口）。处置：人工核对跟进内容，需要则重挂新跟进或归档。`,
      }, 'AI')
      await ledger.save(entry)
    }
  }

  /** 规则清扫单类（005）：只清本类、只按本类规则；无规则 = 永久保留（内部助手，不入接口） */
  const sweepCategory = async (category: string): Promise<void> => {
    const reg = await ledgerCategories.get(categoryId(category))
    if (!reg?.rule) return
    // 流水按类别 ID 存储，清理按 ID 匹配本类
    const all = (await ledger.list()).rows
    const rows = all.filter((r) => r.category === categoryId(category))
    for (const id of ledgerIdsToRemove(rows, reg.rule, clock.now(), protectedLedgerIds(all))) await ledger.remove(id)
    await reportDanglingFollowups()
  }


  /** 台账查询入参：类别名 → 类别 ID，并校验排序字段白名单 */
  function ledgerQueryInput(query: LedgerPageQuery | LedgerGroupQuery) {
    const sorts: SortSpec[] | undefined = query.sort?.length
      ? query.sort.map((rule) => {
        if (!LEDGER_TABLE_FIELDS.has(rule.field)) throw new Error(`不支持的台账排序字段：${rule.field}`)
        return { field: rule.field, direction: rule.direction }
      })
      : undefined
    return {
      projectId: query.projectId,
      category: query.category ? categoryId(query.category) : undefined,
      categories: query.categories?.length ? query.categories.map(categoryId) : undefined,
      subject: query.subject,
      status: query.status,
      statuses: query.statuses,
      filterLogic: query.filterLogic,
      q: query.q,
      limit: query.limit,
      sort: sorts,
      offset: 'offset' in query ? query.offset : undefined,
      cursor: query.cursor,
    }
  }

  function categoryNames(categories: readonly LedgerCategoryReg[]): Map<string, string> {
    return new Map(categories.map((c) => [c.id, c.name]))
  }

  function mapRows(rows: readonly LedgerEntry[], names: Map<string, string>): LedgerTableView[] {
    return rows.map((e) => ({ ...e, categoryName: names.get(e.category) ?? e.category }))
  }

  function groupLabel(field: string, value: unknown, names: Map<string, string>): string {
    if (value == null || value === '') return '（空）'
    const text = String(value)
    if (field === 'category') return names.get(text) ?? text
    if (field === 'status') return LEDGER_STATUS_LABELS[text] ?? text
    if (field === 'subject' && text === 'global') return '—'
    return text
  }

  async function listLedgerCategories(projectId?: string): Promise<LedgerCategoryView[]> {
    // 计数与时间是读时聚合（条目是唯一事实）：无条目的类别 count 0、时间取 updatedAt 兜底
    const usage = await ledgerCategoryUsageAgg(ledger, projectId)
    return (await ledgerCategories.list()).rows
      .map((c) => {
        const u = usage.get(c.id)
        return { ...c, count: u?.count ?? 0, firstAt: u?.firstAt ?? c.updatedAt, lastAt: u?.lastAt ?? c.updatedAt }
      })
      .sort((a, b) => b.lastAt - a.lastAt)
  }

  return {
    // ---------- 信息流水（005 v2：一张表通吃、类别先行、按 ID 关联、规则驱动清理） ----------
    async addLedgerCategory(name, description) {
      const catName = name.trim()
      const desc = description.trim()
      if (!catName) throw new Error('类别名不能为空')
      if (!desc) throw new Error(`类别"${catName}"必须附说明：这类信息存什么、summary/content 按什么约定写（AI 检索与写入前先读它）`)
      const exists = await ledgerCategories.get(categoryId(catName))
      if (exists) throw new Error(`类别"${catName}"已登记，不重复建立`)
      const reg = createLedgerCategoryReg({ clock }, catName, desc)
      await ledgerCategories.save(reg)
      return reg
    },
    async updateLedgerCategory(name, description) {
      const catName = name.trim()
      const desc = description.trim()
      const raw = await ledgerCategories.get(categoryId(catName))
      if (!raw) throw new Error(`未知类别"${catName}"——先登记类别（ledger.category.add，附说明）再修订`)
      if (!desc) throw new Error(`类别"${catName}"的说明不能为空——说明是 AI 协作契约，清空等于撕毁`)
      const next: LedgerCategoryReg = { ...raw, description: desc, updatedAt: clock.now() }
      await ledgerCategories.save(next)
      return next
    },
    async appendLedger(input, by = '未知') {
      // 项目先行（第一维度）：projectId 必填，且（除内置 global 外）项目必须已在项目表登记
      const projectId = input.projectId?.trim()
      if (!projectId) throw new Error(`登记流水必须挂项目：传 projectId（跨项目全局信息填 '${GLOBAL_PROJECT_ID}'）`)
      if (projectId !== GLOBAL_PROJECT_ID) await requireProject(projectId)
      // 类别先行：未知类别拒绝，把现有类别与建类指引还给调用方——用数据库规范挡 AI 随意写
      const catName = input.category.trim()
      const reg = await ledgerCategories.get(categoryId(catName))
      if (!reg) {
        const names = (await listLedgerCategories()).map((c) => c.name)
        throw new Error(`未知类别"${catName}"——先建类别（ledger.category.add，附说明），再按类别写流水。现有类别：${names.length ? names.join('、') : '（暂无）'}`)
      }
      const entry = createLedgerEntry({ ids, clock }, { ...input, projectId }, by)
      await ledger.save(entry)
      // 计数与时间读时聚合：登记只写条目本身，类别表不再维护派生值
      // 惰性清理是次要职责：失败降级为日志，绝不挡登记（登记是最不该失败的动作）
      try {
        await sweepCategory(catName)
      } catch (e) {
        logger?.warn?.('流水清扫降级（不挡登记）', { category: catName, error: e instanceof Error ? e.message : String(e) })
      }
      return entry
    },
    async searchLedger(query) {
      // 流水按类别 ID 存储：检索按类别名转 ID 过滤，展示时从类别表关联出名字
      const nameById = new Map((await ledgerCategories.list()).rows.map((c) => [c.id, c.name]))
      const page = await searchLedgerEntries(ledger, {
        projectId: query.projectId,
        category: query.category ? categoryId(query.category) : undefined,
        categories: query.categories?.length ? query.categories.map(categoryId) : undefined,
        subject: query.subject,
        status: query.status,
        statuses: query.statuses,
        filterLogic: query.filterLogic,
        q: query.q,
        limit: query.limit,
      })
      return page.rows.map((e) => ({ ...e, categoryName: nameById.get(e.category) ?? e.category }))
    },
    async searchLedgerPage(query): Promise<LedgerPageResult> {
      const names = categoryNames((await ledgerCategories.list()).rows)
      const input = ledgerQueryInput(query)
      const [page, total] = await Promise.all([
        searchLedgerEntries(ledger, input),
        countLedgerEntries(ledger, input),
      ])
      return {
        rows: mapRows(page.rows, names),
        total,
        nextCursor: page.nextCursor,
        engine: page.engine,
      }
    },
    async searchLedgerGroups(query): Promise<LedgerGroupResult> {
      if (!LEDGER_TABLE_FIELDS.has(query.groupBy)) throw new Error(`不支持的分组字段：${query.groupBy}`)
      const names = categoryNames((await ledgerCategories.list()).rows)
      const input = ledgerQueryInput(query)
      const page = await groupLedgerEntries(ledger, { ...input, groupBy: query.groupBy })
      return {
        groups: page.groups.map((group) => {
          const raw = group.keys[query.groupBy]
          const key = raw == null ? '' : String(raw)
          return {
            key,
            label: groupLabel(query.groupBy, raw, names),
            count: group.count,
            rows: mapRows(group.rows, names),
            metrics: group.metrics,
          }
        }),
        nextCursor: page.nextCursor,
        engine: page.engine,
      }
    },
    async searchLedgerKeys(query): Promise<LedgerKeysResult> {
      const input = ledgerQueryInput(query as LedgerPageQuery)
      return await listLedgerEntryIds(ledger, input)
    },
    listLedgerCategories,
    async setLedgerRule(category, rule) {
      const raw = await ledgerCategories.get(categoryId(category))
      if (!raw) throw new Error(`未知类别"${category}"——先建类别（ledger.category.add，附说明）再绑规则`)
      const next: LedgerCategoryReg = { ...raw, rule: rule ?? undefined, updatedAt: clock.now() }
      await ledgerCategories.save(next)
      await sweepCategory(category)
      return next
    },
    async sweepLedger() {
      let removed = 0
      const before = new Map((await ledger.list()).rows.map((r) => [r.id, r]))
      const protectedIds = protectedLedgerIds([...before.values()])
      for (const reg of await listLedgerCategories()) {
        if (!reg.rule) continue
        const rows = [...before.values()].filter((r) => r.category === reg.id)
        const ids = ledgerIdsToRemove(rows, reg.rule, clock.now(), protectedIds)
        for (const id of ids) {
          await ledger.remove(id)
          before.delete(id)
          removed++
        }
      }
      await reportDanglingFollowups()
      return { removed }
    },
    async getLedgerEntry(id) {
      return await ledger.get(id)
    },

    async setLedgerStatus(id, status) {
      const raw = await ledger.get(id)
      if (!raw) throw new Error(`流水条目不存在：${id}`)
      const next: LedgerEntry = { ...raw, status: advanceLedgerStatus(raw.status, status) }
      // 状态推进是"读—改—写"：带上读到的版本比较写，两个会话同时改只有一方成功，另一方明确报冲突
      await ledger.save(next, { expectVersion: raw.version ?? 1 })
      return next
    },
    async replyLedger(refId, input, by = '未知') {
      const origin = await ledger.get(refId)
      if (!origin) throw new Error(`被跟进的流水条目不存在：${refId}`)
      // 类别先行：协作留言类必须已登记（登记时把"对什么说、怎么收口"写进说明）
      const catName = '协作留言'
      const reg = await ledgerCategories.get(categoryId(catName))
      if (!reg) {
        const names = (await listLedgerCategories()).map((c) => c.name)
        throw new Error(`类别"${catName}"未登记——先建类别（ledger.category.add，附说明），现有类别：${names.length ? names.join('、') : '（暂无）'}`)
      }
      const entry = createLedgerEntry(
        { ids, clock },
        { projectId: origin.projectId ?? GLOBAL_PROJECT_ID, category: catName, subject: origin.subject, summary: input.summary, content: input.content, refId },
        by,
      )
      await ledger.save(entry)
      try {
        await sweepCategory(catName)
      } catch (e) {
        logger?.warn?.('跟进清扫降级（不挡跟进）', { category: catName, error: e instanceof Error ? e.message : String(e) })
      }
      return entry
    },
    async ledgerStats(projectId) {
      const stats = await ledgerStatsByCategory(ledger, projectId)
      const nameById = new Map((await ledgerCategories.list()).rows.map((c) => [c.id, c.name]))
      const out: Record<string, { open: number; doing: number; done: number; total: number }> = {}
      for (const [catId, s] of stats) out[nameById.get(catId) ?? catId] = s
      return out
    },
  }
}
