/**
 * 横向滚动溢出状态：只描述「数据区此刻哪个方向还有被隐藏的内容」，长相由样式消费。
 * - none：没有横向溢出
 * - start：已滚离起点（左侧有被隐藏内容）
 * - end：右侧还有被隐藏内容
 * - both：两侧都有
 * gutter：纵向滚动条占宽，供独立表头带让出同宽，保持两表列宽一致。
 */
import { useEffect, useState, type RefObject } from 'react'

export type OverflowState = 'none' | 'start' | 'end' | 'both'

export interface ScrollOverflow {
  overflow: OverflowState
  gutter: number
}

export function useScrollOverflow(ref: RefObject<HTMLElement | null>, deps: readonly unknown[]): ScrollOverflow {
  const [state, setState] = useState<ScrollOverflow>({ overflow: 'none', gutter: 0 })

  useEffect(() => {
    const el = ref.current
    if (!el) return
    let raf = 0
    const measure = () => {
      raf = 0
      const max = el.scrollWidth - el.clientWidth
      const left = el.scrollLeft > 0
      const right = el.scrollLeft < max - 1
      const overflow: OverflowState = max <= 1 ? 'none' : left && right ? 'both' : left ? 'start' : 'end'
      const gutter = Math.max(0, el.offsetWidth - el.clientWidth)
      setState((prev) => (prev.overflow === overflow && prev.gutter === gutter ? prev : { overflow, gutter }))
    }
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(measure)
    }
    measure()
    el.addEventListener('scroll', schedule, { passive: true })
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null
    ro?.observe(el)
    window.addEventListener('resize', schedule)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      el.removeEventListener('scroll', schedule)
      ro?.disconnect()
      window.removeEventListener('resize', schedule)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, ...deps])

  return state
}