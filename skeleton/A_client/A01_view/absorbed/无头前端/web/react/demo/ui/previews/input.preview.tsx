/** 组件预览：input。只组合基层件，不写业务；交互状态是演示自己的局部 state。 */

import { Icon } from '../../../ui/components/Icon.tsx'
import { Input } from '../../../ui/components/Input.tsx'
import { Stack } from '../../../ui/components/Stack.tsx'
import { DemoRow } from '../preview-kit.tsx'

export default function InputDemo() {
  return (
    <Stack gap={3}>
      <DemoRow label="尺寸"><Input inputSize="sm" placeholder="sm" /><Input placeholder="md" /></DemoRow>
      <DemoRow label="前缀/多行/错误"><Input prefix={<Icon name="search" size="sm" tone="tertiary" />} placeholder="搜索" /><Input multiline rows={2} placeholder="多行" /><Input invalid placeholder="错误态" /></DemoRow>
    </Stack>
  )
}
