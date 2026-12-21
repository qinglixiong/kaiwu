/**
 * 我们的 Dialog wrapper：
 *   - 行为（焦点圈养/Escape/滚动锁/进出场 Presence）→ Ark Dialog，不内联。
 *   - 长相 → dialog look.css；进出场动效归 motion.css。
 */

import { Dialog as ArkDialog } from '@ark-ui/react/dialog'
import { Portal } from '@ark-ui/react'
import type { ReactNode } from 'react'
import { Icon } from './Icon.tsx'

export interface DialogProps {
  open: boolean
  onOpenChange?: (open: boolean) => void
  title?: ReactNode
  description?: ReactNode
  size?: 'sm' | 'md' | 'lg'
  footer?: ReactNode
  children?: ReactNode
}

export function Dialog({ open, onOpenChange, title, description, size = 'md', footer, children }: DialogProps) {
  return (
    <ArkDialog.Root
      open={open}
      onOpenChange={onOpenChange ? (details) => onOpenChange(details.open) : undefined}
      lazyMount
      unmountOnExit
    >
      {/* 弹层必须 portal 到 body 根层：留在内容区会被滚动容器/面板的堆叠上下文困住，压不过侧栏 */}
      <Portal>
      <ArkDialog.Backdrop className="hs-dialog-backdrop" />
      <ArkDialog.Positioner className="hs-dialog-positioner">
        <ArkDialog.Content className="hs-dialog-content" data-size={size}>
          {title ? <ArkDialog.Title className="hs-dialog-title">{title}</ArkDialog.Title> : null}
          {description ? <ArkDialog.Description className="hs-dialog-description">{description}</ArkDialog.Description> : null}
          {children}
          {footer ? <div className="hs-dialog-footer">{footer}</div> : null}
          <ArkDialog.CloseTrigger className="hs-dialog-close">
            <Icon name="x" size="sm" />
          </ArkDialog.CloseTrigger>
        </ArkDialog.Content>
      </ArkDialog.Positioner>
      </Portal>
    </ArkDialog.Root>
  )
}
