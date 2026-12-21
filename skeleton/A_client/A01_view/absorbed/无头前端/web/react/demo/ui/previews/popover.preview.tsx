/** 组件预览：popover。 */
import { useState } from 'react'
import { Popover } from '../../../ui/components/Popover.tsx'
import { Button } from '../../../ui/components/Button.tsx'
import { Stack } from '../../../ui/components/Stack.tsx'
import { DemoRow } from '../preview-kit.tsx'

export default function PopoverDemo() {
  const [open, setOpen] = useState(false)
  return (
    <Stack gap={3}>
      <DemoRow label="非模态补充信息">
        <Popover
          open={open}
          onOpenChange={setOpen}
          trigger={<Button variant="secondary">筛选</Button>}
          title="筛选条件"
          positioning={{ placement: 'bottom-start', gutter: 4 }}
        >
          <div>条件内容放这里，点外部或 Esc 关闭。</div>
        </Popover>
      </DemoRow>
    </Stack>
  )
}
