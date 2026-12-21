/**
 * 我们的 Popover：非模态补充信息浮层（筛选/设置/更多）。
 *   - 行为（定位/键盘/Esc/点外关闭/焦点）→ Ark Popover（Zag），不内联。
 *   - 长相 → popover/classic look.css；进出场 → motion.css 的 data-scope='popover'。
 * 命名空间导出，便于配方把裸 ArkPopover 平移过来（asChild 触发按钮保持不变）。
 */
import { Popover as ArkPopover } from '@ark-ui/react/popover'
import { Portal } from '@ark-ui/react'
import type { ComponentProps, ReactNode } from 'react'

type RootProps = ComponentProps<typeof ArkPopover.Root>
type TriggerProps = ComponentProps<typeof ArkPopover.Trigger>
type PositionerProps = ComponentProps<typeof ArkPopover.Positioner>
type ContentProps = ComponentProps<typeof ArkPopover.Content>
type ArrowProps = ComponentProps<typeof ArkPopover.Arrow>
type CloseTriggerProps = ComponentProps<typeof ArkPopover.CloseTrigger>

function Root(props: RootProps) {
  return <ArkPopover.Root {...props} />
}
function Trigger(props: TriggerProps) {
  return <ArkPopover.Trigger {...props} />
}
// 配方显式传 className 时优先用它（保留配方自己的结构类，避免长相叠加）；不传才用 popover 默认类。
function Positioner({ className, ...props }: PositionerProps) {
  return <ArkPopover.Positioner className={className ?? 'hs-popover-positioner'} {...props} />
}
function Content({ className, ...props }: ContentProps) {
  return <ArkPopover.Content className={className ?? 'hs-popover-content'} {...props} />
}
function Arrow({ className, ...props }: ArrowProps) {
  return <ArkPopover.Arrow className={className ?? 'hs-popover-arrow'} {...props} />
}
function CloseTrigger({ className, ...props }: CloseTriggerProps) {
  return <ArkPopover.CloseTrigger className={className ?? 'hs-popover-close'} {...props} />
}

/** 便捷整体用法：触发按钮 + 浮层内容，非模态。复杂触发用命名空间 + asChild。 */
export interface PopoverProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  trigger: ReactNode
  title?: string
  children: ReactNode
  /** 直接透传 Ark 的 positioning（placement/gutter 等），交给引擎定位。 */
  positioning?: RootProps['positioning']
}

export function Popover({ open, onOpenChange, trigger, title, children, positioning }: PopoverProps) {
  return (
    <Root open={open} onOpenChange={(d) => onOpenChange(d.open)} positioning={positioning}>
      <Trigger asChild>{trigger}</Trigger>
      <Portal>
        <Positioner>
          <Content aria-label={title}>
            {title ? <ArkPopover.Title className="hs-popover-title">{title}</ArkPopover.Title> : null}
            {children}
          </Content>
        </Positioner>
      </Portal>
    </Root>
  )
}

export const PopoverParts = { Root, Trigger, Positioner, Content, Arrow, CloseTrigger, Portal }
