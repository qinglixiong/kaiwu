/** 配方预览：BatchBar。勾选后出现，支持动作插槽与清除选择。 */

import { useState } from 'react'
import { BatchBar } from '../../../../ui/recipes/BatchBar.tsx'
import { Button } from '../../../../ui/components/Button.tsx'
import { Stack } from '../../../../ui/components/Stack.tsx'
import { toast } from '../../../../ui/components/Toast.tsx'
import { DemoRow } from '../../preview-kit.tsx'

export default function BatchBarDemo() {
  const [count, setCount] = useState(3)
  return (
    <Stack gap={3}>
      {count > 0 ? (
        <BatchBar
          count={count}
          onClear={() => setCount(0)}
          label="条物料"
        >
          <Button size="sm" variant="secondary" onClick={() => toast.create({ title: `导出 ${count} 条`, type: 'info' })}>导出</Button>
          <Button size="sm" variant="danger" onClick={() => { setCount(0); toast.create({ title: `已删除 ${count} 条`, type: 'info' }) }}>删除</Button>
        </BatchBar>
      ) : (
        <DemoRow label="选中数为 0 时批量条不渲染">
          <Button size="sm" onClick={() => setCount(3)}>重新选中 3 条</Button>
        </DemoRow>
      )}
      <DemoRow label="批量动作由业务插槽提供，数量与清除入口由配方统一">
        <Button size="sm" variant="ghost" onClick={() => setCount(0)} disabled={count === 0}>清空演示</Button>
      </DemoRow>
    </Stack>
  )
}