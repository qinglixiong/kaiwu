/**
 * 列宽量宽（fit）：按当前页真实内容量宽，夹在声明档位的 [min, max] 内。
 * 量的是 .hs-table-cell-inner / .hs-table-head-inner 的 scrollWidth（省略号截断不影响 scrollWidth 取全文宽），
 * 加上单元格实际左右内边距，得到列所需宽度。
 * 结果只在变化时回写；没有声明 fit 的列不量、不改。
 */
import { useEffect, useState, type RefObject } from 'react'
import { colFitRange, type ColWidthSpec } from '../../../../../kernel/domain/col-width.ts'

export interface FitColumn {
  key: string
  colWidth?: ColWidthSpec
}

export function useFitColumns<R extends FitColumn>(
  rootRef: RefObject<HTMLElement | null>,
  columns: readonly R[],
  deps: readonly unknown[],
): Record<string, number> {
  const [widths, setWidths] = useState<Record<string, number>>({})
  const fitKeys = columns.filter((column) => column.colWidth?.fit).map((column) => `${column.key}:${column.colWidth?.preset ?? ''}:${column.colWidth?.min ?? ''}:${column.colWidth?.max ?? ''}`).join('|')

  useEffect(() => {
    const root = rootRef.current
    const fitCols = columns.filter((column) => column.colWidth?.fit)
    if (!root || fitCols.length === 0) {
      setWidths((prev) => (Object.keys(prev).length ? {} : prev))
      return
    }
    let raf = 0
    const measure = () => {
      raf = 0
      if (!root.isConnected) return
      const next: Record<string, number> = {}
      for (const column of fitCols) {
        const { min, max } = colFitRange(column.colWidth)
        const cells = root.querySelectorAll<HTMLElement>(`[data-col-key="${column.key}"] .hs-table-cell-inner, [data-col-key="${column.key}"] .hs-table-head-inner`)
        if (cells.length === 0) continue
        let widest = 0
        cells.forEach((el) => {
          widest = Math.max(widest, el.scrollWidth)
        })
        const first = root.querySelector<HTMLElement>(`[data-col-key="${column.key}"]`)
        const style = first ? getComputedStyle(first) : null
        const padding = style ? (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0) : 24
        next[column.key] = Math.round(Math.min(max, Math.max(min, widest + padding + 1)))
      }
      setWidths((prev) => {
        const prevKeys = Object.keys(prev)
        const nextKeys = Object.keys(next)
        if (prevKeys.length === nextKeys.length && nextKeys.every((key) => prev[key] === next[key])) return prev
        return next
      })
    }
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(measure)
    }
    schedule()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null
    ro?.observe(root)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      ro?.disconnect()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rootRef, fitKeys, ...deps])

  return widths
}