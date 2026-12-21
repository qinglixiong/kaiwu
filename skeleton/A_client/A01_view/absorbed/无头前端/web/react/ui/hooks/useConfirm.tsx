/**
 * 命令式确认服务：await confirm({ title, description }) → Promise<boolean>。
 *
 * 为什么是命令式：危险/不可逆操作要"先问再干"，受控 <Confirm> 逼每个调用点
 * 自己维护 open 状态与两份分支，6 处业务页因此退回到 window.confirm。这里把
 * "问"收敛成一次调用，行为仍走 recipes/Confirm（Dialog/Ark 的焦点/Esc/遮罩/ARIA），
 * 本文件只做请求→Promise 的编排，不内联任何键盘/焦点/ARIA。
 *
 * 单例语义：同一时刻只显示一个确认；新请求到达时旧请求按取消结算，避免叠层。
 * 用法：
 *   if (!await confirm({ title: '归档项目？', description: '...', danger: true })) return
 *   void service.archive(id).then(load)
 */
import { useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { Confirm } from '../recipes/Confirm.tsx'

export interface ConfirmOptions {
  title: string
  description?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
}

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void }

let pending: Pending | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((listener) => listener())
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const getSnapshot = () => pending

/** 命令式确认：用户确认 → true，取消/关闭/Esc → false。 */
export function confirm(options: ConfirmOptions): Promise<boolean> {
  if (pending) pending.resolve(false)
  return new Promise((resolve) => {
    pending = { ...options, resolve }
    emit()
  })
}

function settle(ok: boolean): void {
  const current = pending
  if (!current) return
  pending = null
  emit()
  current.resolve(ok)
}

/** 全局确认宿主：应用根部挂一次，与 ToastViewport 并列。 */
export function ConfirmHost() {
  const request = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  return (
    <Confirm
      open={request !== null}
      onOpenChange={(open) => { if (!open) settle(false) }}
      title={request?.title ?? ''}
      description={request?.description}
      confirmLabel={request?.confirmLabel}
      cancelLabel={request?.cancelLabel}
      danger={request?.danger}
      onConfirm={() => settle(true)}
    />
  )
}
