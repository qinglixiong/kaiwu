/**
 * 我们的 Table：
 *   - 结构：固定视口宽的外框（不参与横滚）→ 表头带 + 数据区 + 表尾。
 *     表头带与数据区是两张同列宽的 table，scrollLeft 双向同步；数据区是唯一滚动容器（横 + 纵）；
 *     表尾不随横滚。容器比 minWidth 窄时，只有数据区在表内横向滚动，外框始终等于视口/父容器宽。
 *   - 列宽：只声明语义档（colWidth: ColWidthSpec——预设档 / fit 量宽 / elastic 弹性），不写百分比；
 *     未声明宽度的列天然吸收剩余宽，全部有宽时自动补一个不可见的弹性虚数列，保证业务列原宽不被拉长。
 *   - 行为：原生 table/thead/tbody 语义；排序钮是原生 button。
 *   - 单行规则：一行一条数据，行高恒定；超长内容省略号，仅在真正被截断时悬停/聚焦弹层看全文；
 *     需要两行摘要的列显式声明 lines: 2（clamp-2，同样带浮层）。表格不提供无上限自动换行。
 *   - 虚拟化：行窗口化——只渲染视口±overscan 行，上下用占位行撑高（纯计算，无库）；仅全单行时启用。
 *   - 固定列：pinned: 'start' | 'end'，左右可多列（按列顺序测量粘滞偏移）；数据横向滚动时保持可见。
 *   - 纯展示内核：本组件不含任何编辑逻辑；格内编辑由配方 EditableTable 通过 columns.render 与 cellProps 插槽叠加，
 *     展示型页面零成本，录入型页面显式引入（场景契约见 kernel/domain/table-scenario.ts）。
 *   - 行状态：rowStatus 给 saving / saved / error 时行首出状态点；值状态 non-standard 出警示标记。
 *   - 长相 → 当前 ui-spec；行 hover/选中色归 state.css。
 */

import type { ComponentProps, CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useUiSpec } from '../spec-context.tsx'
import { normalizeSort, rangeSelection, sortRows, toggleKeys, toggleSort, windowRows, type SortInput, type SortState } from '../../../../../kernel/domain/table-model.ts'
import { COL_DRAG_MIN_PX, autofitWidth, colWidthCss, type ColWidthSpec } from '../../../../../kernel/domain/col-width.ts'
import type { CellEditSpec } from '../../../../../kernel/domain/cell-spec.ts'
import { useCellTip } from '../hooks/useCellTip.ts'
import { useScrollOverflow } from '../hooks/useScrollOverflow.ts'
import { useFitColumns } from '../hooks/useFitColumns.ts'
import '../state.css'

export type { SortInput, SortState }

export interface TableGroup<R> {
  key: string
  label: ReactNode
  rows: readonly R[]
  /** 组头小计/汇总摘要（可选，纯文本或节点） */
  summary?: ReactNode
  collapsed?: boolean
  onToggle?: () => void
}

/** 固定列位置：start=左固定，end=右固定；左右均可多列，按列顺序依次粘滞 */
export type TableColumnPin = 'start' | 'end'
export type RowStatus = 'saving' | 'saved' | 'error'
export type CellValueState = 'standard' | 'non-standard'

export interface TableColumn<R = Record<string, unknown>> {
  key: string
  title: ReactNode
  sortable?: boolean
  align?: 'left' | 'center' | 'right'
  /** 语义列宽档（推荐）：预设档 / fit / elastic */
  colWidth?: ColWidthSpec
  /** 原始 CSS 宽度（兼容旧声明；新列一律走 colWidth） */
  width?: string
  render?: (row: R, index: number) => ReactNode
  /** 自定义排序值（不提供则取 row[key]） */
  sortValue?: (row: R) => string | number | null | undefined
  /** 分组小计口径：sum 求和 / avg 平均（仅分组开启时展示） */
  aggregate?: 'sum' | 'avg'
  /** 小计取值器（缺省按 row[key] 转数值） */
  aggregateValue?: (row: R) => number | null | undefined
  /** CSV 导出值（不提供则取 row[key]；纯展示列应显式给） */
  exportValue?: (row: R) => string | number | null | undefined
  /** 次要列：弱化字色 */
  muted?: boolean
  /** 数值列：等宽数字（tabular-nums），对齐由 align 控制 */
  mono?: boolean
  /**
   * 单元格最多行数：默认 1——单行省略 + 截断浮层；2 = 两行截断（clamp-2）+ 截断浮层。
   * 只有确需两行摘要的列才写 2；不提供无上限自动换行。
   */
  lines?: 1 | 2
  /** 窄屏隐藏（次要列） */
  optional?: boolean
  /** 固定列：start=左固定，end=右固定；左右均可多列，按列顺序依次粘滞 */
  pinned?: TableColumnPin
  /** 编辑规格：由编辑层（EditableTable / ManagedTable）消费；纯展示 Table 忽略此字段 */
  edit?: CellEditSpec<R>
  /** 值状态：返回 non-standard 时单元格出警示标记（不阻止展示） */
  valueState?: (row: R) => CellValueState | undefined
  /** 表头级联筛选/列级筛选触发（可选，工具条筛选为主） */
  headerFilter?: ReactNode
}

export interface TableProps<R = Record<string, unknown>> {
  columns: readonly TableColumn<R>[]
  rows: readonly R[]
  rowKey: (row: R, index: number) => string
  sort?: SortInput
  onSortChange?: (sort: SortState) => void
  /** 非受控初始排序（旧单规则/新多键数组均兼容） */
  defaultSort?: SortInput
  /** 分组行：提供后由表按组渲染（组头可折叠/显示小计）；此时 rows 不参与组内展示 */
  groups?: readonly TableGroup<R>[]
  selectedKeys?: readonly string[]
  /** 勾选列；受控 selectedKeys + onSelectionChange */
  selectable?: boolean
  onSelectionChange?: (keys: string[]) => void
  /** 行勾选框可访问名（缺省「选择第 N 行」）；表壳可传入业务行标题 */
  selectLabel?: (row: R, index: number) => string
  onRowClick?: (row: R) => void
  /** 行级原生属性（键盘激活等）；由配方注入，基础件不内联键盘逻辑 */
  rowProps?: (row: R, index: number) => PropsOfRow
  /** 开启行窗口化：给固定行高与视口高（令牌 calc 字符串）；存在多行截断列时自动不启用 */
  virtual?: { rowHeight: number; viewport: number }
  empty?: ReactNode
  emptyText?: string
  maxHeight?: string
  /** 数据区最小宽（px 或 CSS 长度）：父容器更窄时仅数据区横向滚动，不挤压列；缺省走令牌 --hs-c-table-min-width */
  minWidth?: number | string
  footer?: ReactNode
  className?: string
  /** 表格密度：紧凑只收紧行高/单元格内边距，不改控件档 */
  density?: 'comfortable' | 'compact'
  /** 服务端模式：不再本地排序 */
  manualSort?: boolean
  /** 自动补尾部弹性虚数列（全部列都有显式宽时吸收剩余空间）；缺省开启 */
  elastic?: boolean
  /** 行级状态点：saving 转圈 / saved 绿点 / error 红点；提供时行首出状态列 */
  rowStatus?: (row: R) => RowStatus | undefined
  /**
   * 单元格 DOM 插槽（与 rowProps 对称）：配方用它注入 roving tabindex / 事件 / 状态类名，不把交互语义写进基础件。
   * 返回对象里的 className 会与单元格类名合并；其余属性展开到 td。
   */
  cellProps?: (row: R, column: TableColumn<R>, rowIndex: number, colIndex: number) => ComponentProps<'td'> | undefined
  /** 表头列宽拖拽回调（像素宽；提供后在列右缘出拖拽把手，键盘替代路径在视图设置的宽度档） */
  onColumnResize?: (key: string, width: number) => void
}

type PropsOfRow = ComponentProps<'tr'>

function pinClass(pin: TableColumnPin | undefined): string[] {
  if (pin === 'start') return ['is-pinned', 'is-pinned-start']
  if (pin === 'end') return ['is-pinned', 'is-pinned-end']
  return []
}

export function Table<R>({ columns, rows, rowKey, sort, onSortChange, defaultSort, groups, selectedKeys, selectable, onSelectionChange, selectLabel, onRowClick, rowProps, cellProps, virtual, empty, emptyText, maxHeight, minWidth, footer, className, density = 'comfortable', manualSort = false, elastic = true, rowStatus, onColumnResize }: TableProps<R>) {
  const spec = useUiSpec('table')
  const rootRef = useRef<HTMLDivElement>(null)
  const headRef = useRef<HTMLDivElement>(null)
  const bodyScrollRef = useRef<HTMLDivElement>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [innerSort, setInnerSort] = useState<SortState>(() => normalizeSort(defaultSort))
  const effective = normalizeSort(sort !== undefined ? sort : innerSort)
  const hasMultiLine = columns.some((c) => (c.lines ?? 1) > 1)
  const hasPinStart = columns.some((c) => c.pinned === 'start')
  const sorted = useMemo(() => {
    if (manualSort || groups) return [...rows]
    const accessor = (row: R, key: string) => {
      const col = columns.find((c) => c.key === key)
      return col?.sortValue ? col.sortValue(row) : (row as Record<string, unknown>)[key]
    }
    return sortRows(rows, effective, accessor)
  }, [rows, effective, columns, manualSort, groups])
  const allPageRows = groups ? groups.flatMap((group) => [...group.rows]) : sorted
  const win = virtual && !hasMultiLine && !groups ? windowRows(sorted.length, virtual.rowHeight, scrollTop, virtual.viewport, spec.virtualization.overscan) : null
  const visible = win ? sorted.slice(win.start, win.end) : sorted
  const pageKeys = allPageRows.map((row, i) => rowKey(row, i))
  const selectedSet = new Set(selectedKeys ?? [])
  const selectedOnPage = pageKeys.filter((key) => selectedSet.has(key)).length
  const allSelected = pageKeys.length > 0 && selectedOnPage === pageKeys.length
  const someSelected = selectedOnPage > 0 && selectedOnPage < pageKeys.length
  const selectAnchorRef = useRef<string | null>(null)
  const hasStatus = Boolean(rowStatus)
  const hasOwnElastic = columns.some((c) => c.colWidth?.preset === 'elastic' || (!c.colWidth && !c.width))
  const hasSpacer = elastic && !hasOwnElastic && columns.length > 0
  const colSpan = columns.length + (selectable ? 1 : 0) + (hasStatus ? 1 : 0) + (hasSpacer ? 1 : 0)
  const isEmpty = groups ? groups.length === 0 || groups.every((group) => group.rows.length === 0) : sorted.length === 0

  const { overflow, gutter } = useScrollOverflow(bodyScrollRef, [columns, sorted.length, density, minWidth, maxHeight, virtual])
  const tipApi = useCellTip(rootRef, [columns, visible, density])
  const { tip, tipRef, hideTip } = tipApi
  const fitWidths = useFitColumns(rootRef, columns, [columns, visible, density])
  const [pinOffsets, setPinOffsets] = useState<Record<string, { side: TableColumnPin; offset: number }>>({})
  const pinSignature = columns.map((column) => `${column.key}:${column.pinned ?? ''}`).join('|')
  const widthSignature = columns.map((column) => `${column.key}:${column.colWidth?.px ?? ''}:${column.colWidth?.preset ?? ''}:${column.width ?? ''}`).join('|')
  const resizeRef = useRef<{ key: string; startX: number; startW: number } | null>(null)

  // 多列固定：按当前渲染的列序实测表头列宽，依次算左/右粘滞偏移；列宽、固定关系或容器宽度变化时重算
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const measure = () => {
      if (!root.isConnected) return
      const head = root.querySelector('.hs-table-head')
      if (!head) return
      const widths = new Map<string, number>()
      head.querySelectorAll<HTMLElement>('[data-col-key]').forEach((cell) => {
        if (cell.dataset.colKey) widths.set(cell.dataset.colKey, cell.getBoundingClientRect().width)
      })
      const selectW = selectable ? (head.querySelector<HTMLElement>('.hs-table-select-cell')?.getBoundingClientRect().width ?? 0) : 0
      const next: Record<string, { side: TableColumnPin; offset: number }> = {}
      let start = selectW
      for (const column of columns) {
        if (column.pinned !== 'start') continue
        next[column.key] = { side: 'start', offset: Math.round(start) }
        start += widths.get(column.key) ?? 0
      }
      let end = 0
      for (let index = columns.length - 1; index >= 0; index -= 1) {
        const column = columns[index]
        if (column.pinned !== 'end') continue
        next[column.key] = { side: 'end', offset: Math.round(end) }
        end += widths.get(column.key) ?? 0
      }
      setPinOffsets((prev) => {
        const prevKeys = Object.keys(prev)
        const nextKeys = Object.keys(next)
        if (prevKeys.length === nextKeys.length && nextKeys.every((key) => prev[key]?.side === next[key].side && prev[key]?.offset === next[key].offset)) return prev
        return next
      })
    }
    measure()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    ro?.observe(root)
    return () => ro?.disconnect()
    // 只看影响列序/固定关系/列宽签名的变化；columns 引用随渲染变化，不直接入依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinSignature, widthSignature, selectable, fitWidths])

  const beginResize = (event: ReactPointerEvent<HTMLElement>, key: string) => {
    if (!onColumnResize) return
    const cell = event.currentTarget.parentElement
    if (!cell) return
    resizeRef.current = { key, startX: event.clientX, startW: cell.getBoundingClientRect().width }
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId)
    } catch {
      // 指针已释放或非活跃指针（如合成事件）时忽略，move/up 仍按坐标计算
    }
  }
  const moveResize = (event: ReactPointerEvent<HTMLElement>) => {
    const active = resizeRef.current
    if (!active || !onColumnResize) return
    onColumnResize(active.key, Math.max(COL_DRAG_MIN_PX, Math.round(active.startW + event.clientX - active.startX)))
  }
  const endResize = (event: ReactPointerEvent<HTMLElement>) => {
    if (!resizeRef.current) return
    resizeRef.current = null
    try {
      event.currentTarget.releasePointerCapture?.(event.pointerId)
    } catch {
      // 捕获已由浏览器释放时忽略
    }
  }
  const autofitColumn = (key: string) => {
    if (!onColumnResize) return
    const root = rootRef.current
    if (!root) return
    const cells = Array.from(root.querySelectorAll<HTMLElement>('[data-col-key]')).filter((el) => el.dataset.colKey === key)
    if (cells.length === 0) return
    let widest = 0
    for (const cell of cells) {
      cell.querySelectorAll<HTMLElement>('.hs-table-cell-inner, .hs-table-head-inner').forEach((inner) => {
        widest = Math.max(widest, inner.scrollWidth)
      })
    }
    if (widest <= 0) return
    const computed = getComputedStyle(cells[0])
    const padding = (parseFloat(computed.paddingLeft) || 0) + (parseFloat(computed.paddingRight) || 0)
    onColumnResize(key, autofitWidth(widest, padding))
  }

  const syncHeadFromBody = () => {
    const body = bodyScrollRef.current
    const head = headRef.current
    if (body && head && head.scrollLeft !== body.scrollLeft) head.scrollLeft = body.scrollLeft
  }
  const syncBodyFromHead = () => {
    const body = bodyScrollRef.current
    const head = headRef.current
    if (body && head && body.scrollLeft !== head.scrollLeft) body.scrollLeft = head.scrollLeft
  }

  const cycle = (key: string, multi = false) => {
    const next = toggleSort(effective, key, multi)
    if (onSortChange) onSortChange(next)
    else setInnerSort(next)
  }

  const colStyle = (c: TableColumn<R>): CSSProperties | undefined => {
    const fitted = fitWidths[c.key]
    const value = fitted !== undefined ? `${fitted}px` : (colWidthCss(c.colWidth) ?? c.width)
    const pin = pinOffsets[c.key]
    const pinStyle = pin?.side === 'start' ? { left: `${pin.offset}px` } : pin?.side === 'end' ? { right: `${pin.offset}px` } : {}
    if (!value && Object.keys(pinStyle).length === 0) return undefined
    return { ...(value ? { '--hs-c-shell-col-width': value } : {}), ...pinStyle } as CSSProperties
  }

  const rootStyle: CSSProperties = {
    ...(maxHeight ? { '--hs-c-table-max-height': maxHeight } : {}),
    ...(minWidth !== undefined ? { '--hs-c-table-min-width': typeof minWidth === 'number' ? `${minWidth}px` : minWidth } : {}),
    ...(gutter > 0 ? { '--hs-c-table-gutter': `${gutter}px` } : {}),
  } as CSSProperties

  const renderDataRow = (row: R, idx: number) => {
    const k = rowKey(row, idx)
    const status = rowStatus?.(row)
    return (
      <tr
        key={k}
        {...(rowProps?.(row, idx) ?? {})}
        className="hs-table-row"
        data-row-index={idx}
        data-state={selectedKeys?.includes(k) ? 'selected' : 'idle'}
        data-row-status={status}
        onClick={onRowClick ? () => onRowClick(row) : undefined}
      >
        {hasStatus ? (
          <td className="hs-table-cell hs-table-status-cell">
            <span className="hs-table-status-dot" data-status={status} aria-label={status ? status : undefined} />
          </td>
        ) : null}
        {selectable ? (
          <td className="hs-table-cell hs-table-select-cell" onClick={(event) => event.stopPropagation()}>
            <label className="hs-table-select-hit">
              <input
                type="checkbox"
                className="hs-table-select"
                aria-label={selectLabel ? selectLabel(row, idx) : `选择第 ${idx + 1} 行`}
                title={selectLabel ? selectLabel(row, idx) : `选择第 ${idx + 1} 行`}
                checked={selectedKeys?.includes(k) ?? false}
                onChange={(event) => {
                  const anchor = selectAnchorRef.current
                  if ((event.nativeEvent as MouseEvent).shiftKey && anchor) {
                    onSelectionChange?.(rangeSelection(selectedKeys ?? [], pageKeys, anchor, k, event.target.checked))
                  } else {
                    selectAnchorRef.current = k
                    onSelectionChange?.(toggleKeys(selectedKeys ?? [], [k], event.target.checked))
                  }
                }}
              />
            </label>
          </td>
        ) : null}
        {columns.map((c, ci) => {
          const state = c.valueState?.(row)
          const cellStyle = colStyle(c)
          const extra = cellProps?.(row, c, idx, ci)
          const { className: extraClass, ...extraProps } = extra ?? {}
          return (
            <td
              key={c.key}
              {...extraProps}
              data-col-key={c.key}
              className={['hs-table-cell', c.align === 'center' ? 'is-align-center' : '', c.align === 'right' ? 'is-align-right' : '', c.muted ? 'is-muted' : '', c.mono ? 'is-mono' : '', c.optional ? 'is-optional' : '', state === 'non-standard' ? 'is-nonstandard' : '', ...pinClass(c.pinned), extraClass].filter(Boolean).join(' ')}
              style={cellStyle}
            >
              <div className={['hs-table-cell-inner', c.lines === 2 ? 'is-lines-2' : ''].filter(Boolean).join(' ')}>
                {c.render ? c.render(row, idx) : String((row as Record<string, unknown>)[c.key] ?? '')}
              </div>
            </td>
          )
        })}
        {hasSpacer ? <td aria-hidden="true" className="hs-table-cell hs-table-spacer" /> : null}
      </tr>
    )
  }

  return (
    <div
      className={['hs-table', selectable ? 'has-select' : '', hasPinStart ? 'has-pin-start' : '', isEmpty ? 'is-empty' : '', className].filter(Boolean).join(' ')}
      data-density={density}
      data-overflow={overflow}
      style={rootStyle}
      ref={rootRef}
      onMouseOver={(e) => tipApi.onHoverTarget(e.target)}
      onMouseOut={(e) => tipApi.onHoverLeave(e.target, e.relatedTarget)}
      onFocus={(e) => tipApi.onFocusTarget(e.target)}
      onBlur={(e) => tipApi.onBlurTarget(e.target, e.relatedTarget)}
    >
      {/* 表头带：独立一行、不参与数据区滚动，scrollLeft 与数据区同步 */}
      <div className="hs-table-head" ref={headRef} onScroll={syncBodyFromHead}>
        <table className="hs-table-el">
          <thead className="hs-table-head-row">
            <tr>
              {hasStatus ? <th scope="col" className="hs-table-head-cell hs-table-status-cell" /> : null}
              {selectable ? (
                <th scope="col" className="hs-table-head-cell hs-table-select-cell">
                  <label className="hs-table-select-hit">
                    <input
                      type="checkbox"
                      className="hs-table-select"
                      aria-label={allSelected ? '取消全选当前页' : '全选当前页'}
                      title="全选当前页（Shift+点击行可区间选择）"
                      checked={allSelected}
                      ref={(input) => {
                        if (input) input.indeterminate = someSelected
                      }}
                      onChange={(event) => {
                        selectAnchorRef.current = null
                        onSelectionChange?.(toggleKeys(selectedKeys ?? [], pageKeys, event.target.checked))
                      }}
                    />
                  </label>
                </th>
              ) : null}
              {columns.map((c) => {
                const cellStyle = colStyle(c)
                const rank = effective.findIndex((rule) => rule.key === c.key)
                const activeRule = rank >= 0 ? effective[rank] : undefined
                return (
                <th
                  key={c.key}
                  scope="col"
                  data-col-key={c.key}
                  className={['hs-table-head-cell', c.align === 'center' ? 'is-align-center' : '', c.align === 'right' ? 'is-align-right' : '', c.optional ? 'is-optional' : '', ...pinClass(c.pinned)].filter(Boolean).join(' ')}
                  style={cellStyle}
                  aria-sort={!c.sortable ? undefined : activeRule ? (activeRule.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                >
                  <span className="hs-table-head-inner">
                    {c.sortable ? (
                      <button
                        type="button"
                        className="hs-table-sort"
                        data-state={activeRule ? (activeRule.dir === 'asc' ? 'sorted-asc' : 'sorted-desc') : 'idle'}
                        aria-label={`${typeof c.title === 'string' ? c.title : c.key}，${activeRule ? (activeRule.dir === 'asc' ? '升序' : '降序') : '未排序'}；点击${!activeRule ? '升序' : activeRule.dir === 'asc' ? '降序' : '取消排序'}，Shift+点击追加多键排序`}
                        title="点击排序；Shift+点击追加多键排序"
                        onClick={(event) => cycle(c.key, event.shiftKey)}
                      >
                        {c.title}
                        {effective.length > 1 && rank >= 0 ? <span className="hs-table-sort-rank" aria-hidden="true">{rank + 1}</span> : null}
                        <span className="hs-table-sort-arrow" aria-hidden="true" />
                      </button>
                    ) : (
                      c.title
                    )}
                    {c.headerFilter ?? null}
                  </span>
                  {onColumnResize ? (
                    <span
                      className="hs-table-col-resize"
                      role="separator"
                      aria-orientation="vertical"
                      aria-label={`调整 ${typeof c.title === 'string' ? c.title : c.key} 列宽`}
                      title="拖拽调整列宽，双击自适应内容"
                      onPointerDown={(event) => beginResize(event, c.key)}
                      onPointerMove={moveResize}
                      onPointerUp={endResize}
                      onPointerCancel={endResize}
                      onDoubleClick={() => autofitColumn(c.key)}
                    />
                  ) : null}
                </th>
                )
              })}
              {hasSpacer ? <th scope="col" aria-hidden="true" className="hs-table-head-cell hs-table-spacer" /> : null}
            </tr>
          </thead>
        </table>
      </div>

      {/* 数据区：唯一滚动容器（横向 + 纵向）；横向溢出时外框两侧出渐隐阴影 */}
      <div className="hs-table-body-frame">
        <div
          className="hs-table-scroll"
          ref={bodyScrollRef}
          onScroll={(e) => {
            const el = e.target as HTMLDivElement
            if (virtual) setScrollTop(el.scrollTop)
            syncHeadFromBody()
            hideTip()
          }}
        >
          {isEmpty ? (
            <div className="hs-table-empty">{empty ?? emptyText ?? '暂无数据'}</div>
          ) : (
            <table className="hs-table-el">
              <tbody className="hs-table-body">
                {win && win.padTop > 0 ? (
                  <tr key="pad-top" className="hs-table-pad" style={{ '--hs-c-table-padding-x': `${win.padTop}px` } as CSSProperties}>
                    <td colSpan={colSpan} />
                  </tr>
                ) : null}
                {groups ? (
                  (() => {
                    let flatIndex = 0
                    return groups.map((group) => (
                      <Fragment key={group.key}>
                        <tr className="hs-table-group-row" data-collapsed={group.collapsed || undefined}>
                          <td className="hs-table-group-cell" colSpan={colSpan}>
                            <button
                              type="button"
                              className="hs-table-group-toggle"
                              aria-expanded={!group.collapsed}
                              onClick={group.onToggle}
                            >
                              <span className="hs-table-group-arrow" aria-hidden="true">{group.collapsed ? '▸' : '▾'}</span>
                              <span className="hs-table-group-label">{group.label}</span>
                              <span className="hs-table-group-count">{`${group.rows.length} 条`}</span>
                              {group.summary ? <span className="hs-table-group-summary">{group.summary}</span> : null}
                            </button>
                          </td>
                        </tr>
                        {!group.collapsed ? group.rows.map((row) => renderDataRow(row, flatIndex++)) : null}
                      </Fragment>
                    ))
                  })()
                ) : (
                  visible.map((row, i) => renderDataRow(row, (win?.start ?? 0) + i))
                )}
                {win && win.padBottom > 0 ? (
                  <tr key="pad-bottom" className="hs-table-pad" style={{ '--hs-c-table-padding-x': `${win.padBottom}px` } as CSSProperties}>
                    <td colSpan={colSpan} />
                  </tr>
                ) : null}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {footer ? <div className="hs-table-footer">{footer}</div> : null}
      {tip ? createPortal(
        <div ref={tipRef} role="tooltip" className="hs-table-tip">{tip.text}</div>,
        document.body,
      ) : null}
    </div>
  )
}