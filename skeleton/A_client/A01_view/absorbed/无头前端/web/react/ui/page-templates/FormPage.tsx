/**
 * FormPage：表单页/设置页模板。标题/说明/表单体/底部动作固定顺序。
 * 页面只给字段与动作；页面宽度用受控档位，不接受 style 逃逸。
 */

import type { ReactNode } from 'react'
import { Stack } from '../components/Stack.tsx'
import { Text } from '../components/Text.tsx'
import '../recipes/recipes.css'

export interface FormPageProps {
  title: ReactNode
  description?: ReactNode
  /** 标题层级：页面主标题或区块标题 */
  heading?: 'page' | 'section'
  children: ReactNode
  actions?: ReactNode
  width?: 'sm' | 'md' | 'full'
  className?: string
}

export function FormPage({ title, description, heading = 'section', children, actions, width = 'full', className }: FormPageProps) {
  return (
    <section className={['hs-page', `is-${width}`, className].filter(Boolean).join(' ')}>
      <header className="hs-page-head">
        <div className="hs-page-titles">
          {heading === 'page'
            ? <h1 className="hs-heading-1">{title}</h1>
            : <h2 className="hs-heading-2">{title}</h2>}
          {description ? <Text as="p" variant="caption" tone="tertiary" className="hs-page-desc">{description}</Text> : null}
        </div>
      </header>
      {children}
      {actions ? <div className="hs-page-actions">{actions}</div> : null}
    </section>
  )
}
