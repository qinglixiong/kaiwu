/**
 * 只读/管理型表格的行级网格键盘导航（roving row focus）。
 *
 * 定位：基础件 Table 不手写键盘/焦点；表壳通过 rowProps 注入本 hook 提供的 tabIndex / onKeyDown / onFocus，
 * 让整张表只保留一个 Tab 停靠点，而可编辑表格继续由 useCellGrid 做单元格级 roving focus。
 *
 * 按键语义：
 *   ↑ / ↓          上一行 / 下一行
 *   Home / End     首行 / 末行
 *   PageUp / PageDown  按视口步进（非虚拟表默认 10 行）
 *   Enter          打开当前行详情 / 触发 onActivate
 *   Space          勾选当前行（selectable 时），否则等同 Enter
 * 焦点在行内按钮/输入等交互元素上时不拦截，保留原生键盘行为。
 */

import { useCallback, useEffect, useRef, useState, type FocusEvent as ReactFocusEvent, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react'
import { moveRowIndex, toggleKey } from '../../../../../kernel/domain/table-model.ts'

export interface UseTableRowNavOptions<R> {
  rootRef: RefObject<HTMLDivElement | null>
  /** 当前页按渲染顺序展开的行（分组时只含已展开组的行） */
  rows: readonly R[]
  rowKey: (row: R, index: number) => string
  enabled?: boolean
  /** 表壳虚拟滚动配置：用于目标行不在窗口内时先滚动再补焦点 */
  virtual?: { rowHeight: number; viewport: number }
  onActivate?: (row: R, index: number) => void
  selectable?: boolean
  selectedKeys?: readonly string[]
  onSelectionChange?: (keys: string[]) => void
}

export interface TableRowNavApi<R> {
  activeIndex: number
  rowProps: (row: R, index: number) => {
    tabIndex?: number
    onFocus?: (event: ReactFocusEvent<HTMLTableRowElement>) => void
    onKeyDown?: (event: ReactKeyboardEvent<HTMLTableRowElement>) => void
  }
}

export function useTableRowNav<R>({
  rootRef,
  rows,
  rowKey,
  enabled = true,
  virtual,
  onActivate,
  selectable = false,
  selectedKeys,
  onSelectionChange,
}: UseTableRowNavOptions<R>): TableRowNavApi<R> {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const pendingFocusRef = useRef<number | null>(null)
  const rowCount = rows.length
  const effectiveIndex = rowCount === 0 ? -1 : activeIndex === null ? 0 : Math.min(activeIndex, rowCount - 1)

  const focusRow = useCallback((index: number) => {
    const root = rootRef.current
    if (!root) return false
    const row = root.querySelector<HTMLElement>(`tr.hs-table-row[data-row-index="${index}"]`)
    if (!row) return false
    row.focus()
    return true
  }, [rootRef])

  // 键盘移动后等 React 提交/虚拟窗口刷新，再补焦点；跨窗口时最多追 6 帧
  useEffect(() => {
    if (!enabled) {
      pendingFocusRef.current = null
      return
    }
    const target = pendingFocusRef.current
    if (target === null) return
    if (focusRow(target)) {
      pendingFocusRef.current = null
      return
    }
    let disposed = false
    let frames = 0
    let raf = 0
    const attempt = () => {
      if (disposed) return
      if (focusRow(target)) {
        pendingFocusRef.current = null
        return
      }
      if (frames < 6) {
        frames += 1
        raf = requestAnimationFrame(attempt)
      } else {
        pendingFocusRef.current = null
      }
    }
    raf = requestAnimationFrame(attempt)
    return () => {
      disposed = true
      cancelAnimationFrame(raf)
    }
  }, [activeIndex, rowCount, enabled, focusRow])

  // 数据减少（筛选/翻页/分组折叠）后把 active 收敛到有效范围
  useEffect(() => {
    if (rowCount === 0) {
      setActiveIndex(null)
      return
    }
    setActiveIndex((prev) => (prev === null ? prev : Math.min(prev, rowCount - 1)))
  }, [rowCount])

  const rowProps = (row: R, index: number) => {
    if (!enabled) return {}
    return {
      tabIndex: index === effectiveIndex ? 0 : -1,
      onFocus: () => {
        setActiveIndex(index)
      },
      onKeyDown: (event: ReactKeyboardEvent<HTMLTableRowElement>) => {
        if (event.target !== event.currentTarget) return
        const key = event.key
        const scroll = virtual ? rootRef.current?.querySelector<HTMLElement>('.hs-table-scroll') : null
        const pageStep = virtual
          ? Math.max(1, Math.round((scroll?.clientHeight || virtual.viewport) / virtual.rowHeight) - 1)
          : 10
        const next = moveRowIndex(index, rowCount, key, pageStep)
        if (next !== null) {
          if (next === index) return
          event.preventDefault()
          setActiveIndex(next)
          pendingFocusRef.current = next
          if (virtual && scroll) {
            const top = next * virtual.rowHeight
            const bottom = top + virtual.rowHeight
            const view = scroll.clientHeight || virtual.viewport
            if (top < scroll.scrollTop) scroll.scrollTop = top
            else if (bottom > scroll.scrollTop + view) scroll.scrollTop = bottom - view
          }
          return
        }
        if (key === 'Enter') {
          if (onActivate) {
            event.preventDefault()
            onActivate(row, index)
          }
          return
        }
        if (key === ' ') {
          if (selectable && onSelectionChange) {
            event.preventDefault()
            const current = selectedKeys ?? []
            const selected = rowKey(row, index)
            onSelectionChange(toggleKey(current, selected, !current.includes(selected)))
            return
          }
          if (onActivate) {
            event.preventDefault()
            onActivate(row, index)
          }
        }
      },
    }
  }

  return { activeIndex: effectiveIndex, rowProps }
}