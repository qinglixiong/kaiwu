/**
 * 配方 Confirm：Dialog + Button 组合的危险/普通确认框。
 * 只组合与插槽，不持令牌、不写裸样式、不内联 a11y（焦点圈养归 Dialog 引擎）。
 * description 走 Dialog 的 description prop，生成 aria-describedby；不塞进 children。
 */

import type { ReactNode } from 'react'
import { Button } from '../components/Button.tsx'
import { Dialog } from '../components/Dialog.tsx'

export interface ConfirmProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  loading?: boolean
  /** 可返回 Promise；命令式宿主用它承载异步动作期间确认态。 */
  onConfirm: () => void | Promise<void>
}

export function Confirm({ open, onOpenChange, title, description, confirmLabel = '确认', cancelLabel = '取消', danger, loading, onConfirm }: ConfirmProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      size="sm"
      footer={
        <>
          <Button onClick={() => onOpenChange(false)}>{cancelLabel}</Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={loading} onClick={() => void onConfirm()}>
            {confirmLabel}
          </Button>
        </>
      }
    />
  )
}
