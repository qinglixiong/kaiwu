/**
 * 我们的 Tabs wrapper：
 *   - 行为（方向键漫游/选中态/ARIA tablist）→ Ark Tabs，不内联。
 *   - 长相/尺寸 → tabs look.css；状态色归 state.css 全局一份。
 *   - 与壳标签行（frontends/web/react/shell/frame/ShellTabs）不是一回事：那是壳零件，这是内容区组件。
 */

import { Tabs as ArkTabs } from '@ark-ui/react/tabs'
import type { ReactNode } from 'react'
import '../state.css'

export interface TabsProps {
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  /** 标签列表：{value,label,disabled} */
  items: readonly { value: string; label: ReactNode; disabled?: boolean }[]
  children?: ReactNode
  className?: string
}

export function Tabs({ value, defaultValue, onValueChange, items, children, className }: TabsProps) {
  return (
    <ArkTabs.Root
      className={['hs-tabs', className].filter(Boolean).join(' ')}
      value={value}
      defaultValue={defaultValue ?? items[0]?.value}
      onValueChange={(d) => onValueChange?.(d.value)}
    >
      <ArkTabs.List className="hs-tabs-list">
        {items.map((it) => (
          <ArkTabs.Trigger key={it.value} className="hs-tabs-trigger" value={it.value} disabled={it.disabled}>
            {it.label}
          </ArkTabs.Trigger>
        ))}
        <ArkTabs.Indicator className="hs-tabs-indicator" />
      </ArkTabs.List>
      {children}
    </ArkTabs.Root>
  )
}

export function TabPanel({ value, children }: { value: string; children?: ReactNode }) {
  return (
    <ArkTabs.Content className="hs-tabs-content" value={value}>
      {children}
    </ArkTabs.Content>
  )
}

Tabs.Panel = TabPanel
