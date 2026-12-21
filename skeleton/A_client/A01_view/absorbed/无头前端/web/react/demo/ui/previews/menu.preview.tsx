/** 组件预览：menu。只组合基层件，不写业务；交互状态是演示自己的局部 state。 */

import { Button } from '../../../ui/components/Button.tsx'
import { Menu } from '../../../ui/components/Menu.tsx'
import { toast } from '../../../ui/components/Toast.tsx'
import { DemoRow } from '../preview-kit.tsx'

export default function MenuDemo() {
  return (
    <DemoRow label="触发与危险项">
      <Menu
        trigger={<Button>操作菜单</Button>}
        items={[{ id: 'edit', label: '编辑' }, { id: 'copy', label: '复制' }, { id: 'delete', label: '删除', danger: true }]}
        onSelect={(id) => toast.create({ title: `点击了 ${id}`, type: 'info' })}
      />
    </DemoRow>
  )
}
