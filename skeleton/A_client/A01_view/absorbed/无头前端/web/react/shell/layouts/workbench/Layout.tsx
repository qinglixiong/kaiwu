/**
 * 布局模板：控制台工作台（全高画布）。
 */

import type { ReactNode } from 'react'
import '../layouts.css'

export function LayoutWorkbench({ children }: { children: ReactNode }) {
  return <div className="hs-canvas hs-layout-workbench">{children}</div>
}

export default LayoutWorkbench
