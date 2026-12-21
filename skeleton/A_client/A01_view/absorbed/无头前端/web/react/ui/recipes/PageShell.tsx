/**
 * PageShell：页面骨架（页头/说明/动作 + 内容），页面不再手拼 panel/滚动容器。
 * 视觉归 recipes.css / .hs-panel；本件不持业务。
 */

import type { ReactNode } from 'react'
import './recipes.css'

export interface PageShellProps {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  /** 标题语义层级；整页默认 h1，嵌在面板/预览中可降到 h2/h3，避免一页多个 h1。 */
  headingLevel?: 1 | 2 | 3
}

export function PageShell({ title, description, actions, children, className, headingLevel = 1 }: PageShellProps) {
  const Heading = `h${headingLevel}` as 'h1'
  return (
    <section className={['hs-page', className].filter(Boolean).join(' ')}>
      <header className="hs-page-head">
        <div className="hs-page-titles">
          <Heading className="hs-heading-1">{title}</Heading>
          {description ? <p className="hs-page-desc">{description}</p> : null}
        </div>
        {actions ? <div className="hs-page-actions">{actions}</div> : null}
      </header>
      <div className="hs-page-body">{children}</div>
    </section>
  )
}
