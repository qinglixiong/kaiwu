/**
 * FormDialog：列表页新增/编辑的统一弹层。
 * 行为（焦点圈养/Escape/滚动锁）归 Dialog；字段网格是布局，视觉字段仍用 Field/Input。
 * 页面只在动作按钮上打开它，不把表单塞进列表摘要或表头。
 */

import type { ReactNode } from 'react'
import { Dialog } from '../components/Dialog.tsx'
import { Button } from '../components/Button.tsx'
import { Stack } from '../components/Stack.tsx'
import { Text } from '../components/Text.tsx'

export interface FormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  children: ReactNode
  onSubmit: () => void
  submitText?: string
  cancelText?: string
  saving?: boolean
  error?: ReactNode
  size?: 'sm' | 'md' | 'lg'
}

export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  onSubmit,
  submitText = '保存',
  cancelText = '取消',
  saving = false,
  error,
  size = 'lg',
}: FormDialogProps) {
  const submit = () => {
    if (!saving) onSubmit()
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      size={size}
      footer={
        <>
          <Button variant="ghost" disabled={saving} onClick={() => onOpenChange(false)}>{cancelText}</Button>
          <Button variant="primary" loading={saving} onClick={submit}>{submitText}</Button>
        </>
      }
    >
      <form onSubmit={(event) => { event.preventDefault(); submit() }}>
        <Stack gap={3}>
          <div className="hs-form-dialog">{children}</div>
          <button type="submit" hidden />
          {error ? <Text tone="danger">{error}</Text> : null}
        </Stack>
      </form>
    </Dialog>
  )
}
