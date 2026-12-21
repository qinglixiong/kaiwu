/** 组件预览：icon。只组合基层件，不写业务；交互状态是演示自己的局部 state。 */

import { Icon } from '../../../ui/components/Icon.tsx'
import { Stack } from '../../../ui/components/Stack.tsx'
import { DemoRow } from '../preview-kit.tsx'

export default function IconDemo() {
  return (
    <Stack gap={3}>
      <DemoRow label="尺寸"><Icon name="home" size="xs" /><Icon name="home" size="sm" /><Icon name="home" size="md" /><Icon name="home" size="lg" /></DemoRow>
      <DemoRow label="语义色"><Icon name="bell" tone="primary" /><Icon name="bell" tone="secondary" /><Icon name="bell" tone="tertiary" /><Icon name="bell" tone="brand" /><Icon name="bell" tone="danger" /></DemoRow>
    </Stack>
  )
}
