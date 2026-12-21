/** 组件预览：switch。只组合基层件，不写业务；交互状态是演示自己的局部 state。 */

import { useState } from 'react'
import { Switch } from '../../../ui/components/Switch.tsx'
import { Stack } from '../../../ui/components/Stack.tsx'
import { DemoRow } from '../preview-kit.tsx'

export default function SwitchDemo() {
  const [on, setOn] = useState(true)
  return (
    <Stack gap={3}>
      <DemoRow label="受控"><Switch label={`启用通知（${on ? '开' : '关'}）`} checked={on} onCheckedChange={setOn} /></DemoRow>
      <DemoRow label="档位与禁用"><Switch size="sm" label="小档" defaultChecked /><Switch label="禁用" disabled defaultChecked /></DemoRow>
    </Stack>
  )
}
