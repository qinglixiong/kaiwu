/**
 * 我们的 Sheet wrapper：
 *   - 行为（焦点圈养/Escape/滑动手势关闭/进出场 Presence）→ Ark Drawer，不内联。
 *   - 长相 → sheet look.css；滑动动效归 motion.css。
 */

import { Drawer as ArkDrawer } from '@ark-ui/react/drawer'
import type { ReactNode } from 'react'
import { Icon } from './Icon.tsx'

export interface SheetProps {
  open: boolean
  onOpenChange?: (open: boolean) => void
  title?: ReactNode
  side?: 'right' | 'bottom'
  footer?: ReactNode
  children?: ReactNode
}

export function Sheet({ open, onOpenChange, title, side = 'right', footer, children }: SheetProps) {
  const bottom = side === 'bottom'
  return (
    <ArkDrawer.Root
      open={open}
      onOpenChange={onOpenChange ? (details) => onOpenChange(details.open) : undefined}
      swipeDirection={bottom ? 'down' : 'end'}
      lazyMount
      unmountOnExit
    >
      <ArkDrawer.Backdrop className="hs-sheet-backdrop" />
      <ArkDrawer.Positioner className={bottom ? 'hs-sheet-positioner hs-sheet-bottom' : 'hs-sheet-positioner'} data-side={side}>
        <ArkDrawer.Content className="hs-sheet-content" data-side={side}>
          {title ? <ArkDrawer.Title className="hs-sheet-title">{title}</ArkDrawer.Title> : null}
          {children}
          {footer ? <div className="hs-sheet-footer">{footer}</div> : null}
          <ArkDrawer.CloseTrigger className="hs-sheet-close">
            <Icon name="x" size="sm" />
          </ArkDrawer.CloseTrigger>
        </ArkDrawer.Content>
      </ArkDrawer.Positioner>
    </ArkDrawer.Root>
  )
}
