/** 组件预览：button。只组合基层件，不写业务；交互状态是演示自己的局部 state。 */

import { useState } from 'react'
import { Button } from '../../../ui/components/Button.tsx'
import { Icon } from '../../../ui/components/Icon.tsx'
import { Stack } from '../../../ui/components/Stack.tsx'
import { DemoRow } from '../preview-kit.tsx'

export default function ButtonDemo() {
  const [loading, setLoading] = useState(false)
  return (
    <Stack gap={3}>
      <DemoRow label="视觉档"><Button variant="primary">主按钮</Button><Button>次按钮</Button><Button variant="ghost">幽灵</Button><Button variant="danger">危险</Button><Button disabled>禁用</Button></DemoRow>
      <DemoRow label="尺寸"><Button size="sm">sm</Button><Button size="md">md</Button><Button size="lg">lg</Button></DemoRow>
      <DemoRow label="状态"><Button loading={loading} onClick={() => { setLoading(true); setTimeout(() => setLoading(false), 1200) }}>{loading ? '保存中' : '点我加载'}</Button><Button iconOnly title="新建"><Icon name="plus" size="sm" /></Button></DemoRow>
    </Stack>
  )
}
