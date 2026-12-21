/** 组件预览：field。只组合基层件，不写业务；交互状态是演示自己的局部 state。 */

import { Input } from '../../../ui/components/Input.tsx'
import { Field } from '../../../ui/components/Field.tsx'
import { Stack } from '../../../ui/components/Stack.tsx'
import { DemoRow } from '../preview-kit.tsx'

export default function FieldDemo() {
  return (
    <Stack gap={3}>
      <DemoRow label="标签 + 提示"><Field label="门店名称" helper="营业执照上的全称"><Input placeholder="如：遵义某某建材经营部" /></Field></DemoRow>
      <DemoRow label="必填 + 错误"><Field label="备注" required invalid error="备注不能超过 200 字"><Input defaultValue="这是一段会触发错误态的备注" invalid /></Field></DemoRow>
      <DemoRow label="禁用"><Field label="禁用态"><Input disabled placeholder="不可编辑" /></Field></DemoRow>
    </Stack>
  )
}
