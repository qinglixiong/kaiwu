/** 组件预览：stack。只组合基层件，不写业务；交互状态是演示自己的局部 state。 */

import { Stack } from '../../../ui/components/Stack.tsx'
import { Badge } from '../../../ui/components/Badge.tsx'
import { DemoRow } from '../preview-kit.tsx'

export default function StackDemo() {
  return (
    <Stack gap={3}>
      <DemoRow label="方向/间距"><Stack direction="row" gap={1}><Badge>1</Badge><Badge>2</Badge></Stack><Stack direction="column" gap={2}><Badge>a</Badge><Badge>b</Badge></Stack></DemoRow>
      <DemoRow label="对齐/换行"><Stack direction="row" gap={2} align="center" justify="between" wrap><Badge>between</Badge><Badge>wrap</Badge></Stack></DemoRow>
    </Stack>
  )
}
