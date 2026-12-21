/** 组件预览：empty。只组合基层件，不写业务；交互状态是演示自己的局部 state。 */

import { Button } from '../../../ui/components/Button.tsx'
import { Stack } from '../../../ui/components/Stack.tsx'
import { Empty } from '../../../ui/components/Empty.tsx'

export default function EmptyDemo() {
  return (
    <Stack gap={3}>
      <Empty title="没有配货单" description="点右上角新建第一张配货单" action={<Button variant="primary">新建配货单</Button>} />
      <Empty title="搜索无结果" />
    </Stack>
  )
}
