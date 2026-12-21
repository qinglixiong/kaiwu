/**
 * 手机左抽屉（<768）：左栏不占列，148 抽屉只占内容区高度（顶栏底栏不被遮），软遮罩。
 * 常驻渲染（data-open 控制开合），保住 200ms 进出场动画。
 */

import type { ReactNode } from 'react'
import { useShell } from './shell-state.tsx'

export function ShellDrawer({ children }: { children: ReactNode }) {
  const { drawerOpen, closeDrawer } = useShell()
  return (
    <div className="hs-drawer" data-open={drawerOpen} aria-hidden={!drawerOpen}>
      <div className="hs-drawer-backdrop" role="presentation" onClick={closeDrawer} />
      <div className="hs-drawer-panel hs-panel">{children}</div>
    </div>
  )
}