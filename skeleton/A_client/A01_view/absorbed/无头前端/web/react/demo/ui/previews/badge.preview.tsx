/** 组件预览：badge。只组合基层件，不写业务；交互状态是演示自己的局部 state。 */

import { Stack } from '../../../ui/components/Stack.tsx'
import { Badge } from '../../../ui/components/Badge.tsx'
import { DemoRow } from '../preview-kit.tsx'

export default function BadgeDemo() {
  return (
    <Stack gap={3}>
      <DemoRow label="tone"><Badge tone="neutral">中性</Badge><Badge tone="brand">品牌</Badge><Badge tone="success">成功</Badge><Badge tone="warn">警告</Badge><Badge tone="danger">危险</Badge></DemoRow>
      <DemoRow label="尺寸"><Badge size="sm">sm</Badge><Badge size="md">md</Badge></DemoRow>
    </Stack>
  )
}
