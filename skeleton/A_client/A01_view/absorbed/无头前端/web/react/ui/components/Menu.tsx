/**
 * 我们的 Menu wrapper：
 *   - 行为（方向键/首字母跳转/Escape/定位/进出场 Presence）→ Ark Menu，不内联。
 *   - 长相 → menu look.css；菜单项高亮走 data-highlighted 状态映射。
 */

import { Menu as ArkMenu } from '@ark-ui/react/menu'
import type { ReactNode } from 'react'
import { Icon } from './Icon.tsx'
import '../state.css'

export interface MenuItem {
  id: string
  label: ReactNode
  disabled?: boolean
  danger?: boolean
  /** 可勾选语义：选中项行末出勾（与 Select 的 ItemIndicator 同位，全局唯一勾位） */
  checked?: boolean
}

export interface MenuProps {
  trigger: ReactNode
  items: MenuItem[]
  onSelect?: (id: string) => void
}

export function Menu({ trigger, items, onSelect }: MenuProps) {
  return (
    <ArkMenu.Root onSelect={onSelect ? (details) => onSelect(details.value) : undefined} positioning={{ gutter: 4 }}>
      <ArkMenu.Trigger asChild>{trigger}</ArkMenu.Trigger>
      <ArkMenu.Positioner className="hs-menu-positioner">
        <ArkMenu.Content className="hs-menu-content">
          {items.map((it) => (
            <ArkMenu.Item key={it.id} value={it.id} disabled={it.disabled} className="hs-menu-item" data-danger={it.danger || undefined}>
              {it.label}
              {it.checked ? <Icon name="check" size="xs" className="hs-menu-item-check" /> : null}
            </ArkMenu.Item>
          ))}
        </ArkMenu.Content>
      </ArkMenu.Positioner>
    </ArkMenu.Root>
  )
}
