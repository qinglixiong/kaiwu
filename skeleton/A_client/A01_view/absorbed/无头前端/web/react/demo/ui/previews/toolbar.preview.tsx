/** 组件预览：toolbar。只组合基层件，不写业务；交互状态是演示自己的局部 state。 */

import { Button } from '../../../ui/components/Button.tsx'
import { Toolbar, ToolbarGroup, ToolbarSeparator, ToolbarSpacer } from '../../../ui/components/Toolbar.tsx'

export default function ToolbarDemo() {
  return (
    <Toolbar>
      <ToolbarGroup><Button size="sm">撤销</Button><Button size="sm">重做</Button></ToolbarGroup>
      <ToolbarSeparator />
      <ToolbarGroup><Button size="sm" variant="ghost">B</Button><Button size="sm" variant="ghost">I</Button></ToolbarGroup>
      <ToolbarSpacer />
      <ToolbarGroup><Button size="sm" variant="primary">保存</Button></ToolbarGroup>
    </Toolbar>
  )
}
