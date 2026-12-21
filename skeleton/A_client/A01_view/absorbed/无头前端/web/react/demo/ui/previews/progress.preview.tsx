/** 组件预览：progress。 */
import { Progress } from '../../../ui/components/Progress.tsx'
import { Stack } from '../../../ui/components/Stack.tsx'
import { DemoRow } from '../preview-kit.tsx'

export default function ProgressDemo() {
  return (
    <Stack gap={3}>
      <DemoRow label="确定值">
        <Progress value={42} label="导出中" />
      </DemoRow>
      <DemoRow label="不确定态">
        <Progress value={null} label="处理中" />
      </DemoRow>
    </Stack>
  )
}
