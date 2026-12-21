/**
 * 内容区悬浮工具条：高 36 · 顶部居中 top 10 · 最大宽 calc(100% - 210px) · 面板底 94% + blur 6。
 * 模块唯一入口是 data-shell-insert="canvas-toolbar"，不得抓类名或自造第二套工具条。
 * 手机只留图标（.hs-toolbar-label 由 CSS 隐藏）。
 */

import type { ReactNode } from 'react'

export function ShellToolbar({ children }: { children: ReactNode }) {
  return (
    <div className="hs-toolbar-float" data-shell-insert="canvas-toolbar" role="toolbar" aria-label="页面工具">
      {children}
    </div>
  )
}

/** 视图切换（2D/3D 等）：高 28 · 项 24 · 胶囊 · 内容区右上。 */
export function ShellViewToggle({
  items,
  active,
  onChange,
}: {
  items: { id: string; label: string }[]
  active: string
  onChange: (id: string) => void
}) {
  return (
    <div className="hs-view-toggle" role="group" aria-label="视图切换">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className={`hs-view-toggle-item${item.id === active ? ' is-active' : ''}`}
          aria-pressed={item.id === active}
          onClick={() => onChange(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}