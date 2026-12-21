/**
 * 布局模板二：落地页单列（居中阅读列）。
 */

import type { ReactNode } from 'react'
import '../layouts.css'

export function LayoutLanding({ children }: { children: ReactNode }) {
  return (
    <div className="hs-canvas hs-layout-landing">
      <main className="hs-panel hs-layout-landing-main">{children}</main>
    </div>
  )
}

export default LayoutLanding
