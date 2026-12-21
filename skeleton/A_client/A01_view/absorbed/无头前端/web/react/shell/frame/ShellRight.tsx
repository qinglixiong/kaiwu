/**
 * 右栏浮层：只覆盖内容区（上不压顶栏标签、下不压底栏、左不压左栏），非模态。
 * 收起只隐藏不卸载：面板内滚动位置、表单、已加载数据保留。
 * 手机 + dock=bottom 的工具窗变底部抽屉。拖拽命中 6px、可见线 2px。
 * 宽度求解在 kernel/domain/layout.ts（overlay：min(视口-24, max(280, 偏好||视口×0.3))）。
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { ShellButton } from './ShellButton.tsx'
import { SlotOutlet } from './slots.tsx'
import { useShell } from './shell-state.tsx'

export function ShellRight() {
  const { layout, rightOpen, rightPanel, closePanel, setRightWidth } = useShell()
  const [resizing, setResizing] = useState(false)
  const frame = useRef(0)
  const start = useRef({ x: 0, width: 0 })

  const stopResize = useCallback(() => {
    setResizing(false)
    cancelAnimationFrame(frame.current)
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
  }, [])

  useEffect(() => {
    if (!resizing) return
    const onMove = (event: PointerEvent) => {
      const next = start.current.width + (start.current.x - event.clientX)
      cancelAnimationFrame(frame.current)
      frame.current = requestAnimationFrame(() => setRightWidth(next))
    }
    const onUp = () => stopResize()
    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
    return () => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
    }
  }, [resizing, setRightWidth, stopResize])

  useEffect(() => stopResize, [stopResize])

  if (!rightPanel) return null

  const mobile = layout.mode === 'mobile'
  const isBottom = mobile && rightPanel.dock === 'bottom'

  const startResize = (event: React.PointerEvent) => {
    event.preventDefault()
    start.current = { x: event.clientX, width: layout.right.width }
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    setResizing(true)
  }

  return (
    <div className={`hs-right${isBottom ? ' is-bottom' : ''}`} hidden={!rightOpen}>
      <aside
        className="hs-right-panel"
        style={isBottom ? undefined : ({ '--hs-c-shell-right-width': `${layout.right.width}px` } as CSSProperties)}
        aria-label={rightPanel.title}
      >
        {isBottom ? null : (
          <div
            className={`hs-right-handle${resizing ? ' is-active' : ''}`}
            role="separator"
            aria-orientation="vertical"
            aria-label="调整面板宽度"
            onPointerDown={startResize}
          />
        )}
        <header className="hs-right-head">
          <h2 className="hs-right-title">{rightPanel.title}</h2>
          <SlotOutlet name="right.header" />
          <ShellButton variant="ghost" icon="close" iconOnly title="收起面板" aria-label="收起面板" onClick={closePanel} />
        </header>
        <div className="hs-right-body">
          <SlotOutlet name="right.body" />
          {rightPanel.node}
        </div>
        <SlotOutlet name="right.footer" />
      </aside>
    </div>
  )
}