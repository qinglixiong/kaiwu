/**
 * 我们的 Toolbar：横向动作条容器＋分组＋分隔线插口。
 * 只摆位置不持业务；间距/内边距归 toolbar look.css。
 */

import type { ReactNode } from 'react'

export interface ToolbarProps {
  children?: ReactNode
  className?: string
}

export function Toolbar({ children, className }: ToolbarProps) {
  return <div className={['hs-toolbar', className].filter(Boolean).join(' ')}>{children}</div>
}

export function ToolbarGroup({ children, className }: { children?: ReactNode; className?: string }) {
  return <div className={['hs-toolbar-group', className].filter(Boolean).join(' ')}>{children}</div>
}

export function ToolbarSpacer() {
  return <span className="hs-toolbar-spacer" />
}

export function ToolbarSeparator() {
  return <span className="hs-toolbar-sep" />
}

Toolbar.Group = ToolbarGroup
Toolbar.Separator = ToolbarSeparator
Toolbar.Spacer = ToolbarSpacer
