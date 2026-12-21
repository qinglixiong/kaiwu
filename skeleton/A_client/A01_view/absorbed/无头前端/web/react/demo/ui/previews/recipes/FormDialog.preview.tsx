/** 配方预览：FormDialog。列表页新增/编辑统一弹层。 */

import { useState } from 'react'
import { FormDialog } from '../../../../ui/recipes/FormDialog.tsx'
import { Button } from '../../../../ui/components/Button.tsx'
import { Field } from '../../../../ui/components/Field.tsx'
import { Input } from '../../../../ui/components/Input.tsx'
import { Select } from '../../../../ui/components/Select.tsx'
import { Stack } from '../../../../ui/components/Stack.tsx'
import { toast } from '../../../../ui/components/Toast.tsx'
import { DemoRow } from '../../preview-kit.tsx'

export default function FormDialogDemo() {
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  return (
    <Stack gap={3}>
      <DemoRow label="点击打开表单弹层">
        <Button onClick={() => setOpen(true)}>新增物料</Button>
      </DemoRow>
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title="登记新物料"
        description="名称和规格必填；保存后出现在列表里。"
        submitText="登记"
        saving={saving}
        onSubmit={() => {
          setSaving(true)
          void new Promise((resolve) => setTimeout(resolve, 150)).then(() => {
            setSaving(false)
            setOpen(false)
            toast.create({ title: '已登记物料', type: 'success' })
          })
        }}
      >
        <Field label="品名" required>
          <Input placeholder="如：伟星 PPR 管" />
        </Field>
        <Field label="类别">
          <Select items={[{ value: 'pipe', label: '管材' }, { value: 'electric', label: '电气' }]} placeholder="选择类别" />
        </Field>
        <Field label="规格" helper="如 20×25；可留空稍后补充">
          <Input placeholder="常用规格" />
        </Field>
        <Field label="备注" className="hs-form-dialog-full">
          <Input placeholder="补充说明" />
        </Field>
      </FormDialog>
    </Stack>
  )
}