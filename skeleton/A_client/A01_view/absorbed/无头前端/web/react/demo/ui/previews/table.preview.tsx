/** 组件预览：table。只组合基层件，不写业务；交互状态是演示自己的局部 state。 */

import { useState, useMemo, useCallback, useRef } from 'react'
import { Button } from '../../../ui/components/Button.tsx'
import { toast } from '../../../ui/components/Toast.tsx'
import { Table, type TableColumn } from '../../../ui/components/Table.tsx'
import { Stack } from '../../../ui/components/Stack.tsx'
import { ManagedTable, type ManagedTableQuery, type ManagedTableServerGroup } from '../../../ui/recipes/ManagedTable.tsx'
import { EditableTable } from '../../../ui/recipes/EditableTable.tsx'
import { Text } from '../../../ui/components/Text.tsx'
import { runGroupedQueryInMemory, runKeyQueryInMemory } from '../../../../../../kernel/domain/query.ts'
import type { GroupedQuerySpec, KeyQuerySpec } from '../../../../../../kernel/domain/query.ts'
import { sortRows } from '../../../../../../kernel/domain/table-model.ts'
import { toCsv } from '../../../../../../kernel/domain/csv.ts'
import type { TableExportAsyncAdapter, TableExportJob, TableExportRequest } from '../../../../../../kernel/domain/table-export.ts'
import type { TableImportSpec } from '../../../../../../kernel/domain/table-import.ts'
import { demoRows, demoColumns, type DemoRowData, type PreviewScenario } from '../preview-kit.tsx'
import type { SortState } from '../../../../../../kernel/domain/table-model.ts'
import type { FilterField, FilterValues } from '../../../../../../kernel/domain/table-filter.ts'

function ServerTable() {
  const pageSize = 3
  const [keyword, setKeyword] = useState('')
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState<SortState>([])
  const all = useMemo<DemoRowData[]>(() => Array.from({ length: 23 }, (_, i) => ({
    id: `s${i + 1}`,
    name: `示例物料 ${String(i + 1).padStart(2, '0')}`,
    qty: ((i * 7) % 50) + 5,
  })), [])
  const filtered = useMemo(() => {
    const q = keyword.trim().toLowerCase()
    return q ? all.filter((row) => row.name.toLowerCase().includes(q)) : all
  }, [all, keyword])
  const sorted = useMemo(() => sortRows(filtered, sort), [filtered, sort])
  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize))
  const safePage = Math.min(page, pageCount)
  const rows = sorted.slice((safePage - 1) * pageSize, safePage * pageSize)
  const onQueryChange = useCallback((query: ManagedTableQuery) => {
    setKeyword(query.keyword)
    setPage(query.page)
    setSort(query.sort)
  }, [])
  const loadResultKeys = useCallback(async (query: ManagedTableQuery) => {
    const q = query.keyword.trim().toLowerCase()
    return all.filter((row) => !q || row.name.toLowerCase().includes(q)).map((row) => row.id)
  }, [all])
  return (
    <ManagedTable
      columns={demoColumns}
      rows={rows}
      rowKey={(r) => r.id}
      searchText={() => ''}
      pageSize={pageSize}
      mode="server"
      total={sorted.length}
      onQueryChange={onQueryChange}
      selectable
      loadResultKeys={loadResultKeys}
      viewOptions
      searchPlaceholder="服务端搜索品名/规格"
      emptyText="服务端无数据"
    />
  )
}

/** 场景草稿：服务端游标/加载更多（追加下一页到 rows，不在前端翻页） */
function CursorTable() {
  const pageSize = 5
  const all = useMemo<DemoRowData[]>(() => Array.from({ length: 23 }, (_, i) => ({
    id: `c${i + 1}`,
    name: `示例物料 ${String(i + 1).padStart(2, '0')}`,
    qty: ((i * 11) % 60) + 3,
  })), [])
  const [keyword, setKeyword] = useState('')
  const [sort, setSort] = useState<SortState>([])
  const [limit, setLimit] = useState(pageSize)
  const [step, setStep] = useState(pageSize)
  const [loading, setLoading] = useState(false)
  const filtered = useMemo(() => {
    const q = keyword.trim().toLowerCase()
    return q ? all.filter((row) => row.name.toLowerCase().includes(q)) : all
  }, [all, keyword])
  const sorted = useMemo(() => sortRows(filtered, sort), [filtered, sort])
  const rows = sorted.slice(0, limit)
  const hasMore = limit < sorted.length
  const onQueryChange = useCallback((query: ManagedTableQuery) => {
    setKeyword(query.keyword)
    setSort(query.sort)
    // 搜索/排序/每页条数变化都从第一页重新游标；加载更多不触发 onQueryChange，不会清空已追加行
    setStep(query.pageSize)
    setLimit(query.pageSize)
  }, [])
  const onLoadMore = useCallback(() => {
    setLoading(true)
    window.setTimeout(() => {
      setLimit((prev) => prev + step)
      setLoading(false)
    }, 300)
  }, [step])
  return (
    <ManagedTable
      columns={demoColumns}
      rows={rows}
      rowKey={(r) => r.id}
      searchText={() => ''}
      pageSize={pageSize}
      mode="server"
      total={sorted.length}
      onQueryChange={onQueryChange}
      loadMore={{ hasMore, loading, onLoadMore }}
      viewOptions
      searchPlaceholder="服务端搜索品名"
      emptyText="暂无数据"
    />
  )
}

interface ServerGroupRow extends DemoRowData { category: string }
const serverGroupSeed: ServerGroupRow[] = [
  { id: 'g1', name: '伟星 PPR 管', category: '管材', qty: 120 },
  { id: 'g2', name: '日丰 PPR 管', category: '管材', qty: 80 },
  { id: 'g3', name: '联塑 PVC 管', category: '管材', qty: 60 },
  { id: 'g4', name: '公牛插座', category: '电气', qty: 200 },
  { id: 'g5', name: '德力西漏保', category: '电气', qty: 45 },
  { id: 'g6', name: '远东电线', category: '电气', qty: 180 },
  { id: 'g7', name: '正泰空开', category: '电气', qty: 95 },
  { id: 'g8', name: '雷士灯带', category: '灯具', qty: 30 },
  { id: 'g9', name: '欧普吸顶灯', category: '灯具', qty: 55 },
  { id: 'g10', name: '飞利浦射灯', category: '灯具', qty: 44 },
  { id: 'g11', name: '得力卷尺', category: '工具', qty: 70 },
  { id: 'g12', name: '世达螺丝刀', category: '工具', qty: 25 },
]
const serverGroupColumns: TableColumn<ServerGroupRow>[] = [
  { key: 'name', title: '品名', sortable: true, sortValue: (row) => row.name },
  { key: 'category', title: '类别', sortable: true, sortValue: (row) => row.category },
  { key: 'qty', title: '库存', align: 'right', sortable: true, sortValue: (row) => row.qty, aggregate: 'sum' },
]
const serverGroupViews = [{ id: 'by-category', label: '按类别', groupBy: 'category' }]
const serverGroupEmptyRows: ServerGroupRow[] = []

function serverGroupWhere(query: ManagedTableQuery) {
  return {
    filters: query.filterQuery.filters,
    orFilters: query.filterQuery.orFilters,
    match: query.keyword.trim() ? { fields: ['name', 'category'], term: query.keyword.trim() } : undefined,
    sort: query.sort.map((rule) => ({ field: rule.key, direction: rule.dir })),
  }
}

function runServerGroupQuery(query: ManagedTableQuery, cursor: string | undefined) {
  const field = query.groupBy || 'category'
  const base: GroupedQuerySpec = {
    ...serverGroupWhere(query),
    groupBy: [field],
    metrics: [{ kind: 'sum', field: 'qty', as: 'qty' }],
  }
  const page = runGroupedQueryInMemory(serverGroupSeed, { ...base, limit: 2, cursor })
  const all = runGroupedQueryInMemory(serverGroupSeed, { ...base, limit: 1000 })
  return {
    groups: page.groups.map((group) => {
      const key = String(group.keys[field] ?? '')
      const result: ManagedTableServerGroup<ServerGroupRow> = {
        key,
        label: key || '（空）',
        rows: group.rows,
        metrics: group.metrics,
      }
      return result
    }),
    nextCursor: page.nextCursor,
    total: all.groups.reduce((sum, group) => sum + group.count, 0),
  }
}

/** 场景：服务端分组（按组聚合 + 组游标加载更多）与服务端全选结果键 */
function ServerGroupsDemo() {
  const [groups, setGroups] = useState<ManagedTableServerGroup<ServerGroupRow>[]>([])
  const [nextCursor, setNextCursor] = useState<string | undefined>(undefined)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const seqRef = useRef(0)
  const queryRef = useRef<ManagedTableQuery | null>(null)
  const cursorRef = useRef<string | undefined>(undefined)

  const onQueryChange = useCallback((query: ManagedTableQuery) => {
    queryRef.current = query
    const seq = seqRef.current + 1
    seqRef.current = seq
    setLoading(true)
    setLoadingMore(false)
    window.setTimeout(() => {
      if (seq !== seqRef.current) return
      const result = runServerGroupQuery(query, undefined)
      setGroups(result.groups)
      setTotal(result.total)
      setNextCursor(result.nextCursor)
      cursorRef.current = result.nextCursor
      setLoading(false)
    }, 220)
  }, [])

  const onLoadMore = useCallback(() => {
    const query = queryRef.current
    if (!query || loadingMore) return
    const seq = seqRef.current
    setLoadingMore(true)
    window.setTimeout(() => {
      if (seq !== seqRef.current) {
        setLoadingMore(false)
        return
      }
      const result = runServerGroupQuery(query, cursorRef.current)
      setGroups((prev) => [...prev, ...result.groups])
      setNextCursor(result.nextCursor)
      cursorRef.current = result.nextCursor
      setLoadingMore(false)
    }, 220)
  }, [loadingMore])

  const loadResultKeys = useCallback(async (query: ManagedTableQuery): Promise<readonly string[]> => {
    await new Promise((resolve) => setTimeout(resolve, 180))
    const spec: KeyQuerySpec = serverGroupWhere(query)
    const ids: string[] = []
    let cursor: string | undefined
    for (let guard = 0; guard < 20; guard += 1) {
      const page = runKeyQueryInMemory(serverGroupSeed, { ...spec, limit: 3, cursor })
      ids.push(...page.ids)
      cursor = page.nextCursor
      if (!cursor) break
    }
    return ids
  }, [])

  return (
    <ManagedTable
      columns={serverGroupColumns}
      rows={serverGroupEmptyRows}
      rowKey={(row) => row.id}
      searchText={(row) => `${row.name} ${row.category}`}
      pageSize={6}
      pageSizeOptions={[6]}
      mode="server"
      total={total}
      onQueryChange={onQueryChange}
      serverGroups={groups}
      loading={loading}
      loadMore={{ hasMore: Boolean(nextCursor), loading: loadingMore, onLoadMore }}
      selectable
      loadResultKeys={loadResultKeys}
      views={serverGroupViews}
      viewStorageKey="demo-server-groups"
      searchPlaceholder="服务端搜索品名/类别"
      batchActions={(keys) => (
        <Button size="sm" variant="primary" onClick={() => toast.create({ title: `批量完成 ${keys.length} 项`, type: 'success' })}>批量完成</Button>
      )}
      emptyText="服务端无分组数据"
    />
  )
}

interface EditRow { id: string; name: string; qty: number; price: number; note: string }
const editSeed: EditRow[] = [
  { id: 'e1', name: '伟星 PPR 管', qty: 120, price: 18.5, note: '常备规格 20×25' },
  { id: 'e2', name: '日丰 PPR 管', qty: 80, price: 16.8, note: '' },
  { id: 'e3', name: '公牛插座', qty: 200, price: 32, note: '五孔 10A' },
]

/** 场景一：quick-edit（原子快改，提交即落业务；单价走确认层） */
function QuickEditDemo() {
  const [rows, setRows] = useState<EditRow[]>(editSeed)
  const columns = useMemo<TableColumn<EditRow>[]>(() => [
    { key: 'name', title: '品名', colWidth: { preset: 'name-md' }, edit: { entry: 'inline', validate: (v) => String(v).trim() ? undefined : '品名不能为空' } },
    { key: 'qty', title: '库存', align: 'right', mono: true, colWidth: { preset: 'amount' }, edit: { entry: 'inline', gate: { fromText: (t) => Number(t) }, validate: (v) => Number.isFinite(v) && Number(v) >= 0 && Number(v) <= 999 ? undefined : '库存需在 0–999 之间' } },
    { key: 'price', title: '单价', align: 'right', mono: true, colWidth: { preset: 'amount' }, edit: { entry: 'confirm', gate: { title: (r) => `修改「${r.name}」单价`, input: 'picker', fromText: (t) => Number(t), bullets: (r, next) => [`原价 ¥${r.price} → 新价 ¥${Number(next) || 0}`, '将同步更新对顾客展示单价'] }, validate: (v) => Number(v) > 0 ? undefined : '单价必须大于 0' } },
    { key: 'note', title: '备注', colWidth: { preset: 'elastic', min: 200 }, muted: true },
  ], [])
  return (
    <EditableTable
      scenario="quick-edit"
      columns={columns}
      rows={rows}
      rowKey={(r) => r.id}
      onCellCommit={async ({ row, columnKey, value }) => {
        await new Promise((resolve) => setTimeout(resolve, 150))
        if (columnKey === 'qty' && Number(value) > 999) return { ok: false, error: '库存上限 999' }
        setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, [columnKey]: value } : r)))
        return { ok: true }
      }}
    />
  )
}

/** 场景二：entry（连续录入，键盘跳格，改动进本地草稿，页尾统一保存/放弃） */
function EntryGridDemo() {
  const [rows, setRows] = useState<EditRow[]>(editSeed)
  const columns = useMemo<TableColumn<EditRow>[]>(() => [
    { key: 'name', title: '品名', colWidth: { preset: 'name-md' }, edit: { entry: 'inline', validate: (v) => String(v).trim() ? undefined : '品名不能为空' } },
    { key: 'qty', title: '库存', align: 'right', mono: true, colWidth: { preset: 'amount' }, edit: { entry: 'inline', gate: { fromText: (t) => Number(t) }, validate: (v) => Number.isFinite(v) && Number(v) >= 0 ? undefined : '需为非负数字' } },
    { key: 'note', title: '备注', colWidth: { preset: 'elastic', min: 200 }, muted: true, edit: { entry: 'inline', gate: { allowEmpty: true } } },
    { key: 'price', title: '单价', align: 'right', mono: true, colWidth: { preset: 'amount' }, edit: { entry: 'confirm', gate: { input: 'picker', fromText: (t) => Number(t) }, validate: (v) => Number(v) > 0 ? undefined : '单价必须大于 0' } },
  ], [])
  return (
    <EditableTable
      scenario="entry"
      columns={columns}
      rows={rows}
      rowKey={(r) => r.id}
      onSaveDraft={async (changes) => {
        await new Promise((resolve) => setTimeout(resolve, 200))
        setRows((prev) => prev.map((r) => {
          let next = r
          for (const change of changes) if (change.row.id === r.id) next = { ...next, [change.columnKey]: change.value }
          return next
        }))
        return { ok: true }
      }}
    />
  )
}

/** 场景一：浏览与流程（列表页标准形态：搜索、列显隐、导出、勾选、行操作入口） */
function BrowseDemo() {
  return (
    <ManagedTable
      columns={demoColumns}
      rows={demoRows}
      rowKey={(r) => r.id}
      searchText={(r) => `${r.name}`}
      pageSize={2}
      selectable
      viewOptions
      exportCsv={{ filename: 'products.csv' }}
      onImportCsv={(rows) => {
        toast.create({ title: `导入 ${Math.max(0, rows.length - 1)} 行`, type: 'info' })
      }}
      actions={<Button size="sm" variant="primary">新建</Button>}
      searchPlaceholder="搜索品名/规格"
    />
  )
}


/** 场景：导入校验与异步大导出（声明列 → 弹层预览/标错误行 → 只提交有效行；导出走服务端异步任务契约） */
function ImportExportDemo() {
  const [rows, setRows] = useState<DemoRowData[]>(() => [...demoRows])
  const rowsRef = useRef(rows)
  rowsRef.current = rows
  const jobsRef = useRef(new Map<string, { createdAt: number; request: TableExportRequest; result?: TableExportJob }>())
  const sequenceRef = useRef(0)

  const importSpec = useMemo<TableImportSpec>(() => ({
    title: '导入商品 CSV',
    description: '支持品名/库存两列；错误行标出行号，可跳过错误行只导入有效行。',
    allowPartial: true,
    columns: [
      { key: 'name', title: '品名', aliases: ['name'], required: true, validate: (value) => (String(value).length > 30 ? '不能超过 30 个字' : null) },
      {
        key: 'qty',
        title: '库存',
        aliases: ['qty', '数量'],
        required: true,
        parse: (raw) => {
          const value = Number(raw)
          return Number.isInteger(value) && value >= 0 ? value : { ok: false as const, error: '需为非负整数' }
        },
        validate: (value) => ((value as number) > 99999 ? '不能超过 99999' : null),
      },
    ],
    onImport: async (validRows, plan) => {
      await new Promise((resolve) => setTimeout(resolve, 180))
      const stamp = Date.now()
      setRows((prev) => [
        ...validRows.map((row, index) => ({
          id: `imp-${stamp}-${index}`,
          name: String(row.name),
          qty: Number(row.qty),
        })),
        ...prev,
      ])
      toast.create({
        title: `已导入 ${validRows.length} 行`,
        description: plan.errorCount > 0 ? `已跳过 ${plan.errorCount} 条错误行` : undefined,
        type: 'success',
      })
    },
  }), [])

  const exportAdapter = useMemo<TableExportAsyncAdapter>(() => ({
    pollIntervalMs: 120,
    submit: async (request) => {
      sequenceRef.current += 1
      const id = `exp-${sequenceRef.current}`
      jobsRef.current.set(id, { createdAt: Date.now(), request })
      return { id, status: 'queued', filename: request.filename }
    },
    poll: async (id) => {
      const entry = jobsRef.current.get(id)
      if (!entry) return { id, status: 'failed', error: '任务不存在或已取消' }
      const elapsed = Date.now() - entry.createdAt
      if (elapsed < 150) return { id, status: 'queued', filename: entry.request.filename }
      if (elapsed < 550) return { id, status: 'running', progress: Math.min(0.9, 0.15 + elapsed / 700), filename: entry.request.filename }
      if (!entry.result) {
        const request = entry.request
        const source = request.scope === 'selected' && request.ids?.length
          ? rowsRef.current.filter((row) => request.ids!.includes(row.id))
          : request.scope === 'page'
            ? rowsRef.current.slice(((request.page ?? 1) - 1) * (request.pageSize ?? 3), (request.page ?? 1) * (request.pageSize ?? 3))
            : rowsRef.current
        const csv = toCsv(
          request.columns.map((column) => column.title),
          source.map((row) => request.columns.map((column) => (row as unknown as Record<string, string | number>)[column.key] ?? '')),
        )
        entry.result = {
          id,
          status: 'succeeded',
          filename: request.filename,
          downloadUrl: URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })),
          rowCount: source.length,
          progress: 1,
        }
      }
      return entry.result
    },
    cancel: async (id) => {
      jobsRef.current.delete(id)
    },
  }), [])

  return (
    <ManagedTable
      columns={demoColumns}
      rows={rows}
      rowKey={(r) => r.id}
      searchText={(r) => r.name}
      pageSize={2}
      selectable
      viewOptions
      importCsv={importSpec}
      exportCsv={{ filename: 'products.csv', async: exportAdapter }}
      searchPlaceholder="搜索品名/规格"
    />
  )
}

/** 场景：批量与键盘（筛选结果全选 / Shift 区间选择 / 行级键盘导航） */
const bulkPipeIds = new Set(['b1', 'b2', 'b5'])
const bulkRows: DemoRowData[] = [
  { id: 'b1', name: '伟星 PPR 管', qty: 120 },
  { id: 'b2', name: '日丰 PPR 管', qty: 80 },
  { id: 'b3', name: '公牛插座', qty: 200 },
  { id: 'b4', name: '德力西漏保', qty: 45 },
  { id: 'b5', name: '联塑 PVC 管', qty: 60 },
  { id: 'b6', name: '远东电线', qty: 180 },
  { id: 'b7', name: '正泰空开', qty: 95 },
  { id: 'b8', name: '雷士灯带', qty: 30 },
]

function BulkA11yDemo() {
  const fields = useMemo<FilterField<DemoRowData>[]>(() => [
    {
      key: 'kind',
      label: '类别',
      kind: 'multi',
      options: [
        { value: 'pipe', label: '管材' },
        { value: 'electric', label: '电气' },
      ],
      match: (row, value) => (value === 'pipe' ? bulkPipeIds.has(row.id) : !bulkPipeIds.has(row.id)),
    },
  ], [])
  return (
    <ManagedTable
      columns={demoColumns}
      rows={bulkRows}
      rowKey={(r) => r.id}
      searchText={(r) => `${r.name} ${bulkPipeIds.has(r.id) ? '管材' : '电气'}`}
      pageSize={3}
      selectable
      filterFields={fields}
      batchActions={(keys) => (
        <Stack direction="row" gap={2} wrap>
          <Button size="sm" variant="primary" onClick={() => toast.create({ title: `批量完成 ${keys.length} 项`, type: 'success' })}>批量完成</Button>
          <Button size="sm" variant="secondary" onClick={() => toast.create({ title: `已导出 ${keys.length} 项`, type: 'info' })}>导出选中</Button>
        </Stack>
      )}
      detail={{
        title: (row) => row.name,
        subtitle: (row) => `物料编号 ${row.id}`,
        fields: [
          { label: '品名', render: (row) => row.name },
          { label: '库存', render: (row) => String(row.qty) },
        ],
      }}
      searchPlaceholder="搜索品名"
    />
  )
}

/** 场景二：筛选与条件条（筛选字段收进 FilterPanel，已生效条件由 FacetBar 独立成条、逐项可删） */
function FacetsDemo() {
  const [filters, setFilters] = useState<FilterValues>({ category: ['pipe'], stock: 'in' })
  const fields = useMemo<FilterField<DemoRowData>[]>(() => [
    {
      key: 'category', label: '类别', kind: 'multi',
      options: [{ value: 'pipe', label: '管材', count: 2 }, { value: 'electric', label: '电气', count: 1 }],
      match: (row, value) => (value === 'pipe' ? bulkPipeIds.has(row.id) : !bulkPipeIds.has(row.id)),
    },
    {
      key: 'stock', label: '库存状态', kind: 'select',
      options: [{ value: 'in', label: '有库存' }, { value: 'low', label: '低库存' }],
      match: (row, value) => (value === 'low' ? row.qty < 100 : row.qty >= 100),
    },
  ], [])
  return (
    <ManagedTable
      columns={demoColumns}
      rows={demoRows}
      rowKey={(r) => r.id}
      searchText={(r) => r.name}
      pageSize={2}
      filterFields={fields}
      filterValues={filters}
      onFilterChange={setFilters}
      searchPlaceholder="搜索品名/规格"
    />
  )
}

/** 场景三：状态与异常（加载中、无数据、加载失败三种真实反馈） */
function StatesDemo() {
  return (
    <Stack gap={4}>
      <Stack gap={2}>
        <Text variant="caption" tone="tertiary">加载中</Text>
        <ManagedTable columns={demoColumns} rows={demoRows} rowKey={(r) => r.id} searchText={(r) => r.name} pageSize={2} loading searchPlaceholder="加载中" />
      </Stack>
      <Stack gap={2}>
        <Text variant="caption" tone="tertiary">无数据</Text>
        <ManagedTable columns={demoColumns} rows={[]} rowKey={(r) => r.id} searchText={(r) => r.name} pageSize={2} emptyText="还没有物料，先新建一条" />
      </Stack>
      <Stack gap={2}>
        <Text variant="caption" tone="tertiary">加载失败</Text>
        <ManagedTable columns={demoColumns} rows={[]} rowKey={(r) => r.id} searchText={(r) => r.name} pageSize={2} error="网络错误，请稍后重试" onRetry={() => toast.create({ title: '重试', type: 'info' })} searchPlaceholder="错误态" />
      </Stack>
    </Stack>
  )
}

/** 表格的预览场景：组件中心按场景逐个展示，不再把所有示例堆在一屏。 */
export const scenarios: PreviewScenario[] = [
  {
    id: 'browse',
    label: '浏览与流程',
    description: '列表页的标准形态：搜索、列显隐、导出、勾选与新建入口一步到位。',
    Demo: BrowseDemo,
  },
  {
    id: 'import-export',
    label: '导入校验与异步导出',
    description: 'CSV 导入先预览、标出错误行并只提交有效行；大导出走服务端异步任务契约（提交/轮询/进度/取消/重试/下载）。',
    Demo: ImportExportDemo,
  },
  {
    id: 'facets',
    label: '筛选与条件条',
    description: '筛选字段声明后收进「筛选」面板；已生效条件由 FacetBar 独立成一行，逐项可删、多了横滚，不挤工具栏和数据区。',
    Demo: FacetsDemo,
  },
  {
    id: 'server',
    label: '服务端分页',
    description: '数据量大时由服务端分页、排序、搜索；支持多键排序、分组合计、每页条数切换，翻页只取当前页。',
    Demo: ServerTable,
  },
  {
    id: 'cursor',
    label: '服务端加载更多',
    description: '游标/追加模式：底栏改为「加载更多」，确认有下一页才追加，不提供页码跳转。',
    Demo: CursorTable,
  },
  {
    id: 'server-groups',
    label: '服务端分组与全选',
    description: '分组、小计与组内行由服务端查询契约返回，按组游标加载更多；未加载全量时「选择全部 N 条结果」通过键查询契约取回全部 id，不伪造本地未加载行。',
    Demo: ServerGroupsDemo,
  },
  {
    id: 'states',
    label: '状态与异常',
    description: '加载中、无数据、加载失败可重试三种反馈，文案与恢复动作由业务传入。',
    Demo: StatesDemo,
  },
  {
    id: 'quick-edit',
    label: '快速编辑',
    description: '点可编辑格即改，提交即落业务，改完就生效；敏感字段（如单价）先走确认层；点非编辑格无副作用。',
    Demo: QuickEditDemo,
  },
  {
    id: 'entry',
    label: '批量录入',
    description: '像电子表格一样连续键入：选格后直接打字，Tab/Enter 跳格；改动先进本地草稿，页尾统一保存或放弃。',
    Demo: EntryGridDemo,
  },
  {
    id: 'bulk-a11y',
    label: '批量选择与键盘',
    description: '表头全选当前页、Shift+点击行区间选择、批量条一键全选筛选结果；↑↓/Home/End/PageUp/PageDown 移动行焦点，Enter 打开详情，Space 勾选当前行。',
    Demo: BulkA11yDemo,
  },
]

export default function TableDemo() {
  return (
    <Stack gap={4}>
      {scenarios.map(({ id, label, description, Demo }) => (
        <Stack key={id} gap={2}>
          <Text weight={600}>{label}</Text>
          <Text variant="caption" tone="tertiary">{description}</Text>
          <Demo />
        </Stack>
      ))}
      <Table columns={demoColumns} rows={demoRows} rowKey={(r) => r.id} defaultSort={[{ key: 'qty', dir: 'desc' }]} />
    </Stack>
  )
}
