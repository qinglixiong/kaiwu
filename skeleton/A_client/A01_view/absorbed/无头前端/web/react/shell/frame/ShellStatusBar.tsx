/** 底栏：只登记状态项（存储 / 阶段 / 统计 / 视图），不放常驻操作。 */

import { ShellRow } from './ShellRow.tsx'

export interface StatusItem {
  id?: string
  label: string
  value?: string
  tone?: 'default' | 'muted' | 'strong'
}

export function ShellStatusBar({ items }: { items: StatusItem[] }) {
  if (items.length === 0) return null
  return (
    <ShellRow className="hs-status" aria-label="底栏">
      {items.map((item, index) => (
        <span key={item.id ?? `${item.label}-${index}`} className={`hs-status-item is-${item.tone ?? 'default'}`}>
          {index > 0 ? <span className="hs-status-sep" aria-hidden="true">·</span> : null}
          {item.label}
          {item.value ? <b className="hs-status-value">{item.value}</b> : null}
        </span>
      ))}
    </ShellRow>
  )
}
