/**
 * 我们的 Tooltip：悬停/聚焦显示的文字提示气泡。
 *   - 行为（开合延迟/定位/键盘/Esc）→ Ark Tooltip（Zag），不内联。
 *   - 长相 → tooltip/classic look.css；进出场 → motion.css 的 data-scope='tooltip'。
 * 便捷整体用法：content + 单个子元素（触发），子元素经 asChild 克隆。
 */
import { Tooltip as ArkTooltip } from '@ark-ui/react/tooltip'
import { Portal } from '@ark-ui/react'
import type { ComponentProps, ReactNode } from 'react'

type RootProps = ComponentProps<typeof ArkTooltip.Root>

export interface TooltipProps {
  /** 提示文案 */
  content: ReactNode
  /** 触发元素（图标按钮/缩略文字），作为唯一子元素 */
  children: ReactNode
  /** 开合定位配置，交给引擎 */
  positioning?: RootProps['positioning']
}

export function Tooltip({ content, children, positioning }: TooltipProps) {
  return (
    <ArkTooltip.Root openDelay={300} closeDelay={100} positioning={positioning}>
      <ArkTooltip.Trigger asChild>{children}</ArkTooltip.Trigger>
      <Portal>
        <ArkTooltip.Positioner className="hs-tooltip-positioner">
          <ArkTooltip.Content className="hs-tooltip-content">
            {content}
            <ArkTooltip.Arrow className="hs-tooltip-arrow" />
          </ArkTooltip.Content>
        </ArkTooltip.Positioner>
      </Portal>
    </ArkTooltip.Root>
  )
}
