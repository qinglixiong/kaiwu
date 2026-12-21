/**
 * 流水台账：登记中枢的主工作面（005 + 协作闭环）。
 * 工具条固定结构：搜索框（唯一可收缩）+ 项目选择器外显 + 筛选入口；右侧 显示（视图设置弹层）｜导出｜登记一条（主操作入口）；
 * 类别/状态以多选收进「筛选」面板（点选切换、再点取消；应用模式，点应用才重查服务端），各类别与状态条数作为筛选项计数角标，不另设常驻统计条。
 * 跟进汇聚：详情抽屉按 refId 读时关联（对话时间正序），不加新接口。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DashboardService } from '../../../../shared/app/service.ts'
import type { LedgerCategoryReg, LedgerEntry, LedgerStatus, Project } from '../../../../shared/domain/types.ts'
import type { ManagedTableQuery, ManagedTableServerGroup, TableViewPrefsAdapter } from '@frontends/web/react/ui/recipes/ManagedTable.tsx'
import { appendLedgerForm, ledgerList, statusText, type LedgerRow } from '../../../../shared/ui/views/registry.ts'
import { FormFields, toListDefinition, useFormState } from '@frontends/web/react/renderers/view.tsx'
import { Button } from '@frontends/web/react/ui/components/Button.tsx'
import { Select } from '@frontends/web/react/ui/components/Select.tsx'
import { Stack } from '@frontends/web/react/ui/components/Stack.tsx'
import { Text } from '@frontends/web/react/ui/components/Text.tsx'
import { Empty } from '@frontends/web/react/ui/components/Empty.tsx'
import { dateTimeShort } from '@kernel/domain/format.ts'
import { FormDialog } from '@frontends/web/react/ui/recipes/FormDialog.tsx'
import { ListPage } from '@frontends/web/react/ui/page-templates/ListPage.tsx'
import { Notice, Field, SelectField } from '../../../../shared/ui/shared.tsx'
import { toast } from '@frontends/web/react/ui/components/Toast.tsx'

type LedgerStats = Record<string, { open: number; doing: number; done: number; total: number }>

const LEDGER_TABLE_FIELD: Record<string, string> = {
  at: 'at',
  category: 'category',
  subject: 'subject',
  summary: 'summary',
  status: 'status',
  by: 'by',
}

function asStringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.map(String).filter(Boolean)
    : typeof value === 'string' && value
      ? [value]
      : []
}

/** ManagedTable 查询载荷 → 台账服务端查询入参（类别多选/状态多选/关键词/多键排序） */
function ledgerTableInput(query: ManagedTableQuery, projectId: string) {
  const categories = asStringList(query.filters.category)
  const statuses = asStringList(query.filters.status) as LedgerStatus[]
  return {
    projectId: projectId || undefined,
    categories: categories.length ? categories : undefined,
    statuses: statuses.length ? statuses : undefined,
    filterLogic: query.filters.__logic === 'or' ? 'or' as const : 'and' as const,
    q: query.keyword.trim() || undefined,
    sort: query.sort.map((rule) => ({ field: LEDGER_TABLE_FIELD[rule.key] ?? rule.key, direction: rule.dir })),
  }
}

export function LedgerPage({ service, refreshKey }: { service: DashboardService; refreshKey: number }) {
  // 用户视图跨设备同步：本机缓存先渲染，登录账号下保存的视图/默认视图以服务端为准
  const viewPrefsAdapter = useMemo<TableViewPrefsAdapter>(() => ({
    load: async (storageKey) => (await service.getTableViewSync(storageKey)) ?? null,
    save: async (storageKey, prefs) => { await service.saveTableViewSync(storageKey, prefs) },
  }), [service])
  const [projects, setProjects] = useState<Project[]>([])
  const [projectId, setProjectId] = useState<string>(() => {
    try { return localStorage.getItem('cockpit:project') || '' } catch { return '' }
  })
  const [categories, setCategories] = useState<LedgerCategoryReg[]>([])
  const [rows, setRows] = useState<LedgerRow[]>([])
  const [total, setTotal] = useState(0)
  const [serverGroups, setServerGroups] = useState<ManagedTableServerGroup<LedgerRow>[]>([])
  const [hasMoreGroups, setHasMoreGroups] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadNonce, setReloadNonce] = useState(0)
  const queryRef = useRef<ManagedTableQuery | null>(null)
  const groupCursorRef = useRef<string | undefined>(undefined)
  const seqRef = useRef(0)
  const [stats, setStats] = useState<LedgerStats>({})
  const [followups, setFollowups] = useState<Map<string, LedgerEntry[]>>(new Map())
  const [creating, setCreating] = useState(false)
  const [entryCategory, setEntryCategory] = useState('')
  const [entryStatus, setEntryStatus] = useState('')
  const [replyFor, setReplyFor] = useState<LedgerRow | null>(null)
  const [replySummary, setReplySummary] = useState('')
  const [replyContent, setReplyContent] = useState('')
  const [replyError, setReplyError] = useState('')
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')
  const form = useFormState(appendLedgerForm)

  // 类别表 + 统计 + 跟进索引：随刷新键整体重取（跟进以协作留言类一次拉全，按 refId 分组）
  const loadCategories = useCallback(async () => {
    try {
      const [cats, statResult, replies] = await Promise.all([
        service.listLedgerCategories(projectId || undefined),
        service.ledgerStats(projectId || undefined),
        service.searchLedger({ projectId: projectId || undefined, category: '协作留言', limit: 500 }),
      ])
      setCategories(cats)
      setStats(statResult)
      const grouped = new Map<string, LedgerEntry[]>()
      for (const r of replies) {
        if (!r.refId) continue
        const list = grouped.get(r.refId) ?? []
        list.push(r)
        grouped.set(r.refId, list)
      }
      setFollowups(grouped)
      setEntryCategory((prev) => prev || cats[0]?.name || '')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [service, refreshKey, projectId])

  /** 服务端表格查询：分页/排序/筛选/搜索统一下发；分组时走组游标（不伪造未加载行） */
  const fetchTable = useCallback(async (query: ManagedTableQuery) => {
    queryRef.current = query
    const seq = seqRef.current + 1
    seqRef.current = seq
    setLoading(true)
    setLoadingMore(false)
    setLoadError('')
    const input = ledgerTableInput(query, projectId)
    try {
      if (query.groupBy) {
        const page = await service.searchLedgerGroups({
          ...input,
          groupBy: LEDGER_TABLE_FIELD[query.groupBy] ?? query.groupBy,
          limit: query.pageSize,
        })
        if (seq !== seqRef.current) return
        groupCursorRef.current = page.nextCursor
        setServerGroups(page.groups.map((group) => ({
          key: group.key || '\u0000empty',
          label: group.label,
          rows: group.rows,
          metrics: group.metrics,
        })))
        setRows([])
        setTotal(0)
        setHasMoreGroups(Boolean(page.nextCursor))
      } else {
        const page = await service.searchLedgerPage({
          ...input,
          limit: query.pageSize,
          offset: (query.page - 1) * query.pageSize,
        })
        if (seq !== seqRef.current) return
        groupCursorRef.current = undefined
        setRows(page.rows)
        setTotal(page.total)
        setServerGroups([])
        setHasMoreGroups(false)
      }
    } catch (e) {
      if (seq !== seqRef.current) return
      setLoadError(e instanceof Error ? e.message : String(e))
      setRows([])
      setServerGroups([])
      setTotal(0)
      setHasMoreGroups(false)
    } finally {
      if (seq === seqRef.current) setLoading(false)
    }
  }, [service, projectId])

  // 查询条件、项目、刷新键、写入后重取任一变化都重新查询（ManagedTable 内部也会在查询载荷变化时回调）
  const handleQueryChange = useCallback((query: ManagedTableQuery) => {
    void fetchTable(query)
  }, [fetchTable, reloadNonce, refreshKey])

  const reloadRows = useCallback(() => { setReloadNonce((n) => n + 1) }, [])

  const handleLoadMoreGroups = useCallback(() => {
    const query = queryRef.current
    if (!query?.groupBy || loadingMore) return
    const seq = seqRef.current
    const input = ledgerTableInput(query, projectId)
    setLoadingMore(true)
    void (async () => {
      try {
        const page = await service.searchLedgerGroups({
          ...input,
          groupBy: LEDGER_TABLE_FIELD[query.groupBy!] ?? query.groupBy!,
          limit: query.pageSize,
          cursor: groupCursorRef.current,
        })
        if (seq !== seqRef.current) return
        groupCursorRef.current = page.nextCursor
        setServerGroups((prev) => [
          ...prev,
          ...page.groups.map((group) => ({
            key: group.key || '\u0000empty',
            label: group.label,
            rows: group.rows,
            metrics: group.metrics,
          })),
        ])
        setHasMoreGroups(Boolean(page.nextCursor))
      } catch (e) {
        if (seq === seqRef.current) setLoadError(e instanceof Error ? e.message : String(e))
      } finally {
        if (seq === seqRef.current) setLoadingMore(false)
      }
    })()
  }, [service, projectId, loadingMore])

  useEffect(() => { void loadCategories() }, [loadCategories])

  // 项目表（第一层）：进页时拉项目清单，记住上次选的项目；未选时默认第一个项目（没有就 global）
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const ps = await service.listProjects()
        if (!alive) return
        setProjects(ps)
        setProjectId((prev) => (prev && (prev === 'global' || ps.some((p) => p.id === prev)) ? prev : (ps[0]?.id ?? 'global')))
      } catch { /* 项目列表取不到时仍按 global 工作 */ }
    })()
    return () => { alive = false }
  }, [service])
  useEffect(() => {
    try { if (projectId) localStorage.setItem('cockpit:project', projectId) } catch { /* 忽略 */ }
  }, [projectId])

  async function add() {
    setFormError('')
    if (!entryCategory) {
      setFormError('请选择类别——新类别先去"类别表"登记（说明必填）。')
      return
    }
    try {
      await service.appendLedger({
        projectId: projectId || 'global',
        category: entryCategory,
        subject: form.values.subject || undefined,
        summary: form.values.summary ?? '',
        content: form.values.content ?? '',
        status: (entryStatus || undefined) as LedgerRow['status'],
      }, '人')
      form.reset()
      setEntryStatus('')
      setCreating(false)
      reloadRows()
      await loadCategories()
      toast.create({ title: '流水已登记', type: 'success' })
    } catch (e) {
      setFormError(e instanceof Error ? e.message : String(e))
    }
  }

  // 列/卡片/详情来自 projects/cockpit/shared/ui/views 侧声明；页面只接住数据与提交。
  // 跟进汇聚是页面级动态数据，详情在静态声明之上追加"跟进"字段（对话时间正序）。
  // 详情操作（detail.actions 槽位，壳只加槽位）：状态推进（只许前进）+ 写跟进；提交后关抽屉并刷新
  const nextStatus = (s: LedgerRow['status']) => (s === 'open' ? 'doing' : s === 'doing' ? 'done' : null)
  async function advance(row: LedgerRow, target: 'doing' | 'done', close: () => void) {
    setError('')
    try {
      await service.setLedgerStatus(row.id, target)
      close() // 先收抽屉再刷新：抽屉的 activeRow 持旧行对象，不收会显示过期状态
      reloadRows()
      await loadCategories()
      toast.create({ title: `状态已推进到「${target === 'doing' ? '进行中' : '已完成'}」`, type: 'success' })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  async function reply() {
    if (!replyFor) return
    setReplyError('')
    if (!replySummary.trim()) {
      setReplyError('跟进要有一句话摘要。')
      return
    }
    try {
      await service.replyLedger(replyFor.id, { summary: replySummary.trim(), content: replyContent.trim() }, '人')
      setReplyFor(null)
      setReplySummary('')
      setReplyContent('')
      reloadRows()
      await loadCategories()
      toast.create({ title: '跟进已写入', type: 'success' })
    } catch (e) {
      setReplyError(e instanceof Error ? e.message : String(e))
    }
  }

  const list = useMemo(() => toListDefinition(ledgerList), [])
  const detail = useMemo(() => {
    const base = list.detail
    return base && {
      ...base,
      fields: [
        ...(base.fields ?? []),
        {
          label: '跟进',
          render: (r: LedgerRow) => {
            const fs = followups.get(r.id)
            if (!fs?.length) return '（无跟进）'
            return (
              <Stack gap={1}>
                {fs.map((f) => (
                  <Text key={f.id} variant="caption">{`${dateTimeShort(f.at)} · ${f.by}：${f.summary}`}</Text>
                ))}
              </Stack>
            )
          },
        },
      ],
      actions: (r: LedgerRow, close: () => void) => {
        const target = nextStatus(r.status)
        return (
          <>
            {target && (
              <Button size="sm" variant="primary" onClick={() => void advance(r, target, close)}>
                {target === 'doing' ? '开始处理' : '标记完成'}
              </Button>
            )}
            <Button size="sm" onClick={() => { setReplyFor(r); close() }}>写跟进</Button>
          </>
        )
      },
    }
  }, [list, followups])

  // 筛选项计数：来自全项目统计（不随当前关键词/视图缩水），替代原先常驻在表格上方的分类统计条
  const statusCounts = useMemo(() => {
    const totals = { open: 0, doing: 0, done: 0 }
    for (const s of Object.values(stats)) {
      totals.open += s.open
      totals.doing += s.doing
      totals.done += s.done
    }
    return totals
  }, [stats])
  const hasStats = Object.keys(stats).length > 0

  return (
    <>
      <ListPage
        title="流水台账"
        description="先选项目，再按类别、状态或关键词查找流水；点开一行可看详情并追加跟进。"
        primaryFilters={
          <Select
            items={projects.map((p) => ({ label: p.name, value: p.id }))}
            value={projectId}
            onValueChange={setProjectId}
            placeholder="选择项目"
            className="hs-select-auto"
          />
        }
        filterFields={[
          {
            key: 'category',
            label: '类别',
            kind: 'multi',
            operators: ['is'],
            queryField: 'categoryName',
            valueOf: (row) => row.categoryName,
            options: categories.map((c) => ({ label: c.name, value: c.name, count: hasStats ? (stats[c.name]?.total ?? 0) : undefined })),
            match: (row, value) => row.categoryName === String(value),
          },
          {
            key: 'status',
            label: '状态',
            kind: 'multi',
            operators: ['is'],
            valueOf: (row) => row.status,
            options: [
              { label: '待办', value: 'open', count: hasStats ? statusCounts.open : undefined },
              { label: '处理中', value: 'doing', count: hasStats ? statusCounts.doing : undefined },
              { label: '完成', value: 'done', count: hasStats ? statusCounts.done : undefined },
            ],
            match: (row, value) => row.status === value,
          },
        ]}
        filterMode="apply"
        {...list}
        mode="server"
        total={queryRef.current?.groupBy ? undefined : total}
        onQueryChange={handleQueryChange}
        loading={loading}
        error={loadError ? <Notice value={loadError} /> : undefined}
        onRetry={() => { const q = queryRef.current; if (q) void fetchTable(q) }}
        serverGroups={queryRef.current?.groupBy ? serverGroups : undefined}
        loadMore={queryRef.current?.groupBy ? { hasMore: hasMoreGroups, loading: loadingMore, onLoadMore: handleLoadMoreGroups } : undefined}
        viewPrefsAdapter={viewPrefsAdapter}
        viewStorageKey={`ledger:${projectId || 'global'}`}
        selectionResetKey={projectId || 'global'}
        detail={detail}
        rows={rows}
        rowKey={(r) => r.id}
        summary={error ? <Notice value={error} /> : undefined}
        empty={
          <Empty
            icon="file-text"
            title="还没有流水记录"
            description="点击「登记一条」记录第一笔；登记前需要先有项目和类别。"
            action={<Button size="sm" variant="primary" onClick={() => setCreating(true)}>登记一条</Button>}
          />
        }
        actions={<Button size="sm" variant="primary" onClick={() => setCreating(true)}>登记一条</Button>}
      />
      <FormDialog
        open={creating}
        onOpenChange={(next) => {
          if (!next) {
            form.reset()
            setEntryStatus('')
            setFormError('')
          }
          setCreating(next)
        }}
        title={appendLedgerForm.title}
        description={appendLedgerForm.description}
        submitText={appendLedgerForm.submitText}
        onSubmit={() => void add()}
        error={formError}
      >
        <SelectField
          label="类别"
          value={entryCategory}
          onChange={setEntryCategory}
          options={categories.map((c) => ({ label: c.name, value: c.name }))}
          placeholder={categories.length > 0 ? '选择类别' : '（暂无类别，先去类别表登记）'}
        />
        <SelectField
          label="状态"
          value={entryStatus}
          onChange={setEntryStatus}
          placeholder="无状态（纯留痕）"
          options={[
            { label: '无状态（纯留痕）', value: '' },
            { label: '待办（要处理）', value: 'open' },
            { label: '处理中', value: 'doing' },
            { label: '完成', value: 'done' },
          ]}
        />
        <FormFields spec={appendLedgerForm} values={form.values} set={form.set} />
      </FormDialog>
      <FormDialog
        open={replyFor !== null}
        onOpenChange={(next) => {
          if (!next) {
            setReplyFor(null)
            setReplySummary('')
            setReplyContent('')
            setReplyError('')
          }
        }}
        title={replyFor ? `跟进：${replyFor.summary.slice(0, 24)}` : '写跟进'}
        description="跟进以“协作留言”类追加一条流水、挂在本条名下（原条不动）；被回复方确认后可把跟进条推到完成。"
        submitText="登记跟进"
        onSubmit={() => void reply()}
        error={replyError}
      >
        <Field label="跟进摘要（一句话）" value={replySummary} onChange={setReplySummary} full placeholder="说了什么 / 问了什么" />
        <Field label="内容（可选）" value={replyContent} onChange={setReplyContent} full placeholder="细节、结论、出处" />
      </FormDialog>
    </>
  )
}
