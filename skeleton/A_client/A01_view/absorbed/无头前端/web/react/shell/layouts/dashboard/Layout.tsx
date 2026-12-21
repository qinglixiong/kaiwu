/**
 * 布局模板一：五区外壳（rail / topbar / content / right / bottom）。
 * 与 landing 并存，由 shell.config.ts 的 design.layout 选择。
 */

import type { ReactNode } from 'react'
import '../layouts.css'

export function LayoutDashboard({ children }: { children: ReactNode }) {
  return (
    <div className="hs-canvas hs-layout-dashboard">
      <aside className="hs-panel hs-layout-dashboard-rail" />
      <div className="hs-layout-dashboard-main">
        <header className="hs-panel hs-layout-dashboard-top" />
        <main className="hs-panel hs-layout-dashboard-center">{children}</main>
      </div>
      <aside className="hs-panel hs-layout-dashboard-right" />
    </div>
  )
}

export default LayoutDashboard
