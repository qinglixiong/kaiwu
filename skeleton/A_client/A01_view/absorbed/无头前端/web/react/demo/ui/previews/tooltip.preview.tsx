/** 组件预览：tooltip。 */
import { Tooltip } from '../../../ui/components/Tooltip.tsx'
import { Button } from '../../../ui/components/Button.tsx'
import { Icon } from '../../../ui/components/Icon.tsx'
import { Stack } from '../../../ui/components/Stack.tsx'
import { DemoRow } from '../preview-kit.tsx'

export default function TooltipDemo() {
  return (
    <Stack gap={3}>
      <DemoRow label="悬停或聚焦看说明">
        <Tooltip content="导出为 CSV 文件">
          <Button variant="secondary" iconOnly aria-label="导出"><Icon name="download" size="sm" /></Button>
        </Tooltip>
        <Tooltip content="这是一句缩略文案的完整说明">
          <Button variant="ghost" size="sm">悬停我</Button>
        </Tooltip>
      </DemoRow>
    </Stack>
  )
}
