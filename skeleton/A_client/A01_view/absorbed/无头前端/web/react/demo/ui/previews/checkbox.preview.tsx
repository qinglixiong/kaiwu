/** 组件预览：checkbox。只组合基层件，不写业务；交互状态是演示自己的局部 state。 */

import { useState } from 'react'
import { Checkbox } from '../../../ui/components/Checkbox.tsx'
import { Stack } from '../../../ui/components/Stack.tsx'
import { DemoRow } from '../preview-kit.tsx'

export default function CheckboxDemo() {
  const [checked, setChecked] = useState(true)
  return (
    <Stack gap={3}>
      <DemoRow label="状态"><Checkbox label="默认未选" /><Checkbox label="受控" checked={checked} onCheckedChange={setChecked} /><Checkbox label="禁用" disabled defaultChecked /></DemoRow>
    </Stack>
  )
}
