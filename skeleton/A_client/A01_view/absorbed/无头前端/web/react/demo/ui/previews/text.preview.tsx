/** 组件预览：text。只组合基层件，不写业务；交互状态是演示自己的局部 state。 */

import { Text } from '../../../ui/components/Text.tsx'
import { Stack } from '../../../ui/components/Stack.tsx'
import { DemoRow } from '../preview-kit.tsx'

export default function TextDemo() {
  return (
    <Stack gap={3}>
      <DemoRow label="变体"><Text>正文</Text><Text variant="caption">说明</Text><Text variant="numeric">12,345.67</Text><Text variant="code">const a = 1</Text></DemoRow>
      <DemoRow label="语义色"><Text tone="primary">primary</Text><Text tone="secondary">secondary</Text><Text tone="tertiary">tertiary</Text><Text tone="brand">brand</Text><Text tone="danger">danger</Text></DemoRow>
      <DemoRow label="字重"><Text weight={400}>400</Text><Text weight={500}>500</Text><Text weight={600}>600</Text><Text weight={700}>700</Text></DemoRow>
    </Stack>
  )
}
