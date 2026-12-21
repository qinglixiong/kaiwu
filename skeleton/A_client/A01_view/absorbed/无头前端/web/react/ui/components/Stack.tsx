/**
 * 我们的 Stack：方向/间距/对齐的布局原语。
 * 间距只认令牌档（1/2/3/4/6），不接裸 px；能拼出来的布局不算新组件。
 * 静态布局归 look.css；本件只挂类，不再接受 style 逃逸。
 */

import type { ReactNode } from 'react'

export interface StackProps {
  direction?: 'row' | 'column'
  gap?: 1 | 2 | 3 | 4 | 6
  align?: 'start' | 'center' | 'end' | 'stretch' | 'baseline'
  justify?: 'start' | 'center' | 'end' | 'between' | 'around'
  wrap?: boolean
  flex?: boolean
  as?: 'div' | 'section' | 'header' | 'footer' | 'nav' | 'main'
  className?: string
  children?: ReactNode
}

export function Stack({ direction = 'column', gap = 2, align = 'stretch', justify = 'start', wrap, flex, as = 'div', className, children }: StackProps) {
  const Tag = as as 'div'
  return (
    <Tag
      className={[
        'hs-stack',
        `is-${direction}`,
        `is-gap-${gap}`,
        `is-align-${align}`,
        `is-justify-${justify}`,
        wrap ? 'is-wrap' : '',
        flex ? 'is-flex' : '',
        className,
      ].filter(Boolean).join(' ')}
    >
      {children}
    </Tag>
  )
}
