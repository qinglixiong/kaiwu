/**
 * 外壳槽位（React 版）：命名插口是契约，不是组件。
 *
 * 区域（rail/topbar/tabs/content/right/bottom）由外壳求解几何；
 * 槽位只决定“谁能往这个锚点插东西、顺序如何”。页面只注册贡献，不画第二套外壳。
 */

import { Fragment, createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import {
  orderSlot,
  removeSlot,
  upsertSlot,
  type RegisterSlot,
  type ShellSlotName,
  type SlotContribution,
} from '../../../../../kernel/domain/slots.ts'

export { orderSlot, removeSlot, upsertSlot } from '../../../../../kernel/domain/slots.ts'
export type { ShellSlotName, SlotContribution } from '../../../../../kernel/domain/slots.ts'

interface ShellSlotsValue {
  contributions: readonly SlotContribution[]
  registerSlot: RegisterSlot
  list: (slot: ShellSlotName) => SlotContribution[]
}

const ShellSlotsContext = createContext<ShellSlotsValue | null>(null)

export function ShellSlotsProvider({
  children,
  initial = [],
}: {
  children: ReactNode
  initial?: readonly SlotContribution[]
}) {
  const [items, setItems] = useState<readonly SlotContribution[]>(initial)

  const register = useCallback((contribution: SlotContribution) => {
    setItems((prev) => upsertSlot(prev, contribution))
    return () => setItems((prev) => removeSlot(prev, contribution.id))
  }, [])

  const value = useMemo<ShellSlotsValue>(
    () => ({
      contributions: items,
      registerSlot: register,
      list: (slot) => orderSlot(items, slot),
    }),
    [items, register],
  )

  return <ShellSlotsContext.Provider value={value}>{children}</ShellSlotsContext.Provider>
}

export function useShellSlots(): ShellSlotsValue {
  const value = useContext(ShellSlotsContext)
  if (!value) throw new Error('[shell] useShellSlots 必须在 ShellSlotsProvider 内使用')
  return value
}

/** 可选读取：布局组件在 provider 外渲染时不崩。 */
export function useOptionalShellSlots(): ShellSlotsValue | null {
  return useContext(ShellSlotsContext)
}

/** 渲染一个锚点的全部贡献；有贡献时不再渲染 fallback。 */
export function SlotOutlet({ name, fallback = null }: { name: ShellSlotName; fallback?: ReactNode }) {
  const ctx = useOptionalShellSlots()
  if (!ctx) return <>{fallback}</>
  const items = ctx.list(name)
  if (items.length === 0) return <>{fallback}</>
  return (
    <>
      {items.map((item) => (
        <Fragment key={item.id}>{item.render() as ReactNode}</Fragment>
      ))}
    </>
  )
}