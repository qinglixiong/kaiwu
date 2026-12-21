/** 组件预览：surface。只组合基层件，不写业务；交互状态是演示自己的局部 state。 */

import { Text } from '../../../ui/components/Text.tsx'
import { toast } from '../../../ui/components/Toast.tsx'
import { Surface } from '../../../ui/components/Surface.tsx'
import { Stack } from '../../../ui/components/Stack.tsx'
import { DemoRow } from '../preview-kit.tsx'

export default function SurfaceDemo() {
  return (
    <Stack gap={3}>
      <DemoRow label="elevation">
        <Surface variant="raised" padding="md"><Text>raised</Text></Surface>
        <Surface variant="outline" padding="md"><Text>outline</Text></Surface>
        <Surface variant="flat" padding="md"><Text>flat</Text></Surface>
        <Surface variant="raised" padding="md" interactive onClick={() => toast.create({ title: '点了可点面', type: 'info' })}><Text>可点面</Text></Surface>
      </DemoRow>
    </Stack>
  )
}
