/** 组件预览：sheet。只组合基层件，不写业务；交互状态是演示自己的局部 state。 */

import { useState } from 'react'
import { Button } from '../../../ui/components/Button.tsx'
import { Sheet } from '../../../ui/components/Sheet.tsx'
import { Stack } from '../../../ui/components/Stack.tsx'
import { DemoRow } from '../preview-kit.tsx'

export default function SheetDemo() {
  const [right, setRight] = useState(false)
  const [bottom, setBottom] = useState(false)
  return (
    <Stack gap={3}>
      <DemoRow label="方向"><Button onClick={() => setRight(true)}>右侧抽屉</Button><Button onClick={() => setBottom(true)}>底部抽屉</Button></DemoRow>
      <Sheet open={right} onOpenChange={setRight} title="右侧抽屉">滑动手势或 Escape 关闭。</Sheet>
      <Sheet open={bottom} onOpenChange={setBottom} side="bottom" title="底部抽屉">手机 dock=bottom 的工具窗形态。</Sheet>
    </Stack>
  )
}
