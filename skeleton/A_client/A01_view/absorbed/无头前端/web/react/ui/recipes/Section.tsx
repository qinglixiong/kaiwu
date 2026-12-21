/**
 * Section：面板级内容区块（标题/说明/动作/内容），替代页面手拼 panel + SectionHeader。
 */

import type { ReactNode } from 'react'
import './recipes.css'

export interface SectionProps {
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
}

export function Section({ title, description, actions, children, className }: SectionProps) {
  return (
    <section className={['hs-panel', 'hs-section', className].filter(Boolean).join(' ')}>
      {title || description || actions ? (
        <header className="hs-section-head">
          <div className="hs-section-titles">
            {title ? <h2 className="hs-heading-2">{title}</h2> : null}
            {description ? <p className="hs-section-desc">{description}</p> : null}
          </div>
          {actions ? <div className="hs-section-actions">{actions}</div> : null}
        </header>
      ) : null}
      {children}
    </section>
  )
}
