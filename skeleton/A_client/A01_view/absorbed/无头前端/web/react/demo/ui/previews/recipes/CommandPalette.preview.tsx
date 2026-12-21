/** 配方预览：CommandPalette。Dialog 内搜索并选择命令。 */

import { useState } from 'react'
import { CommandPalette, type CommandItem } from '../../../../ui/recipes/CommandPalette.tsx'
import { Button } from '../../../../ui/components/Button.tsx'
import { Stack } from '../../../../ui/components/Stack.tsx'
import { toast } from '../../../../ui/components/Toast.tsx'
import { DemoRow } from '../../preview-kit.tsx'

const ITEMS: CommandItem[] = [
  { id: 'new-project', label: '登记新项目', hint: '项目表', icon: 'plus', keywords: 'create project' },
  { id: 'new-ledger', label: '登记流水', hint: '流水台账', icon: 'edit', keywords: 'ledger note' },
  { id: 'design-assets', label: '打开组件中心', hint: '设计资产', icon: 'layers', keywords: 'components recipes' },
]

export default function CommandPaletteDemo() {
  const [open, setOpen] = useState(false)
  return (
    <Stack gap={3}>
      <DemoRow label="点击打开命令面板">
        <Button onClick={() => setOpen(true)}>打开命令面板</Button>
      </DemoRow>
      <CommandPalette
        open={open}
        onOpenChange={setOpen}
        items={ITEMS}
        placeholder="输入命令或搜索：登记、组件…"
        onSelect={(id) => toast.create({ title: `执行命令：${id}`, type: 'info' })}
      />
    </Stack>
  )
}