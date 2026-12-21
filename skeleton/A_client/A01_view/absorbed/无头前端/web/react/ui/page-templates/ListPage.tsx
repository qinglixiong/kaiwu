/**
 * ListPage：列表页模板。页头/动作 + 摘要 + ManagedTable。
 * 页面只声明 ListDefinition；表壳、分页、搜索、卡片、详情不重写。
 */

import type { ReactNode } from 'react'
import { Stack } from '../components/Stack.tsx'
import { ManagedTable, type FilterField, type FilterMode, type FilterValues, type ListDefinition, type ManagedTableQuery, type ManagedTableServerGroup } from '../recipes/ManagedTable.tsx'
import { PageShell } from '../recipes/PageShell.tsx'

export interface ListPageProps<R> extends ListDefinition<R> {
  title: ReactNode
  description?: ReactNode
  /** 页头右侧动作（如项目选择器），不是表壳工具栏 */
  headerActions?: ReactNode
  /** 标题与表壳之间的摘要（统计卡、提示等） */
  summary?: ReactNode
  rows: readonly R[]
  rowKey: (row: R, index: number) => string
  actions?: ReactNode
  /**
   * 表筛选：不收任意插槽（防止往工具栏塞控件撑坏固定结构）。
   * primaryFilters 外显 ≤2 个高频维度；其余一律声明 filterFields 收进「筛选」面板。
   */
  primaryFilters?: ReactNode
  filterFields?: readonly FilterField<R>[]
  filterValues?: FilterValues
  filterMode?: FilterMode
  onFilterChange?: (values: FilterValues) => void
  /** 搜索词变化回调：页面可拿去服务端全量检索 */
  onSearchChange?: (keyword: string) => void
  /** 服务端模式：当前页总数与查询变化回调（分页/排序/分组/筛选统一下发） */
  total?: number
  onQueryChange?: (query: ManagedTableQuery) => void
  /** 服务端分组结果与游标追加加载 */
  serverGroups?: readonly ManagedTableServerGroup<R>[]
  loadMore?: { hasMore: boolean; loading?: boolean; onLoadMore: () => void }
  /** 服务端未加载全量时按当前条件取回全部结果 id（用于“选择全部结果”） */
  loadResultKeys?: (query: ManagedTableQuery) => Promise<readonly string[]>
  selectable?: boolean
  batchActions?: (keys: string[]) => ReactNode
  /** 加载/读取错误/重试：透传 ManagedTable 的统一状态位 */
  loading?: boolean
  error?: ReactNode
  onRetry?: () => void
  selectionResetKey?: string
  className?: string
  /** 标题语义层级；嵌在预览/面板中可降到 h2。 */
  headingLevel?: 1 | 2 | 3
}

export function ListPage<R>({
  title,
  description,
  headerActions,
  summary,
  rows,
  rowKey,
  actions,
  primaryFilters,
  filterFields,
  filterValues,
  filterMode,
  onFilterChange,
  onSearchChange,
  total,
  onQueryChange,
  serverGroups,
  loadMore,
  loadResultKeys,
  selectable,
  batchActions,
  loading,
  error,
  onRetry,
  selectionResetKey,
  className,
  headingLevel,
  ...list
}: ListPageProps<R>) {
  return (
    <PageShell title={title} description={description} actions={headerActions} className={className} headingLevel={headingLevel}>
      <Stack gap={3} className="hs-listpage-skeleton">
        {summary}
        <ManagedTable
          {...list}
          rows={rows}
          rowKey={rowKey}
          actions={actions}
          primaryFilters={primaryFilters}
          filterFields={filterFields}
          filterValues={filterValues}
          filterMode={filterMode}
          onFilterChange={onFilterChange}
          onSearchChange={onSearchChange}
          total={total}
          onQueryChange={onQueryChange}
          serverGroups={serverGroups}
          loadMore={loadMore}
          loadResultKeys={loadResultKeys}
          selectable={selectable}
          batchActions={batchActions}
          loading={loading}
          error={error}
          onRetry={onRetry}
          selectionResetKey={selectionResetKey}
        />
      </Stack>
    </PageShell>
  )
}
