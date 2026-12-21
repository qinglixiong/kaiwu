/** 组件预览：select。只组合基层件，不写业务；交互状态是演示自己的局部 state。 */

import { useState } from 'react'
import { Text } from '../../../ui/components/Text.tsx'
import { Select } from '../../../ui/components/Select.tsx'
import { Stack } from '../../../ui/components/Stack.tsx'
import { DemoRow } from '../preview-kit.tsx'

export default function SelectDemo() {
  const [city, setCity] = useState('zunyi')
  return (
    <Stack gap={3}>
      <DemoRow label="单选"><Select items={[{ label: '遵义', value: 'zunyi' }, { label: '贵阳', value: 'guiyang' }]} value={city} onValueChange={setCity} /></DemoRow>
      <Text variant="caption" tone="tertiary">当前选择：{city}</Text>
    </Stack>
  )
}
