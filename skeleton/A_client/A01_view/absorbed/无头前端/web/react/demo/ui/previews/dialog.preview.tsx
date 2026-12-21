/** 组件预览：dialog。只组合基层件，不写业务；交互状态是演示自己的局部 state。 */

import { useState } from 'react'
import { Button } from '../../../ui/components/Button.tsx'
import { Input } from '../../../ui/components/Input.tsx'
import { Field } from '../../../ui/components/Field.tsx'
import { Dialog } from '../../../ui/components/Dialog.tsx'
import { Stack } from '../../../ui/components/Stack.tsx'
import { FormDialog } from '../../../ui/recipes/FormDialog.tsx'
import { Confirm } from '../../../ui/recipes/Confirm.tsx'
import { DemoRow } from '../preview-kit.tsx'

export default function DialogDemo() {
  const [open, setOpen] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  return (
    <Stack gap={3}>
      <DemoRow label="打开方式">
        <Button onClick={() => setOpen(true)}>基础对话框</Button>
        <Button onClick={() => setFormOpen(true)}>表单弹层</Button>
        <Button onClick={() => setConfirmOpen(true)}>确认框</Button>
      </DemoRow>
      <Dialog open={open} onOpenChange={setOpen} title="删除配货单" description="删除后不可恢复。" footer={<><Button variant="ghost" onClick={() => setOpen(false)}>取消</Button><Button variant="danger" onClick={() => setOpen(false)}>删除</Button></>}>正文内容</Dialog>
      <FormDialog open={formOpen} onOpenChange={setFormOpen} title="登记新项目" submitText="登记" onSubmit={() => setFormOpen(false)}>
        <Field label="项目标识"><Input placeholder="my-app" /></Field>
        <Field label="名称"><Input /></Field>
      </FormDialog>
      <Confirm open={confirmOpen} onOpenChange={setConfirmOpen} title="删除配货单" description="删除后不可恢复。" onConfirm={() => setConfirmOpen(false)} danger />
    </Stack>
  )
}
