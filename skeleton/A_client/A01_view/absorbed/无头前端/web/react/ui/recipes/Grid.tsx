/** Grid：受控列数的布局原语，断点在 CSS 内收档。 */

import type { ReactNode } from 'react'
import './recipes.css'

export interface GridProps {
  columns?: 2 | 3 | 4 | 'auto'
  children: ReactNode
  className?: string
}

export function Grid({ columns = 2, children, className }: GridProps) {
  return <div className={['hs-grid', `is-${columns}`, className].filter(Boolean).join(' ')}>{children}</div>
}
