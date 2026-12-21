/**
 * 我们的 Badge：五 tone 胶囊徽标，软底深字。
 * tone/尺寸只落 data 属性，颜色与几何归 badge look.css。
 */

import type { ReactNode } from 'react'

export interface BadgeProps {
  tone?: 'neutral' | 'brand' | 'success' | 'warn' | 'danger'
  size?: 'sm' | 'md'
  children?: ReactNode
  className?: string
}

export function Badge({ tone = 'neutral', size = 'sm', children, className }: BadgeProps) {
  return (
    <span className={['hs-badge', className].filter(Boolean).join(' ')} data-tone={tone} data-size={size}>
      {children}
    </span>
  )
}
