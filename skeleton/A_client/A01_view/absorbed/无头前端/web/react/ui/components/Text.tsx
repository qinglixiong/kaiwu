/**
 * 我们的 Text wrapper：
 *   - 行为无（原生 span/p/code，浏览器即引擎）。
 *   - 字号/等宽/表格数字由 text look.css 按 data 属性提供；语义色只走 alias 令牌。
 */

import type { ComponentProps } from 'react'

export interface TextProps extends Omit<ComponentProps<'span'>, 'style'> {
  variant?: 'body' | 'caption' | 'numeric' | 'code'
  tone?: 'primary' | 'secondary' | 'tertiary' | 'brand' | 'danger'
  weight?: 400 | 500 | 600 | 700
  as?: 'span' | 'p' | 'code'
}

export function Text({ variant = 'body', tone = 'primary', weight, as = 'span', className, ...rest }: TextProps) {
  const Tag = as as 'span'
  return (
    <Tag
      {...rest}
      className={['hs-text', className].filter(Boolean).join(' ')}
      data-variant={variant}
      data-tone={tone}
      data-weight={weight}
    />
  )
}
