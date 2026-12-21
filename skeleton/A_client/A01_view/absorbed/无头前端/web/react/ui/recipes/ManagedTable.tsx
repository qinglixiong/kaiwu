/**
 * 配方 ManagedTable：Toolbar + Input + Table/Cards + Pagination 的管理表范式。
 * 搜索/分页/排序/筛选/视图的 UI 状态在本配方（纯 UI 状态，非业务规则）；数据与列定义由调用方给。
 * 结构分层（行业通用四层）：
 *   视图条（视图上下文，声明了 views 才出现）：保存视图 tabs + 「已自定义 / 恢复视图默认」；
 *   工具栏（查询 + 工具）：左 [搜索][主筛选≤2][筛选按钮+角标]，右 [显示设置] | [导入/导出] | [主操作]；
 *   已生效条件条（筛选生效时出现）；数据区（批量条+表格/卡片）与底栏分页。
 * 筛选一律走「筛选按钮收纳面板」：不提供任意插槽往工具条塞控件，
 * 调用方只声明 filterFields（字段各异、数量不限）与 primaryFilters（≤2 个高频主筛选外显）。
 * cards 是显示模式，不是第二张表：同一份 rows/searchText/columns/format。
 * 不持令牌：全部视觉走基层件。
 */

import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Table, type TableColumn, type SortState, type RowStatus, type TableGroup } from '../components/Table.tsx'
import { EditableTable } from './EditableTable.tsx'
import { useTableRowNav } from '../hooks/useTableRowNav.ts'
import type { CellCommitChange, CellCommitResult } from '../../../../../kernel/domain/table-scenario.ts'
import { Pagination } from '../components/Pagination.tsx'
import { Input } from '../components/Input.tsx'
import { Icon } from '../components/Icon.tsx'
import { Toolbar, ToolbarGroup, ToolbarSeparator, ToolbarSpacer } from '../components/Toolbar.tsx'
import { Tabs } from '../components/Tabs.tsx'
import { Stack } from '../components/Stack.tsx'
import { Skeleton } from '../components/Skeleton.tsx'
import { Surface } from '../components/Surface.tsx'
import { Text } from '../components/Text.tsx'
import { Empty } from '../components/Empty.tsx'
import { Button } from '../components/Button.tsx'
import { Menu, type MenuItem } from '../components/Menu.tsx'
import { FilterPanel } from './FilterPanel.tsx'
import { FacetBar } from './FacetBar.tsx'
import { Select } from '../components/Select.tsx'
import { ViewSettingsPanel, type ViewSettingsColumn, type ViewSettingsSortRule } from './ViewSettingsPanel.tsx'
import {
  activeFilterCount,
  activeFilterFacets,
  filtersToQuerySpec,
  normalizeFilterValues,
  optionCounts,
  removeFilterFacet,
  rowMatchesFilters,
  type FilterField,
  type FilterMode,
  type FilterValue,
  type FilterValues,
  type ManagedFacet,
  type TableFilterQuery,
} from '../../../../../kernel/domain/table-filter.ts'
import { QuickCreateRow } from './QuickCreateRow.tsx'
import { resolveTableDisplay, type TableDisplay } from '../../../../../kernel/domain/table-display.ts'
import {
  groupRows,
  moveKey,
  moveKeyTo,
  moveSortRule,
  normalizeSort,
  removeSortRule,
  sortRows,
  summarizeGroup,
  summarizeSelection,
  toggleHidden,
  toggleKeys,
  toggleSort,
  toggleSortDir,
  type GroupMetric,
  type RowGroup,
  type SortRule,
} from '../../../../../kernel/domain/table-model.ts'
import { parseCsv, toCsvFromColumns } from '../../../../../kernel/domain/csv.ts'
import type { CsvImportPlan, TableImportSpec } from '../../../../../kernel/domain/table-import.ts'
import {
  buildTableExportRequest,
  isExportJobTerminal,
  normalizeExportJob,
  sanitizeExportFilename,
  type TableExportJob,
  type TableExportRequest,
  type TableExportScope,
  type TableExportSpec,
} from '../../../../../kernel/domain/table-export.ts'
const ImportCsvDialog = lazy(() => import('./ImportCsvDialog.tsx').then((module) => ({ default: module.ImportCsvDialog })))
const ExportJobDialog = lazy(() => import('./ExportJobDialog.tsx').then((module) => ({ default: module.ExportJobDialog })))
const FormDialog = lazy(() => import('./FormDialog.tsx').then((module) => ({ default: module.FormDialog })))
const Sheet = lazy(() => import('../components/Sheet.tsx').then((module) => ({ default: module.Sheet })))
import type { ColWidthSpec } from '../../../../../kernel/domain/col-width.ts'
import type { ListViewSpec, QuickCreateSpec } from '../../../../../kernel/domain/view-spec.ts'
import {
  addUserView,
  cloneTableViewState,
  isTableViewCustomized,
  nextViewLabel,
  normalizeViewPrefs,
  parseViewPrefs,
  pickInitialViewId,
  removeUserView,
  renameUserView,
  resolveTableViews,
  tableViewStateFromSpec,
  trimViewLabel,
  type ResolvedTableView,
  type TableViewDisplayState,
  type TableViewPrefs,
  type TableViewState,
} from '../../../../../kernel/domain/table-view.ts'
import '../managed-table.css'

export type ManagedDisplay = TableDisplay
export type { ManagedFacet, FilterField, FilterMode, FilterValue, FilterValues, TableFilterQuery }
export type ManagedView<R> = ListViewSpec<R>

export interface ManagedCardField<R> {
  label?: ReactNode
  render: (row: R) => ReactNode
}

export interface ManagedCardConfig<R> {
  title: (row: R) => ReactNode
  subtitle?: (row: R) => ReactNode
  badges?: (row: R) => ReactNode
  fields?: readonly ManagedCardField<R>[]
  actions?: (row: R) => ReactNode
}

export interface ManagedDetailField<R> {
  label?: ReactNode
  render: (row: R) => ReactNode
}

export interface ManagedDetailSection<R> {
  title: ReactNode
  content: (row: R) => ReactNode
}

/** 详情抽屉里的子表（多记录下钻）：列与行都由调用方给，复用同一 Table 基础件 */
export interface ManagedChildTable<C = Record<string, unknown>> {
  title?: ReactNode
  columns: readonly TableColumn<C>[]
  rows: readonly C[]
  rowKey: (row: C, index: number) => string
  emptyText?: string
}

export interface ManagedTableDetail<R> {
  title: (row: R) => ReactNode
  subtitle?: (row: R) => ReactNode
  fields?: readonly ManagedDetailField<R>[]
  /** 补充区块（子表、关联记录等） */
  sections?: readonly ManagedDetailSection<R>[]
  /** 子表（多记录）：按当前行展开到同一抽屉，滚动由 Table 自己处理 */
  childTable?: (row: R) => ManagedChildTable | null | undefined
  /**
   * 详情抽屉里的动作；close 由表壳给，动作触发前先收起抽屉。
   * 抽屉是列表页的临时视图：从抽屉里离开这一页（如打开独立标签）时它必须关掉，
   * 否则页面组件实例被复用时会带着开着的模态回到别的路径，把整页 aria-hidden 掉。
   */
  actions?: (row: R, close: () => void) => ReactNode
}

export interface ManagedTableProps<R> {
  columns: readonly TableColumn<R>[]
  rows: readonly R[]
  rowKey: (row: R, index: number) => string
  /** 参与搜索的字段取值器 */
  searchText: (row: R) => string
  /** 初始每页条数（可在底栏切换） */
  pageSize?: number
  /** 可选每页条数列表（缺省 10/20/50/100，并自动包含 pageSize） */
  pageSizeOptions?: readonly number[]
  /** 服务端游标/追加模式：底栏改出「加载更多」，由调用方把下一页追加到 rows */
  loadMore?: { hasMore: boolean; loading?: boolean; onLoadMore: () => void }
  onRowClick?: (row: R) => void
  /** 搜索词变化回调：页面可拿去服务端全量检索（客户端即时过滤照常，两层互补） */
  onSearchChange?: (keyword: string) => void
  /** 工具条右侧动作插槽 */
  actions?: ReactNode
  /** 外显主筛选（≤2 个高频维度，如项目选择器）；其余筛选一律声明进 filterFields 由面板收纳 */
  primaryFilters?: ReactNode
  /** 筛选字段声明：在工具条「筛选」按钮的面板里渲染（select/multi/toggle），数量不限、不撑爆工具条 */
  filterFields?: readonly FilterField<R>[]
  /** 当前筛选值（受控）；不传时表壳自持（非受控） */
  filterValues?: FilterValues
  /** 筛选生效回调：即时模式每次改动、应用模式点「应用」/「重置」、条件条单项移除时触发 */
  onFilterChange?: (values: FilterValues) => void
  /** 筛选生效方式：instant 改了就生效（默认）；apply 点应用才生效（服务端重查页面用） */
  filterMode?: FilterMode
  searchPlaceholder?: string
  /** 空态插口：传 Empty 可带图标/说明/下一步动作 */
  empty?: ReactNode
  emptyText?: string
  loading?: boolean
  error?: ReactNode
  onRetry?: () => void
  /** 勾选列；选中状态由表壳管理（跨页保留，直到清空或 selectionResetKey 变化） */
  selectable?: boolean
  /** 选中后的批量动作条 */
  batchActions?: (keys: string[]) => ReactNode
  /** 重置勾选的键：变化即清空已选（如切换项目/工作区） */
  selectionResetKey?: string
  /** 视图设置：列显隐/顺序/固定/宽度档 + 密度 */
  viewOptions?: boolean
  /** 客户端/服务端数据模式；server 时 rows 是当前页，total/onQueryChange 由调用方给 */
  mode?: 'client' | 'server'
  total?: number
  onQueryChange?: (query: ManagedTableQuery) => void
  /** 导出 CSV：声明后导出统一入口（多口径菜单）；提供 async 适配器走服务端异步大导出 */
  exportCsv?: TableExportSpec
  /** 导入 CSV：声明列映射/解析/校验与提交回调，由表壳弹层预览、标错误行并只提交有效行 */
  importCsv?: TableImportSpec
  /** 兼容旧导入：无列声明时按原始字符串矩阵预览后交给调用方 */
  onImportCsv?: (rows: string[][]) => void | Promise<void>
  /** 服务端分组结果（mode="server" 且开启分组时）：由分组查询契约返回，携带行/计数/指标；rows 可省略为组内行汇总 */
  serverGroups?: readonly ManagedTableServerGroup<R>[]
  /** 服务端全选结果：当前筛选结果未全部加载时，按当前查询条件取回全部匹配键（游标分批由调用方完成） */
  loadResultKeys?: (query: ManagedTableQuery) => Promise<readonly string[]>
  /** 视图模式：默认 table（窄时表内横向滚动）；cards 需要同时声明 card——由配置决定，不随宽度切换 */
  display?: ManagedDisplay
  card?: ManagedCardConfig<R>
  /** 行/卡片点击后的详情抽屉；不提供则退回 onRowClick */
  detail?: ManagedTableDetail<R>
  /** 表格最小宽（px 或 CSS 长度）：容器更窄时表内横向滚动，不挤压列 */
  minWidth?: number | string
  /** 行窗口化：true 强制、false 关闭、不传时行数超过阈值自动开启；行高/视口可覆盖 */
  virtual?: boolean | { rowHeight: number; viewport: number }
  /** facet 筛选：选项按当前结果计数，单选多维 AND */
  facets?: readonly ManagedFacet<R>[]
  /**
   * 用户视图跨设备同步适配器：提供后按 storageKey 读写服务端偏好。
   * 本机缓存始终保留并先渲染；远端加载成功且期间本机未改偏好时以远端为准；远端无记录时把本机已有视图迁移上去。
   */
  viewPrefsAdapter?: TableViewPrefsAdapter
  /** 列表视图：同一份数据按完整视图快照重切（显示层 + 筛选/排序）；用户视图按 viewStorageKey 本机持久化 */
  views?: readonly ManagedView<R>[]
  /** 用户视图持久化隔离键（如按项目分开）：缺省按当前路径 + 首视图 id */
  viewStorageKey?: string
  /** 空行快录：页尾一行输入，回车即追加 */
  quickCreate?: QuickCreateSpec
  /** 行级状态点：saving / saved / error */
  rowStatus?: (row: R) => RowStatus | undefined
  /** 列声明了 edit 时列表自动切到 EditableTable（quick-edit 场景）的提交回调；缺省退回列 edit.onApply */
  onCellCommit?: (change: CellCommitChange<R>) => CellCommitResult | void | Promise<CellCommitResult | void>
}

/** 用户视图同步适配器：load 返回 null/undefined 表示云端尚无记录；save 失败时本机缓存保留 */
export interface TableViewPrefsAdapter {
  load(storageKey: string): Promise<TableViewPrefs | null | undefined>
  save(storageKey: string, prefs: TableViewPrefs): Promise<unknown>
}

/** 列表页只声明这个对象 + rows/actions；表壳行为不重写。 */
export type ListDefinition<R> = Pick<
  ManagedTableProps<R>,
  'columns' | 'searchText' | 'pageSize' | 'pageSizeOptions' | 'searchPlaceholder' | 'empty' | 'emptyText' | 'display' | 'card' | 'detail' | 'minWidth' | 'viewOptions' | 'mode' | 'exportCsv' | 'importCsv' | 'onImportCsv' | 'virtual' | 'facets' | 'views' | 'viewStorageKey' | 'viewPrefsAdapter' | 'quickCreate' | 'selectionResetKey' | 'primaryFilters' | 'filterFields' | 'filterMode'
>

/** 服务端分组结果：组键/标签、完整组内行、可选的组小计（metrics 键 = 列 key） */
export interface ManagedTableServerGroup<R> {
  key: string
  label?: string
  rows: readonly R[]
  metrics?: Record<string, number | null>
}

/** 服务端/受控查询回调载荷：keyword/page/pageSize/多键排序/分组 + 筛选值及下推条件 */
export interface ManagedTableQuery {
  keyword: string
  page: number
  pageSize: number
  /** 多键排序规则（按优先级排序；空数组 = 默认顺序） */
  sort: SortState
  /** 分组字段（null = 不分组） */
  groupBy: string | null
  /** 兼容旧调用：单值筛选（仅 select/toggle/单值 multi 回填） */
  facets: Record<string, string>
  /** 清洗后的完整筛选值（multi 数组 / 条件对象 / __logic） */
  filters: FilterValues
  /** 可直接并入 QuerySpec 的查询条件（filters 为 AND 组，orFilters 为 OR 组） */
  filterQuery: TableFilterQuery
}

const WIDTH_STEPS: Array<ColWidthSpec> = [
  { preset: 'auto' },
  { preset: 'name-sm' },
  { preset: 'name-md' },
  { preset: 'name-lg' },
  { preset: 'elastic' },
]

const WIDTH_PRESET_LABEL: Record<string, string> = {
  icon: '图标', seq: '序号', op: '操作', 'op-icon': '操作', 'tag-sm': '标签', 'tag-md': '标签·中', 'tag-lg': '标签·宽',
  amount: '金额', time: '时刻', date: '日期', datetime: '时间', 'name-sm': '窄', 'name-md': '中', 'name-lg': '宽', 'name-xl': '超宽',
  'text-sm': '文本', 'text-md': '文本·中', 'text-lg': '文本·宽', remark: '备注', elastic: '弹性',
}

function widthLabel(spec: ColWidthSpec | undefined): string {
  if (!spec || spec.preset === 'auto') return '自动'
  if (typeof spec.px === 'number' && Number.isFinite(spec.px) && spec.px > 0) return `${Math.round(spec.px)}px`
  return WIDTH_PRESET_LABEL[spec.preset ?? ''] ?? '自定义'
}

/** 加载骨架：复用表头/行高令牌，和真实表格等宽等高，避免「正在加载」文字造成跳动。 */
function ManagedTableSkeleton({ columnCount, selectable, compact }: { columnCount: number; selectable: boolean; compact: boolean }) {
  const cells = Math.max(1, Math.min(columnCount + (selectable ? 1 : 0), 6))
  const rows = compact ? 6 : 5
  return (
    <div className="hs-table-skeleton" data-cols={cells} data-density={compact ? 'compact' : 'comfortable'} role="status" aria-label="正在加载数据">
      <span className="hs-sr-only">正在加载…</span>
      <div className="hs-table-skeleton-head" aria-hidden="true">
        {Array.from({ length: cells }).map((_, index) => <Skeleton key={index} shape="rect" width="auto" className="hs-table-skeleton-cell" />)}
      </div>
      <div className="hs-table-skeleton-body" aria-hidden="true">
        {Array.from({ length: rows }).map((_, rowIndex) => (
          <div key={rowIndex} className="hs-table-skeleton-row">
            {Array.from({ length: cells }).map((_, cellIndex) => <Skeleton key={cellIndex} shape="rect" width="auto" className="hs-table-skeleton-cell" />)}
          </div>
        ))}
      </div>
    </div>
  )
}

export function ManagedTable<R>({
  columns,
  rows,
  rowKey,
  searchText,
  pageSize = 10,
  pageSizeOptions,
  loadMore,
  onRowClick,
  onSearchChange,
  actions,
  primaryFilters,
  filterFields,
  filterValues,
  onFilterChange,
  filterMode = 'instant',
  searchPlaceholder = '搜索…',
  empty,
  emptyText = '暂无数据',
  loading = false,
  error,
  onRetry,
  selectable = false,
  batchActions,
  selectionResetKey,
  viewOptions = false,
  mode = 'client',
  total,
  onQueryChange,
  exportCsv,
  importCsv,
  onImportCsv,
  serverGroups,
  loadResultKeys,
  display = 'table',
  card,
  detail,
  minWidth,
  virtual,
  facets,
  views,
  viewStorageKey,
  viewPrefsAdapter,
  quickCreate,
  rowStatus,
  onCellCommit,
}: ManagedTableProps<R>) {
  const initialViewState = useMemo(() => tableViewStateFromSpec(views?.[0]), [views])
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [pageSizeValue, setPageSizeValue] = useState(pageSize)
  const [sort, setSort] = useState<SortState>(() => normalizeSort(initialViewState.query.sort))
  const [groupBy, setGroupBy] = useState<string | null>(() => initialViewState.query.groupBy)
  const [collapsedGroups, setCollapsedGroups] = useState<string[]>([])
  const [activeRow, setActiveRow] = useState<R | null>(null)
  const [selectedKeys, setSelectedKeys] = useState<string[]>([])
  const [selectingAll, setSelectingAll] = useState(false)
  const [selectAllError, setSelectAllError] = useState<string | null>(null)
  const [allResultMark, setAllResultMark] = useState<number | null>(null)
  const loadAllSeqRef = useRef(0)
  const [viewDisplay, setViewDisplay] = useState<TableViewDisplayState>(() => cloneTableViewState(initialViewState).display)
  const [viewId, setViewId] = useState<string>(() => views?.[0]?.id ?? '__all__')
  const [filterState, setFilterState] = useState<FilterValues>(() => cloneTableViewState(initialViewState).query.filters)
  const [draft, setDraft] = useState<FilterValues>({})
  const [filterOpen, setFilterOpen] = useState(false)
  const [viewSettingsOpen, setViewSettingsOpen] = useState(false)
  const [prefs, setPrefs] = useState<TableViewPrefs>({ userViews: [] })
  const [viewEditor, setViewEditor] = useState<{ mode: 'create' } | { mode: 'rename'; id: string } | null>(null)
  const [viewName, setViewName] = useState('')
  const [viewNameError, setViewNameError] = useState('')
  const viewPrefsAdapterRef = useRef(viewPrefsAdapter)
  viewPrefsAdapterRef.current = viewPrefsAdapter
  const prefsRef = useRef<TableViewPrefs>({ userViews: [] })
  const prefsDirtyRef = useRef(false)
  const prefsSyncSeqRef = useRef(0)
  const prefsRemoteReadyRef = useRef(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [importPayload, setImportPayload] = useState<{ filename: string; matrix: string[][] } | null>(null)
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const [exportOpen, setExportOpen] = useState(false)
  const [exportJob, setExportJob] = useState<TableExportJob | null>(null)
  const [exportPending, setExportPending] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [exportRequest, setExportRequest] = useState<TableExportRequest | null>(null)

  const server = mode === 'server'
  // 服务端分组结果自带组内完整行：优先以组内行汇总作为当前页 rows，避免调用方漏传或顺序不一致
  const serverRows = useMemo(
    () => (server && serverGroups !== undefined ? serverGroups.flatMap((group) => group.rows) : rows),
    [server, serverGroups, rows],
  )
  const {
    hiddenColumns,
    columnOrder,
    columnWidths,
    pinnedColumns,
    density,
  } = viewDisplay
  const compact = density === 'compact'
  const resolvedViews = useMemo(() => resolveTableViews(views, prefs.userViews), [views, prefs.userViews])
  const activeView = resolvedViews.find((view) => view.id === viewId) ?? resolvedViews.find((view) => view.id === views?.[0]?.id) ?? resolvedViews[0]
  const storageKey = views && views.length > 0
    ? `hs:table-views:${viewStorageKey ?? `${typeof window !== 'undefined' ? window.location.pathname : 'table'}:${views[0].id}`}`
    : ''

  useEffect(() => {
    if (selectionResetKey !== undefined) {
      loadAllSeqRef.current += 1
      setSelectedKeys([])
      setAllResultMark(null)
      setSelectAllError(null)
    }
  }, [selectionResetKey])

  const viewRows = useMemo(() => {
    if (server) return [...serverRows]
    return activeView?.filter ? rows.filter(activeView.filter) : rows
  }, [serverRows, rows, activeView, server])

  const searched = useMemo(() => {
    if (server) return [...viewRows]
    const q = query.trim().toLowerCase()
    if (!q) return viewRows
    return viewRows.filter((r) => searchText(r).toLowerCase().includes(q))
  }, [viewRows, query, searchText, server])

  // 面板字段 = 调用方声明的 filterFields + 旧 facet 折算（按当前结果计数、单选）
  const panelFields = useMemo<readonly FilterField<R>[]>(() => {
    const declared = filterFields ?? []
    if (!facets || facets.length === 0) return declared
    const declaredKeys = new Set(declared.map((field) => field.key))
    // 已显式声明的字段优先，同 key 的旧 facet 不再重复折算
    const facetFields: FilterField<R>[] = facets.filter((facet) => !declaredKeys.has(facet.key)).map((facet) => {
      const counts = new Map<string, number>()
      for (const row of searched) {
        const value = facet.value(row)
        counts.set(value, (counts.get(value) ?? 0) + 1)
      }
      const options = [...counts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-Hans-CN'))
        .map(([value, count]) => ({ value, label: value || '（空）', count }))
      return { key: facet.key, label: facet.title, kind: 'select' as const, options, match: (row: R, value: FilterValue) => facet.value(row) === String(value) }
    })
    return [...declared, ...facetFields]
  }, [filterFields, facets, searched])

  const controlled = filterValues !== undefined
  const appliedRaw = controlled ? filterValues : filterState
  const applied = useMemo(() => normalizeFilterValues(panelFields, appliedRaw), [panelFields, appliedRaw])
  const appliedCount = activeFilterCount(panelFields, applied)
  const facetViews = useMemo(() => activeFilterFacets(panelFields, applied), [panelFields, applied])
  const appliedSignature = JSON.stringify(applied)
  const sortSignature = JSON.stringify(sort)
  // 查询上下文变化后，「全选当前结果」不再有效：清掉异步加载状态与提示，避免旧结果键混入新筛选
  useEffect(() => {
    loadAllSeqRef.current += 1
    setAllResultMark(null)
    setSelectAllError(null)
    setSelectingAll(false)
  }, [query, appliedSignature, sortSignature, groupBy, pageSizeValue])
  const filterQuery = useMemo<TableFilterQuery>(() => filtersToQuerySpec(panelFields, applied), [panelFields, appliedSignature])
  const filterQuerySignature = JSON.stringify(filterQuery)
  // 选项计数与当前查询语义一致：客户端按「其它条件不变、把本字段替换为该选项」实测候选行
  const displayFields = useMemo<readonly FilterField<R>[]>(() => {
    if (server) return panelFields
    return panelFields.map((field) => {
      if (!field.options || field.options.length === 0) return field
      const counts = optionCounts(panelFields, applied, searched, field.key)
      return { ...field, options: field.options.map((option) => ({ ...option, count: counts[option.value] ?? 0 })) }
    })
  }, [panelFields, appliedSignature, searched, server])

  const filtered = useMemo(() => {
    if (server || panelFields.length === 0) return searched
    return searched.filter((row) => rowMatchesFilters(panelFields, applied, row))
  }, [searched, panelFields, applied, server])

  const sortAccessor = (row: R, key: string) => {
    const column = columns.find((item) => item.key === key)
    return column?.sortValue ? column.sortValue(row) : (row as Record<string, unknown>)[key]
  }
  const cards = resolveTableDisplay(display, Boolean(card)) === 'cards'
  const editable = columns.some((column) => column.edit && column.edit.entry !== 'none')
  const hasMultiLine = columns.some((column) => (column.lines ?? 1) > 1)
  // 客户端排序必须在分页之前：排序全量筛选结果后再切页，跨页顺序才稳定正确
  const sortedFiltered = useMemo(
    () => (server ? filtered : sortRows(filtered, sort, sortAccessor)),
    [filtered, sort, columns, server],
  )
  const groupColumnRaw = groupBy ? columns.find((column) => column.key === groupBy) : undefined
  const clientGrouped = !server && !cards && !editable && Boolean(groupColumnRaw)
  // 分组也必须在分页之前：组内小计覆盖整组，不把同一组拆到两页分别算小计
  const clientGroups = useMemo<RowGroup<R>[] | null>(() => {
    if (!clientGrouped || !groupColumnRaw) return null
    return groupRows(sortedFiltered, (row) => (groupColumnRaw.sortValue ? groupColumnRaw.sortValue(row) : (row as Record<string, unknown>)[groupColumnRaw.key]))
  }, [clientGrouped, groupColumnRaw, sortedFiltered])
  // 客户端分组时按「整组」装页：单页可容纳的整组依次装入，超大组单独占一页，避免组被跨页切开
  const clientGroupPages = useMemo<RowGroup<R>[][] | null>(() => {
    if (!clientGroups) return null
    const pages: RowGroup<R>[][] = []
    let current: RowGroup<R>[] = []
    let currentCount = 0
    for (const group of clientGroups) {
      if (current.length > 0 && currentCount + group.rows.length > pageSizeValue) {
        pages.push(current)
        current = []
        currentCount = 0
      }
      current.push(group)
      currentCount += group.rows.length
    }
    if (current.length > 0) pages.push(current)
    return pages.length > 0 ? pages : [[]]
  }, [clientGroups, pageSizeValue])
  const totalCount = server ? (total ?? serverRows.length) : filtered.length
  const pageCount = clientGroupPages ? Math.max(1, clientGroupPages.length) : Math.max(1, Math.ceil(totalCount / pageSizeValue))
  const safePage = Math.min(page, pageCount)
  const currentClientGroups = clientGroupPages ? (clientGroupPages[safePage - 1] ?? []) : null
  const pageRows = server
    ? serverRows
    : currentClientGroups
      ? currentClientGroups.flatMap((group) => group.rows)
      : sortedFiltered.slice((safePage - 1) * pageSizeValue, safePage * pageSizeValue)
  // 筛选结果全选/区间选择：结果键取搜索+筛选后的全量行（分页/排序前），服务端仅在已加载全量时可全选
  const resultKeys = useMemo(
    () => (server ? serverRows : filtered).map((row, index) => rowKey(row, index)),
    [server, serverRows, filtered, rowKey],
  )
  const pageKeys = useMemo(() => pageRows.map((row, index) => rowKey(row, index)), [pageRows, rowKey])
  const selectionSummary = useMemo(
    () => summarizeSelection(selectedKeys, pageKeys, resultKeys),
    [selectedKeys, pageKeys, resultKeys],
  )
  const serverResultsComplete = !server || (typeof total === 'number' ? serverRows.length >= total : (!loadMore || !loadMore.hasMore))
  const allResultMarked = allResultMark !== null || selectionSummary.allResultSelected
  const allResultCount = allResultMark ?? resultKeys.length
  const canSelectAllResult = resultKeys.length > 0 && serverResultsComplete && !allResultMarked
  const canLoadAllResult = server && !serverResultsComplete && Boolean(loadResultKeys) && !allResultMarked
    && (typeof total !== 'number' || total > resultKeys.length)
  const pageSizeChoices = useMemo(
    () => [...new Set([pageSize, ...(pageSizeOptions ?? [10, 20, 50, 100])])].filter((value) => value > 0).sort((a, b) => a - b),
    [pageSize, pageSizeOptions],
  )
  const defaultOrder = columns.map((column) => column.key)
  const effectiveOrder = columnOrder.length > 0
    ? [...columnOrder.filter((key) => defaultOrder.includes(key)), ...defaultOrder.filter((key) => !columnOrder.includes(key))]
    : defaultOrder
  const orderedColumns = effectiveOrder.map((key) => columns.find((column) => column.key === key)).filter((column): column is TableColumn<R> => Boolean(column))
  const pinnedSideOf = (key: string): 'start' | 'end' | null =>
    pinnedColumns.start.includes(key) ? 'start' : pinnedColumns.end.includes(key) ? 'end' : null
  const visibleColumns = orderedColumns
    .filter((column) => !hiddenColumns.includes(column.key))
    .map((column) => ({
      ...column,
      colWidth: columnWidths[column.key] ?? column.colWidth,
      width: columnWidths[column.key] ? undefined : column.width,
      pinned: pinnedSideOf(column.key) ?? undefined,
    }))
  const titleOf = (column: TableColumn<R>) => (typeof column.title === 'string' ? column.title : column.key)

  // 排序规则管理（含隐藏列：隐藏列仍在排序链中，面板显示「（隐藏）」标注）
  const sortRulesForPanel: ViewSettingsSortRule[] = sort.map((rule, index) => {
    const column = columns.find((item) => item.key === rule.key)
    return {
      key: rule.key,
      title: column ? titleOf(column) : rule.key,
      dir: rule.dir,
      hidden: column ? hiddenColumns.includes(column.key) : true,
      canMoveUp: index > 0,
      canMoveDown: index < sort.length - 1,
    }
  })
  const addSortRule = (key: string) => setSort((prev) => toggleSort(prev, key, true))
  const changeSortDir = (key: string) => setSort((prev) => toggleSortDir(prev, key))
  const shiftSortRule = (key: string, dir: 'up' | 'down') => setSort((prev) => moveSortRule(prev, key, dir))
  const dropSortRule = (key: string) => setSort((prev) => removeSortRule(prev, key))
  const changeGroupBy = (key: string | null) => {
    setGroupBy(key)
    setCollapsedGroups([])
    setPage(1)
  }
  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => (prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]))
  }
  const groupColumn = groupColumnRaw
  const formatGroupMetric = (value: number) => new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(value)
  const groupMetrics: GroupMetric<R>[] = visibleColumns
    .filter((column) => column.aggregate)
    .map((column) => ({
      key: column.key,
      kind: column.aggregate!,
      value: column.aggregateValue ?? ((row: R) => {
        const raw = (row as Record<string, unknown>)[column.key]
        if (typeof raw === 'number') return raw
        if (typeof raw === 'string' && raw.trim() !== '') {
          const parsed = Number(raw)
          return Number.isFinite(parsed) ? parsed : null
        }
        return null
      }),
    }))
  const sourceGroups = currentClientGroups ?? (groupColumn
    ? groupRows(pageRows, (row) => (groupColumn.sortValue ? groupColumn.sortValue(row) : (row as Record<string, unknown>)[groupColumn.key]))
    : [])
  const summarizeParts = (rowsForGroup: readonly R[], provided?: Record<string, number | null>): string | undefined => {
    const computed = summarizeGroup(rowsForGroup, groupMetrics)
    const summaryParts = groupMetrics
      .map((metric) => {
        const value = provided && metric.key in provided ? provided[metric.key] : computed[metric.key]
        if (value === null || value === undefined) return null
        const metricColumn = visibleColumns.find((column) => column.key === metric.key)
        return `${metricColumn ? titleOf(metricColumn) : metric.key} ${metric.kind === 'avg' ? '均值' : '小计'} ${formatGroupMetric(value)}`
      })
      .filter((part): part is string => Boolean(part))
    return summaryParts.length > 0 ? summaryParts.join(' · ') : undefined
  }
  const serverGrouped = server && groupColumn && serverGroups !== undefined
  const tableGroups: TableGroup<R>[] | undefined = !cards && !editable && groupColumn
    ? serverGrouped && serverGroups
      ? serverGroups.map((group) => ({
          key: group.key,
          label: group.label ?? (group.key || '（空）'),
          rows: group.rows,
          summary: summarizeParts(group.rows, group.metrics),
          collapsed: collapsedGroups.includes(group.key),
          onToggle: () => toggleGroup(group.key),
        }))
      : sourceGroups.map((group) => ({
          key: group.key,
          label: group.label,
          rows: group.rows,
          summary: summarizeParts(group.rows),
          collapsed: collapsedGroups.includes(group.key),
          onToggle: () => toggleGroup(group.key),
        }))
    : undefined

  const toggleColumn = (key: string) => {
    setViewDisplay((value) => {
      const isHidden = value.hiddenColumns.includes(key)
      // 至少保留一列可见，避免整表空列
      if (!isHidden && columns.filter((column) => !value.hiddenColumns.includes(column.key)).length <= 1) return value
      return { ...value, hiddenColumns: toggleHidden(value.hiddenColumns, key) }
    })
  }
  const setColumnsVisible = (keys: string[], visible: boolean) => {
    setViewDisplay((value) => {
      if (visible) {
        const drop = new Set(keys)
        return { ...value, hiddenColumns: value.hiddenColumns.filter((key) => !drop.has(key)) }
      }
      const nextHidden = [...new Set([...value.hiddenColumns, ...keys])]
      if (columns.every((column) => nextHidden.includes(column.key))) return value
      return { ...value, hiddenColumns: nextHidden }
    })
  }
  // 多列固定：左右两侧可同时钉多列，单列在 左固定 → 右固定 → 取消 间循环，不影响其他固定列
  const cyclePin = (key: string) => {
    setViewDisplay((value) => {
      const current = value.pinnedColumns.start.includes(key) ? 'start' : value.pinnedColumns.end.includes(key) ? 'end' : null
      const next = current === null ? 'start' : current === 'start' ? 'end' : null
      const start = value.pinnedColumns.start.filter((item) => item !== key)
      const end = value.pinnedColumns.end.filter((item) => item !== key)
      if (next === 'start') start.push(key)
      if (next === 'end') end.push(key)
      return { ...value, pinnedColumns: { start, end } }
    })
  }
  const cycleWidth = (key: string) => {
    setViewDisplay((value) => {
      // 从当前实际生效的列宽档起算（未手调过时 = 列声明的预设），避免第一下点到同档没变化；点档会清掉拖拽 px
      const current = value.columnWidths[key] ?? columns.find((column) => column.key === key)?.colWidth
      const index = WIDTH_STEPS.findIndex((step) => (step?.preset ?? 'auto') === (current?.preset ?? 'auto'))
      return { ...value, columnWidths: { ...value.columnWidths, [key]: WIDTH_STEPS[index < 0 ? 1 : (index + 1) % WIDTH_STEPS.length] } }
    })
  }
  const resizeColumn = (key: string, width: number) => {
    setViewDisplay((value) => {
      const current = value.columnWidths[key] ?? columns.find((column) => column.key === key)?.colWidth
      const nextSpec: ColWidthSpec = current?.preset ? { preset: current.preset, px: Math.round(width) } : { px: Math.round(width) }
      return { ...value, columnWidths: { ...value.columnWidths, [key]: nextSpec } }
    })
  }
  const orderOf = (columnOrderValue: string[]): string[] => (columnOrderValue.length > 0
    ? [...columnOrderValue.filter((key) => defaultOrder.includes(key)), ...defaultOrder.filter((key) => !columnOrderValue.includes(key))]
    : defaultOrder)
  const moveColumn = (key: string, dir: 'up' | 'down') => {
    setViewDisplay((value) => ({ ...value, columnOrder: moveKey(orderOf(value.columnOrder), key, dir) }))
  }
  const moveColumnTo = (fromKey: string, toKey: string) => {
    setViewDisplay((value) => ({ ...value, columnOrder: moveKeyTo(orderOf(value.columnOrder), fromKey, toKey) }))
  }
  const viewSettingColumns: ViewSettingsColumn[] = orderedColumns.map((column, index) => ({
    key: column.key,
    title: titleOf(column),
    widthLabel: widthLabel(columnWidths[column.key] ?? column.colWidth),
    hidden: hiddenColumns.includes(column.key),
    pinned: pinnedSideOf(column.key),
    canMoveUp: index > 0,
    canMoveDown: index < orderedColumns.length - 1,
  }))

  // 当前快照 = 显示层 + 查询层（已生效筛选 + 多键排序 + 分组）；与当前视图基线任一项偏离即「已自定义」
  const currentViewState: TableViewState = { display: viewDisplay, query: { filters: applied, sort, groupBy } }
  // 未声明 views 时以初始空快照为基线：列宽/显隐/排序/分组改了也算已自定义，可一键恢复默认
  const normalizedBaseline: TableViewState = activeView
    ? { ...activeView.state, query: { ...activeView.state.query, filters: normalizeFilterValues(panelFields, activeView.state.query.filters) } }
    : { ...cloneTableViewState(initialViewState), query: { ...cloneTableViewState(initialViewState).query, filters: normalizeFilterValues(panelFields, initialViewState.query.filters) } }
  const customized = isTableViewCustomized(normalizedBaseline, currentViewState, defaultOrder)

  // 切换/恢复视图 = 原子载入该视图的完整快照（显示层 + 筛选 + 排序），清空未保存草稿
  const applyResolvedView = (target: ResolvedTableView<R> | undefined) => {
    if (!target) return
    const baseline = cloneTableViewState(target.state)
    const nextFilters = normalizeFilterValues(panelFields, baseline.query.filters)
    setViewId(target.id)
    setViewDisplay(baseline.display)
    setSort(baseline.query.sort)
    setGroupBy(baseline.query.groupBy)
    setCollapsedGroups([])
    if (!controlled) setFilterState(nextFilters)
    setDraft({})
    onFilterChange?.(nextFilters)
    setFilterOpen(false)
    setPage(1)
  }
  const applyView = (id: string) => applyResolvedView(resolvedViews.find((view) => view.id === id))
  // 面板「恢复默认」：有声明视图回该视图基线；没有声明视图回初始空快照（列宽/显隐/排序/分组/筛选全清）
  const applyDefaultView = () => {
    if (activeView) {
      applyResolvedView(activeView)
      return
    }
    const baseline = cloneTableViewState(initialViewState)
    const nextFilters = normalizeFilterValues(panelFields, baseline.query.filters)
    setViewDisplay(baseline.display)
    setSort(baseline.query.sort)
    setGroupBy(baseline.query.groupBy)
    setCollapsedGroups([])
    if (!controlled) setFilterState(nextFilters)
    setDraft({})
    onFilterChange?.(nextFilters)
    setFilterOpen(false)
    setPage(1)
  }

  // 用户视图偏好：本机缓存先渲染；配置了 viewPrefsAdapter 时远端为准，首次无云端记录则迁移本机已有视图。
  useEffect(() => {
    if (!views || views.length === 0 || !storageKey) return
    const seq = prefsSyncSeqRef.current + 1
    prefsSyncSeqRef.current = seq
    prefsDirtyRef.current = false
    prefsRemoteReadyRef.current = false
    let localPrefs: TableViewPrefs = { userViews: [] }
    try { localPrefs = parseViewPrefs(window.localStorage.getItem(storageKey)) } catch { /* 读不到用空偏好 */ }
    prefsRef.current = localPrefs
    setPrefs(localPrefs)
    const applyPrefsAndInitialView = (nextPrefs: TableViewPrefs) => {
      const nextResolved = resolveTableViews(views, nextPrefs.userViews)
      const targetId = pickInitialViewId(nextResolved, nextPrefs)
      applyResolvedView(nextResolved.find((view) => view.id === targetId) ?? nextResolved[0])
    }
    applyPrefsAndInitialView(localPrefs)
    const adapter = viewPrefsAdapterRef.current
    if (!adapter) {
      prefsRemoteReadyRef.current = true
      return
    }
    void (async () => {
      try {
        const remote = await adapter.load(storageKey)
        if (seq !== prefsSyncSeqRef.current) return
        if (remote != null) {
          if (prefsDirtyRef.current) return
          const normalized = normalizeViewPrefs(remote)
          prefsRef.current = normalized
          setPrefs(normalized)
          try { window.localStorage.setItem(storageKey, JSON.stringify(normalized)) } catch { /* 本机存储不可用时仍内存生效 */ }
          applyPrefsAndInitialView(normalized)
        } else if (!prefsDirtyRef.current && (localPrefs.userViews.length > 0 || Boolean(localPrefs.defaultId))) {
          // 云端首次无记录：把本机已有用户视图迁到账号下，后续设备即可读到
          await Promise.resolve(adapter.save(storageKey, localPrefs)).catch(() => { /* 失败保留本机，下次变更再试 */ })
        }
      } catch {
        // 加载失败不打断页面：保留本机偏好，后续编辑仍会尝试保存
      } finally {
        if (seq === prefsSyncSeqRef.current) {
          prefsRemoteReadyRef.current = true
          if (prefsDirtyRef.current) {
            void Promise.resolve(adapter.save(storageKey, prefsRef.current)).catch(() => { /* 本机已保存 */ })
          }
        }
      }
    })()
    // 只在持久化键变化时重载（views 声明随页面固定，adapter 走 ref 取最新）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey])

  /** 用户改视图偏好：先写本机缓存，再在同步就绪后写远端；加载中的编辑记脏，加载回来不覆盖并补写。 */
  const commitPrefs = (next: TableViewPrefs) => {
    const normalized = normalizeViewPrefs(next)
    prefsDirtyRef.current = true
    prefsRef.current = normalized
    setPrefs(normalized)
    try { if (storageKey) window.localStorage.setItem(storageKey, JSON.stringify(normalized)) } catch { /* 本机存储不可用时仍内存生效 */ }
    const adapter = viewPrefsAdapterRef.current
    if (adapter && storageKey && prefsRemoteReadyRef.current) {
      void Promise.resolve(adapter.save(storageKey, normalized)).catch(() => { /* 远端暂不可用：本机已保存，下次变更重试 */ })
    }
  }

  const openCreateView = () => {
    const base = `${activeView?.label ?? '我的视图'} 副本`
    setViewNameError('')
    setViewName(nextViewLabel(resolvedViews.map((view) => view.label), base))
    setViewEditor({ mode: 'create' })
  }
  const openRenameView = () => {
    if (!activeView || activeView.builtin) return
    setViewNameError('')
    setViewName(activeView.label)
    setViewEditor({ mode: 'rename', id: activeView.id })
  }
  const submitViewEditor = () => {
    if (!viewEditor) return
    const clean = trimViewLabel(viewName)
    if (!clean) {
      setViewNameError('请输入视图名称')
      return
    }
    if (viewEditor.mode === 'create') {
      const result = addUserView(prefsRef.current, {
        label: clean,
        state: currentViewState,
        takenLabels: resolvedViews.map((view) => view.label),
      })
      commitPrefs(result.prefs)
      setViewId(result.view.id)
      setDraft({})
      setFilterOpen(false)
      setPage(1)
    } else {
      const takenLabels = resolvedViews.filter((view) => view.id !== viewEditor.id).map((view) => view.label)
      commitPrefs(renameUserView(prefsRef.current, viewEditor.id, clean, { takenLabels }))
    }
    setViewEditor(null)
    setViewNameError('')
  }
  const deleteCurrentUserView = () => {
    if (!activeView || activeView.builtin) return
    const nextPrefs = removeUserView(prefsRef.current, activeView.id)
    commitPrefs(nextPrefs)
    const nextResolved = resolveTableViews(views, nextPrefs.userViews)
    const targetId = pickInitialViewId(nextResolved, nextPrefs)
    applyResolvedView(nextResolved.find((view) => view.id === targetId) ?? nextResolved[0])
  }
  const setDefaultCurrentView = () => {
    if (!activeView) return
    commitPrefs({ ...prefsRef.current, defaultId: activeView.id })
  }
  const effectiveDefaultId = prefs.defaultId && resolvedViews.some((view) => view.id === prefs.defaultId)
    ? prefs.defaultId
    : resolvedViews[0]?.id
  const viewMenuItems: MenuItem[] = activeView
    ? [
        ...(activeView.builtin ? [] : [{ id: 'rename', label: '重命名' }]),
        {
          id: 'default',
          label: '设为默认视图',
          checked: activeView.id === effectiveDefaultId,
          disabled: activeView.id === effectiveDefaultId,
        },
        ...(activeView.builtin ? [] : [{ id: 'delete', label: '删除视图', danger: true }]),
      ]
    : []

  // 服务端查询同步：facet 维度取已生效值；用签名串作依赖，避免受控对象每次渲染新身份导致重复回调
  const facetQuerySignature = facets && facets.length > 0 ? JSON.stringify(facets.map((facet) => [facet.key, applied[facet.key] ?? ''])) : ''
  const facetQuery = useMemo<Record<string, string>>(() => {
    const out: Record<string, string> = {}
    for (const facet of facets ?? []) {
      const value = applied[facet.key]
      if (typeof value === 'string' && value !== '') out[facet.key] = value
    }
    return out
  }, [facetQuerySignature])
  useEffect(() => {
    onQueryChange?.({ keyword: query, page: safePage, pageSize: pageSizeValue, sort, groupBy, facets: facetQuery, filters: applied, filterQuery })
  }, [query, safePage, pageSizeValue, sort, groupBy, facetQuerySignature, appliedSignature, filterQuerySignature, onQueryChange])

  const commitFilters = (next: FilterValues) => {
    const normalized = normalizeFilterValues(panelFields, next)
    if (!controlled) setFilterState(normalized)
    onFilterChange?.(normalized)
    setPage(1)
  }
  const changeSelection = (keys: string[]) => {
    setSelectedKeys(keys)
    setAllResultMark(null)
    setSelectAllError(null)
  }
  const handleLoadAllResults = () => {
    if (!loadResultKeys || selectingAll) return
    const seq = loadAllSeqRef.current + 1
    loadAllSeqRef.current = seq
    setSelectingAll(true)
    setSelectAllError(null)
    const request: ManagedTableQuery = {
      keyword: query,
      page: 1,
      pageSize: pageSizeValue,
      sort,
      groupBy,
      facets: facetQuery,
      filters: applied,
      filterQuery,
    }
    void Promise.resolve()
      .then(() => loadResultKeys(request))
      .then((keys) => {
        if (seq !== loadAllSeqRef.current) return
        setSelectedKeys((prev) => toggleKeys(prev, keys, true))
        setAllResultMark(keys.length)
      })
      .catch((cause: unknown) => {
        if (seq !== loadAllSeqRef.current) return
        setSelectAllError(cause instanceof Error ? cause.message : String(cause))
      })
      .finally(() => {
        if (seq === loadAllSeqRef.current) setSelectingAll(false)
      })
  }
  const onPanelChange = (next: FilterValues) => {
    if (filterMode === 'apply') setDraft(next)
    else commitFilters(next)
  }
  const onPanelOpenChange = (open: boolean) => {
    if (open && filterMode === 'apply') setDraft(applied)
    setFilterOpen(open)
  }
  const onPanelApply = () => {
    commitFilters(draft)
    setFilterOpen(false)
  }
  const onPanelReset = () => {
    setDraft({})
    commitFilters({})
    setFilterOpen(false)
  }
  const onRemoveFilter = (key: string) => {
    commitFilters(removeFilterFacet(panelFields, applied, key))
  }
  const onClearFilters = () => {
    setDraft({})
    commitFilters({})
  }

  const asyncExport = exportCsv?.async

  const downloadRows = (exportRows: readonly R[]) => {
    const csv = toCsvFromColumns(
      visibleColumns.map((column) => ({
        title: titleOf(column),
        value: (row: R) => {
          if (column.exportValue) return column.exportValue(row)
          const value = (row as Record<string, unknown>)[column.key]
          return typeof value === 'string' || typeof value === 'number' ? value : value == null ? '' : String(value)
        },
      })),
      exportRows,
    )
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = sanitizeExportFilename(exportCsv?.filename, 'export.csv')
    anchor.rel = 'noopener'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  const startExportRequest = async (request: TableExportRequest) => {
    if (!asyncExport) return
    setExportRequest(request)
    setExportError(null)
    setExportJob(null)
    setExportPending(true)
    setExportOpen(true)
    try {
      const job = normalizeExportJob(await asyncExport.submit(request))
      if (!job) throw new Error('导出任务响应格式不正确')
      setExportJob(job)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause)
      setExportError(message)
      setExportJob({ id: '__failed__', status: 'failed', error: message })
    } finally {
      setExportPending(false)
    }
  }

  const startAsyncExport = (scope: TableExportScope) => {
    if (!asyncExport) return
    const request = buildTableExportRequest({
      filename: exportCsv?.filename,
      scope,
      columns: visibleColumns.map((column) => ({ key: column.key, title: titleOf(column) })),
      keyword: query,
      filters: applied,
      filterQuery,
      sort,
      groupBy,
      ids: selectedKeys,
      page: safePage,
      pageSize: pageSizeValue,
      total: totalCount,
    })
    void startExportRequest(request)
  }

  useEffect(() => {
    if (!exportOpen || exportPending || !exportJob || !asyncExport || exportJob.id.startsWith('__') || isExportJobTerminal(exportJob)) return
    let alive = true
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const next = normalizeExportJob(await asyncExport.poll(exportJob.id))
          if (!next) throw new Error('导出任务响应格式不正确')
          if (alive) setExportJob((prev) => (prev && prev.id === next.id ? next : prev))
        } catch (cause) {
          if (!alive) return
          const message = cause instanceof Error ? cause.message : String(cause)
          setExportError(message)
          setExportJob((prev) => (prev ? { ...prev, status: 'failed', error: message } : prev))
        }
      })()
    }, asyncExport.pollIntervalMs ?? 1200)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [exportOpen, exportPending, exportJob, asyncExport])

  const cancelAsyncExport = () => {
    if (!asyncExport?.cancel || !exportJob || exportJob.id.startsWith('__') || isExportJobTerminal(exportJob)) return
    void asyncExport.cancel(exportJob.id).then(
      () => setExportJob((prev) => (prev ? { ...prev, status: 'canceled' } : prev)),
      (cause) => setExportError(cause instanceof Error ? cause.message : String(cause)),
    )
  }

  const retryAsyncExport = () => {
    if (exportRequest) void startExportRequest(exportRequest)
  }

  const downloadExportJob = () => {
    const url = exportJob?.downloadUrl
    if (!url) return
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = sanitizeExportFilename(exportJob?.filename ?? exportCsv?.filename, 'export.csv')
    anchor.rel = 'noopener'
    anchor.click()
  }

  const handleExportOpenChange = (open: boolean) => {
    if (open) {
      setExportOpen(true)
      return
    }
    setExportOpen(false)
    setExportPending(false)
    setExportJob(null)
    setExportError(null)
    setExportRequest(null)
  }

  // 导出入口：一份结果时直接导出；有多层口径（当前结果 / 当前页 / 选中）时收进下拉菜单
  const exportRowsPool: readonly R[] = server ? serverRows : sortedFiltered
  const exportChoices: Array<{ id: string; label: string; run: () => void }> = []
  if (exportCsv) {
    if (asyncExport) {
      exportChoices.push({ id: 'result', label: `导出全部结果（${totalCount} 条）`, run: () => startAsyncExport('result') })
      if (pageRows.length > 0 && pageRows.length !== totalCount) {
        exportChoices.push({ id: 'page', label: `导出当前页（${pageRows.length} 条）`, run: () => startAsyncExport('page') })
      }
      if (selectable && selectedKeys.length > 0) {
        exportChoices.push({ id: 'selected', label: `导出选中（${selectedKeys.length} 条）`, run: () => startAsyncExport('selected') })
      }
    } else if (server && !serverResultsComplete) {
      // 服务端还有未加载行：同步导出只能覆盖已加载的当前页，不能把“当前页”误标成“全部结果”
      exportChoices.push({ id: 'page', label: `导出当前页（${pageRows.length} 条）`, run: () => downloadRows(pageRows) })
      if (selectable && selectedKeys.length > 0) {
        const picked = pageRows.filter((row, index) => selectedKeys.includes(rowKey(row, index)))
        if (picked.length > 0 && picked.length === new Set(selectedKeys).size) {
          exportChoices.push({ id: 'selected', label: `导出选中（${picked.length} 条）`, run: () => downloadRows(picked) })
        }
      }
    } else {
      exportChoices.push({ id: 'result', label: `导出当前结果（${exportRowsPool.length} 条）`, run: () => downloadRows(exportRowsPool) })
      if (pageRows.length !== exportRowsPool.length) {
        exportChoices.push({ id: 'page', label: `导出当前页（${pageRows.length} 条）`, run: () => downloadRows(pageRows) })
      }
      if (selectable && selectedKeys.length > 0) {
        const picked = exportRowsPool.filter((row, index) => selectedKeys.includes(rowKey(row, index)))
        // 客户端同步导出必须能拿到每一行数据；服务端选中键含未加载行时只允许走异步导出（按 ids 取数）
        if (picked.length > 0 && picked.length === new Set(selectedKeys).size) {
          exportChoices.push({ id: 'selected', label: `导出选中（${picked.length} 条）`, run: () => downloadRows(picked) })
        }
      }
    }
  }

  const handleImportFile = (file: File) => {
    setImportError(null)
    void file.text().then(
      (text) => setImportPayload({ filename: file.name, matrix: parseCsv(text) }),
      (cause) => {
        setImportError(`读取文件失败：${cause instanceof Error ? cause.message : String(cause)}`)
        setImportPayload({ filename: file.name, matrix: [] })
      },
    )
  }

  const handleImportOpenChange = (open: boolean) => {
    if (!open && importing) return
    if (!open) {
      setImportPayload(null)
      setImportError(null)
      setImporting(false)
    }
  }

  const confirmImport = async (validRows: Record<string, unknown>[], plan: CsvImportPlan) => {
    if (!importCsv) return
    setImporting(true)
    setImportError(null)
    try {
      const result = await importCsv.onImport(validRows, plan)
      if (result && result.ok === false) {
        setImportError(result.error ?? '导入失败')
        return
      }
      setImportPayload(null)
      setImportError(null)
    } catch (cause) {
      setImportError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setImporting(false)
    }
  }

  const confirmImportRaw = async (matrix: string[][]) => {
    if (!onImportCsv) return
    setImporting(true)
    setImportError(null)
    try {
      await onImportCsv(matrix)
      setImportPayload(null)
      setImportError(null)
    } catch (cause) {
      setImportError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setImporting(false)
    }
  }
  const rowOpenable = Boolean(detail || onRowClick)
  const openRow = (row: R) => {
    if (detail) setActiveRow(row)
    else onRowClick?.(row)
  }
  // 行数较多时启用窗口化；默认 50 行起（20 行一页的普通表保持零额外开销）。
  // 窗口化按固定行高计算占位：存在多行截断列（lines: 2）的表格不启用，避免高度预算失真。
  const virtualize = !cards && !hasMultiLine && !editable && !groupBy && (virtual === true || (virtual === undefined ? pageRows.length > 50 : typeof virtual === 'object'))
  const virtualConfig = virtualize
    ? (typeof virtual === 'object' ? virtual : { rowHeight: compact ? 24 : 32, viewport: 512 })
    : undefined
  const navigationRows = tableGroups && !editable && !cards
    ? tableGroups.filter((group) => !group.collapsed).flatMap((group) => group.rows)
    : pageRows
  const rowNav = useTableRowNav<R>({
    rootRef,
    rows: navigationRows,
    rowKey,
    enabled: !cards && !editable,
    virtual: virtualConfig,
    onActivate: rowOpenable ? openRow : undefined,
    selectable,
    selectedKeys,
    onSelectionChange: changeSelection,
  })
  const emptyLabel = query.trim() ? '没有匹配的记录' : appliedCount > 0 ? '没有符合筛选条件的记录' : emptyText

  return (
    <div data-managed-table ref={rootRef} aria-busy={loading || undefined}>
      <Stack gap={3}>
        {views && views.length > 0 ? (
          <div className="hs-view-bar">
            <Tabs
              className="hs-view-bar-tabs"
              value={activeView?.id ?? viewId}
              items={resolvedViews.map((view) => ({ value: view.id, label: view.label }))}
              onValueChange={applyView}
            />
            <Stack direction="row" align="center" gap={1}>
              {customized ? (
                <>
                  <Text variant="caption" tone="tertiary">已自定义</Text>
                  <Button size="sm" variant="ghost" onClick={() => applyResolvedView(activeView)}>恢复视图默认</Button>
                </>
              ) : null}
              <Button size="sm" variant="ghost" aria-label="另存为视图" title="另存为视图" onClick={openCreateView}>
                <Icon name="plus" size="sm" tone="tertiary" />
                <span className="hs-toolbar-label">保存视图</span>
              </Button>
              {activeView ? (
                <Menu
                  trigger={
                    <Button size="sm" variant="ghost" iconOnly aria-label="管理当前视图" title="管理当前视图">
                      <Icon name="ellipsis" size="sm" tone="tertiary" />
                    </Button>
                  }
                  items={viewMenuItems}
                  onSelect={(id) => {
                    if (id === 'rename') openRenameView()
                    else if (id === 'default') setDefaultCurrentView()
                    else if (id === 'delete') deleteCurrentUserView()
                  }}
                />
              ) : null}
            </Stack>
          </div>
        ) : null}
        <Toolbar className="hs-managed-toolbar">
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setPage(1)
              onSearchChange?.(e.target.value)
            }}
            placeholder={searchPlaceholder}
            className="hs-table-search"
            prefix={<Icon name="search" size="sm" tone="tertiary" />}
            clearable
          />
          {primaryFilters}
          {panelFields.length > 0 ? (
            <FilterPanel
              fields={displayFields}
              value={filterMode === 'apply' ? draft : applied}
              onChange={onPanelChange}
              appliedCount={appliedCount}
              mode={filterMode}
              open={filterOpen}
              onOpenChange={onPanelOpenChange}
              onApply={onPanelApply}
              onReset={onPanelReset}
            />
          ) : null}
          <ToolbarSpacer />
          {viewOptions ? (
            <ToolbarGroup>
              <ViewSettingsPanel
                columns={viewSettingColumns}
                compact={compact}
                onCompactChange={(next) => setViewDisplay((value) => ({ ...value, density: next ? 'compact' : 'comfortable' }))}
                sortRules={sortRulesForPanel}
                onAddSort={addSortRule}
                onToggleSortDir={changeSortDir}
                onMoveSort={shiftSortRule}
                onRemoveSort={dropSortRule}
                groupBy={groupBy}
                onGroupByChange={changeGroupBy}
                onToggleColumn={toggleColumn}
                onSetVisible={setColumnsVisible}
                onShowAll={() => setViewDisplay((value) => ({ ...value, hiddenColumns: [] }))}
                onMoveColumn={moveColumn}
                onMoveColumnTo={moveColumnTo}
                onCyclePin={cyclePin}
                onCycleWidth={cycleWidth}
                onReset={applyDefaultView}
                customized={customized}
                open={viewSettingsOpen}
                onOpenChange={setViewSettingsOpen}
              />
            </ToolbarGroup>
          ) : null}
          {importCsv || onImportCsv || exportCsv ? (
            <>
              {viewOptions ? <ToolbarSeparator /> : null}
              <ToolbarGroup>
                {importCsv || onImportCsv ? (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()}>导入</Button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept=".csv,text/csv"
                      className="hs-file-input"
                      onChange={(event) => {
                        const file = event.target.files?.[0]
                        if (file) handleImportFile(file)
                        event.target.value = ''
                      }}
                    />
                  </>
                ) : null}
                {exportCsv ? (
                  exportChoices.length > 1 ? (
                    <Menu
                      trigger={
                        <Button size="sm" variant="ghost" aria-label="导出 CSV">
                          <Icon name="download" size="sm" tone="tertiary" />
                          <span className="hs-toolbar-label">导出</span>
                        </Button>
                      }
                      items={exportChoices.map((choice) => ({ id: choice.id, label: choice.label }))}
                      onSelect={(id) => exportChoices.find((choice) => choice.id === id)?.run()}
                    />
                  ) : (
                    <Button size="sm" variant="ghost" aria-label="导出 CSV" onClick={() => exportChoices[0]?.run()}>
                      <Icon name="download" size="sm" tone="tertiary" />
                      <span className="hs-toolbar-label">导出</span>
                    </Button>
                  )
                ) : null}
              </ToolbarGroup>
            </>
          ) : null}
          {actions ? (
            <>
              {viewOptions || importCsv || onImportCsv || exportCsv ? <ToolbarSeparator /> : null}
              <ToolbarGroup>{actions}</ToolbarGroup>
            </>
          ) : null}
        </Toolbar>

        <FacetBar facets={facetViews} onRemove={onRemoveFilter} onClearAll={onClearFilters} />

        {loading ? (
          <ManagedTableSkeleton columnCount={visibleColumns.length} selectable={selectable} compact={compact} />
        ) : error ? (
          <div role="alert">
            <Empty
              title="加载失败"
              description={error}
              action={onRetry ? <Button size="sm" variant="secondary" onClick={onRetry}>重试</Button> : undefined}
            />
          </div>
        ) : cards ? (
          pageRows.length > 0 ? (
            <div className="hs-managed-cards">
              {pageRows.map((row, index) => {
                const key = rowKey(row, index)
                return (
                  <Surface
                    key={key}
                    variant="raised"
                    padding="md"
                    radius="lg"
                    interactive={rowOpenable}
                    onClick={rowOpenable ? () => openRow(row) : undefined}
                    className="hs-managed-card"
                  >
                    <Stack gap={2}>
                      <Stack direction="row" align="start" justify="between" gap={2} wrap>
                        <Stack gap={1}>
                          <Text weight={600}>{card!.title(row)}</Text>
                          {card!.subtitle ? <Text variant="caption" tone="tertiary">{card!.subtitle(row)}</Text> : null}
                        </Stack>
                        {card!.badges ? <span>{card!.badges(row)}</span> : null}
                      </Stack>
                      {card!.fields && card!.fields.length > 0 ? (
                        <Stack gap={1}>
                          {card!.fields.map((field, i) => (
                            <Stack key={i} direction="row" gap={2} align="start">
                              {field.label ? <Text variant="caption" tone="tertiary" className="hs-card-field-label">{field.label}</Text> : null}
                              <Text variant="caption" className="hs-card-field-value">{field.render(row)}</Text>
                            </Stack>
                          ))}
                        </Stack>
                      ) : null}
                      {card!.actions ? (
                        <Stack direction="row" justify="end" gap={2} wrap>
                          {card!.actions(row)}
                        </Stack>
                      ) : null}
                    </Stack>
                  </Surface>
                )
              })}
            </div>
          ) : (
            <Empty title={emptyLabel} />
          )
        ) : (
          <>
            {selectable && selectedKeys.length > 0 ? (
              <div className="hs-selection-bar" role="region" aria-label="批量操作">
                <Stack direction="row" justify="between" align="center" gap={2} className="hs-selection-bar-inner">
                  <Stack direction="row" gap={2} align="center" wrap className="hs-selection-bar-info">
                    <Text variant="caption" tone="tertiary" aria-live="polite">已选 {selectedKeys.length} 项（跨页保留）</Text>
                    {canLoadAllResult ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={selectingAll}
                        title={typeof total === 'number' ? `按当前条件选择全部 ${total} 条结果（含未加载页）` : '按当前条件选择全部结果（含未加载页）'}
                        onClick={handleLoadAllResults}
                      >
                        {typeof total === 'number' ? `选择全部 ${total} 条结果` : '选择全部结果'}
                      </Button>
                    ) : canSelectAllResult ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        title={`选择当前筛选结果的全部 ${resultKeys.length} 条（含其他页）`}
                        onClick={() => {
                          setSelectedKeys((prev) => toggleKeys(prev, resultKeys, true))
                          setSelectAllError(null)
                        }}
                      >
                        选择全部 {resultKeys.length} 条结果
                      </Button>
                    ) : allResultMarked ? (
                      <Text variant="caption" tone="tertiary">已选全部 {allResultCount} 条结果</Text>
                    ) : null}
                    {selectAllError ? <Text variant="caption" tone="danger" role="alert">{selectAllError}</Text> : null}
                    <Button size="sm" variant="ghost" onClick={() => changeSelection([])}>清空选择</Button>
                  </Stack>
                  {batchActions ? <div className="hs-selection-bar-actions">{batchActions(selectedKeys)}</div> : null}
                </Stack>
              </div>
            ) : null}
            {(() => {
              const tableCore = {
                columns: visibleColumns,
                rows: pageRows,
                density: compact ? 'compact' as const : 'comfortable' as const,
                rowKey,
                sort,
                onSortChange: setSort,
                groups: tableGroups,
                onRowClick: rowOpenable ? openRow : undefined,
                rowProps: editable ? undefined : rowNav.rowProps,
                selectLabel: (row: R, index: number) => `选择第 ${index + 1} 行${typeof row === 'object' && row && 'name' in row ? `：${String((row as { name?: unknown }).name)}` : ''}`,
                // 客户端已在分页前排好多键顺序，服务端模式由调用方排序；Table 一律不再二次排序
                manualSort: true,
                selectable,
                selectedKeys,
                onSelectionChange: changeSelection,
                empty: query.trim() || appliedCount > 0 ? undefined : empty,
                emptyText: emptyLabel,
                virtual: virtualConfig,
                minWidth,
                maxHeight: virtualize ? 'calc(var(--hs-s-space-page-wide) * 16)' : undefined,
                footer: quickCreate ? <QuickCreateRow spec={quickCreate} /> : undefined,
                rowStatus,
                onColumnResize: resizeColumn,
              }
              return editable
                ? <EditableTable {...tableCore} scenario="quick-edit" onCellCommit={onCellCommit} />
                : <Table {...tableCore} />
            })()}
          </>
        )}

        <Stack direction="row" justify="between" align="center" gap={2} wrap className="hs-managed-footer">
          <Stack direction="row" align="center" gap={2} wrap>
            <Text variant="caption" tone="tertiary">
              {loadMore
                ? (typeof total === 'number' ? `已加载 ${serverRows.length}/${total} 条` : `已加载 ${serverRows.length} 条`)
                : `共 ${totalCount} 条 · 第 ${safePage}/${pageCount} 页`}
            </Text>
            {pageSizeChoices.length > 1 ? (
              <Select
                className="hs-managed-page-size"
                items={pageSizeChoices.map((size) => ({ label: `${size} 条/页`, value: String(size) }))}
                value={String(pageSizeValue)}
                onValueChange={(value) => {
                  const next = Number(value)
                  if (!Number.isFinite(next) || next <= 0) return
                  setPageSizeValue(next)
                  setPage(1)
                }}
              />
            ) : null}
          </Stack>
          {loadMore ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={!loadMore.hasMore || loadMore.loading}
              loading={loadMore.loading}
              onClick={loadMore.onLoadMore}
            >
              {loadMore.hasMore ? '加载更多' : '已全部加载'}
            </Button>
          ) : (
            <Pagination count={totalCount} pageSize={pageSizeValue} page={safePage} onPageChange={setPage} />
          )}
        </Stack>
      </Stack>

      {detail && activeRow ? (
        <Suspense fallback={null}>
          <Sheet
            open
            onOpenChange={(open) => {
              if (!open) setActiveRow(null)
            }}
            title={detail.title(activeRow)}
            footer={detail.actions ? detail.actions(activeRow, () => setActiveRow(null)) : undefined}
          >
            <Stack gap={2}>
              {detail.subtitle ? <Text variant="caption" tone="tertiary">{detail.subtitle(activeRow)}</Text> : null}
              {detail.fields?.map((field, i) => (
                <Stack key={i} direction="row" gap={2} align="start">
                  {field.label ? <Text variant="caption" tone="tertiary" className="hs-card-field-label">{field.label}</Text> : null}
                  <Text variant="caption" className="hs-card-field-value">{field.render(activeRow)}</Text>
                </Stack>
              ))}
              {detail.sections?.map((section, i) => (
                <div key={i} className="hs-detail-section">
                  <Text variant="caption" weight={600}>{section.title}</Text>
                  {section.content(activeRow)}
                </div>
              ))}
              {(() => {
                const child = detail.childTable?.(activeRow) ?? null
                if (!child) return null
                return (
                  <div className="hs-detail-section">
                    {child.title ? <Text variant="caption" weight={600}>{child.title}</Text> : null}
                    {child.rows.length > 0 ? (
                      <Table
                        columns={child.columns}
                        rows={child.rows}
                        rowKey={child.rowKey}
                        emptyText={child.emptyText ?? '暂无记录'}
                      />
                    ) : (
                      <Text variant="caption" tone="tertiary">{child.emptyText ?? '暂无记录'}</Text>
                    )}
                  </div>
                )
              })()}
            </Stack>
          </Sheet>
        </Suspense>
      ) : null}

      {viewEditor ? (
        <Suspense fallback={null}>
          <FormDialog
            open
            onOpenChange={(open) => {
              if (!open) {
                setViewEditor(null)
                setViewNameError('')
              }
            }}
            title={viewEditor.mode === 'rename' ? '重命名视图' : '另存为视图'}
            description={viewEditor.mode === 'rename' ? '只改名称，不改当前配置。' : '保存当前显示、筛选与排序，作为可切换的视图。'}
            submitText={viewEditor.mode === 'rename' ? '重命名' : '保存视图'}
            size="sm"
            error={viewNameError || undefined}
            onSubmit={submitViewEditor}
          >
            <Stack gap={1}>
              <Text variant="caption" tone="tertiary">视图名称</Text>
              <Input
                value={viewName}
                onChange={(event) => {
                  setViewName(event.target.value)
                  if (viewNameError) setViewNameError('')
                }}
                placeholder="例如：本周待办"
                invalid={Boolean(viewNameError)}
                maxLength={24}
              />
            </Stack>
          </FormDialog>
        </Suspense>
      ) : null}

      {importPayload ? (
        <Suspense fallback={null}>
          <ImportCsvDialog
            open
            filename={importPayload.filename}
            matrix={importPayload.matrix}
            spec={importCsv}
            importing={importing}
            error={importError}
            onOpenChange={handleImportOpenChange}
            onConfirm={confirmImport}
            onImportRaw={!importCsv ? confirmImportRaw : undefined}
          />
        </Suspense>
      ) : null}

      {exportOpen ? (
        <Suspense fallback={null}>
          <ExportJobDialog
            open
            job={exportJob}
            pending={exportPending}
            error={exportError}
            onOpenChange={handleExportOpenChange}
            onCancel={asyncExport?.cancel ? cancelAsyncExport : undefined}
            onRetry={retryAsyncExport}
            onDownload={downloadExportJob}
          />
        </Suspense>
      ) : null}
    </div>
  )
}
