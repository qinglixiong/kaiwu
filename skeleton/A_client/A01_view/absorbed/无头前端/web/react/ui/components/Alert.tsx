/**
 * 我们的 Alert：内联语义提示条（原生语义，零行为引擎）。
 *   - 长相 → alert/base look.css（四语气软底深字，见 taste.md）。
 *   - danger 用 role=alert（实时播报），其余用 role=status，不内联键盘/焦点。
 * 把 primitives 的 .hs-alert CSS 类提升为带属性 API 的组件；项目 Notice 可平滑迁移。
 */
import type { ReactNode } from 'react'
import { Icon } from './Icon.tsx'

export type AlertTone = 'info' | 'success' | 'warning' | 'danger'

const TONE_ICON: Record<AlertTone, string> = {
  info: 'info',
  success: 'check',
  warning: 'alert',
  danger: 'alert',
}

export interface AlertProps {
  tone?: AlertTone
  title?: ReactNode
  children?: ReactNode
  icon?: string
  className?: string
}

export function Alert({ tone = 'info', title, children, icon, className }: AlertProps) {
  // 长相复用 primitives 的 .hs-alert 四语气（is-*），组件层只加 data-tone 与布局子类。
  const cls = ['hs-alert', `is-${tone}`, 'hs-alert-component', className].filter(Boolean).join(' ')
  return (
    <div className={cls} data-tone={tone} role={tone === 'danger' ? 'alert' : 'status'}>
      <span className="hs-alert-icon"><Icon name={icon ?? TONE_ICON[tone]} size="sm" /></span>
      <div className="hs-alert-body">
        {title ? <div className="hs-alert-title">{title}</div> : null}
        {children ? <div className="hs-alert-desc">{children}</div> : null}
      </div>
    </div>
  )
}
