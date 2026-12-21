/**
 * 我们的 Empty：空态＝图标＋标题＋描述＋动作插口。
 * 图标走 Icon 基层件；间距/尺寸归 empty look.css。
 */

import type { ReactNode } from 'react'
import { Icon } from './Icon.tsx'

export interface EmptyProps {
  icon?: string
  title?: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
}

export function Empty({ icon = 'inbox', title = '暂无数据', description, action, className }: EmptyProps) {
  return (
    <div className={['hs-empty', className].filter(Boolean).join(' ')}>
      <span className="hs-empty-icon">
        <Icon name={icon} size="lg" />
      </span>
      <div className="hs-empty-title">{title}</div>
      {description ? <div className="hs-empty-desc">{description}</div> : null}
      {action ? <div className="hs-empty-action">{action}</div> : null}
    </div>
  )
}
