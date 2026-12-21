/**
 * 我们的 Surface：面容器三档 elevation。
 * 静态长相归 surface look.css；交互态（可点面）归 state.css。
 */

import type { ReactNode } from 'react'
import '../state.css'

export interface SurfaceProps {
  variant?: 'flat' | 'raised' | 'outline'
  /** 可点面： hover 提升＋焦点环（行为仍由调用方给 onClick） */
  interactive?: boolean
  padding?: 'none' | 'sm' | 'md' | 'lg'
  radius?: 'sm' | 'md' | 'lg'
  as?: 'div' | 'section' | 'article' | 'aside'
  className?: string
  children?: ReactNode
  onClick?: () => void
}

export function Surface({ variant = 'flat', interactive, padding = 'md', radius = 'lg', as = 'div', className, children, onClick }: SurfaceProps) {
  const Tag = as as 'div'
  return (
    <Tag
      className={['hs-surface', className].filter(Boolean).join(' ')}
      data-variant={variant}
      data-pad={padding}
      data-radius={radius}
      data-state={interactive ? 'interactive' : 'idle'}
      onClick={onClick}
    >
      {children}
    </Tag>
  )
}
