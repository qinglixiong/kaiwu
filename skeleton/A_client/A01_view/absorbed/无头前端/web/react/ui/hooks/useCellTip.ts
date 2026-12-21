/**
 * 表格单元格截断浮层的行为原语：
 * - 只有内容真的被截断（scrollWidth/Height > clientWidth/Height）才标记 data-truncated 并开放 Tab 聚焦；
 * - 悬停延迟显示、键盘聚焦立即显示；离开/失焦/Esc/滚动/缩放即收起；
 * - 浮层定位：优先单元格下方，放不下翻到上方，横向夹在视口内。
 * 长相归 table/classic/look.css（.hs-table-tip），组件只消费返回值。
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'

export interface CellTip {
  text: string
  anchor: { left: number; top: number; bottom: number; width: number }
}

const TIP_DELAY_HOVER = 320
const TIP_DELAY_FOCUS = 0
const TIP_GAP = 6
const TIP_VIEWPORT_PAD = 8

function isTruncated(el: HTMLElement): boolean {
  return el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1
}

/** 事件目标 → 需要检查截断的单元（数据格内层容器，或表头内层容器） */
function tipTarget(node: EventTarget | null): HTMLElement | null {
  if (!(node instanceof Element)) return null
  return node.closest<HTMLElement>('.hs-table-cell-inner, .hs-table-head-inner')
}

export interface CellTipApi {
  tip: CellTip | null
  tipRef: RefObject<HTMLDivElement | null>
  hideTip: () => void
  /** 悬停进入某节点（内部换算成截断单元） */
  onHoverTarget: (node: EventTarget | null) => void
  onHoverLeave: (node: EventTarget | null, related: EventTarget | null) => void
  onFocusTarget: (node: EventTarget | null) => void
  onBlurTarget: (node: EventTarget | null, related: EventTarget | null) => void
}

export function useCellTip(rootRef: RefObject<HTMLElement | null>, scanDeps: readonly unknown[]): CellTipApi {
  const tipRef = useRef<HTMLDivElement>(null)
  const tipTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [tip, setTip] = useState<CellTip | null>(null)

  const cancelTimer = useCallback(() => {
    if (tipTimer.current !== null) {
      clearTimeout(tipTimer.current)
      tipTimer.current = null
    }
  }, [])

  const hideTip = useCallback(() => {
    cancelTimer()
    setTip(null)
  }, [cancelTimer])

  const queueTip = useCallback((el: HTMLElement, delay: number) => {
    cancelTimer()
    tipTimer.current = setTimeout(() => {
      tipTimer.current = null
      if (!el.isConnected || !isTruncated(el)) return
      const text = (el.dataset.tooltip || el.textContent || '').trim()
      if (!text) return
      const r = el.getBoundingClientRect()
      setTip({ text, anchor: { left: r.left, top: r.top, bottom: r.bottom, width: r.width } })
    }, delay)
  }, [cancelTimer])

  // 浮层定位：优先在单元格下方；下方放不下翻到上方；横向夹在视口内
  useLayoutEffect(() => {
    if (!tip) return
    const el = tipRef.current
    if (!el) return
    const vw = window.innerWidth
    const vh = window.innerHeight
    const w = el.offsetWidth
    const h = el.offsetHeight
    let left = tip.anchor.left + tip.anchor.width / 2 - w / 2
    left = Math.max(TIP_VIEWPORT_PAD, Math.min(left, vw - w - TIP_VIEWPORT_PAD))
    let top = tip.anchor.bottom + TIP_GAP
    if (top + h > vh - TIP_VIEWPORT_PAD) top = Math.max(TIP_VIEWPORT_PAD, tip.anchor.top - h - TIP_GAP)
    el.style.left = `${left}px`
    el.style.top = `${top}px`
  }, [tip])

  // 浮层打开期间：Esc 关闭；页面滚动/缩放会让锚点失效，直接收起
  useEffect(() => {
    if (!tip) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hideTip()
    }
    const onScroll = () => hideTip()
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
    }
  }, [tip, hideTip])

  // 截断检测：给真正被截断的格子打标并开放键盘聚焦（Tab 到即出浮层）；容器或数据变化时重扫
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    let raf = 0
    const scan = () => {
      raf = 0
      root.querySelectorAll<HTMLElement>('.hs-table-cell-inner, .hs-table-head-inner').forEach((el) => {
        if (isTruncated(el)) {
          el.dataset.truncated = '1'
          if (!el.hasAttribute('tabindex')) el.tabIndex = 0
        } else {
          delete el.dataset.truncated
          if (el.getAttribute('tabindex') === '0') el.removeAttribute('tabindex')
        }
      })
    }
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(scan)
    }
    schedule()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null
    ro?.observe(root)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      ro?.disconnect()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rootRef, ...scanDeps])

  const onHoverTarget = useCallback((node: EventTarget | null) => {
    const el = tipTarget(node)
    if (el) queueTip(el, TIP_DELAY_HOVER)
  }, [queueTip])

  const onHoverLeave = useCallback((node: EventTarget | null, related: EventTarget | null) => {
    const from = tipTarget(node)
    if (from && from !== tipTarget(related)) hideTip()
  }, [hideTip])

  const onFocusTarget = useCallback((node: EventTarget | null) => {
    const el = tipTarget(node)
    if (el) queueTip(el, TIP_DELAY_FOCUS)
  }, [queueTip])

  const onBlurTarget = useCallback((node: EventTarget | null, related: EventTarget | null) => {
    const from = tipTarget(node)
    if (from && from !== tipTarget(related)) hideTip()
  }, [hideTip])

  return { tip, tipRef, hideTip, onHoverTarget, onHoverLeave, onFocusTarget, onBlurTarget }
}