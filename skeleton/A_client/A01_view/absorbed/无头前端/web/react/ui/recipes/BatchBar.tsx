/**
 * 配方 BatchBar：Surface + Badge + Button 组合的批量操作条。
 * 选中数 > 0 才出现；动作由调用方插槽给；不持令牌。
 */

import type { ReactNode } from 'react'
import { Surface } from '../components/Surface.tsx'
import { Badge } from '../components/Badge.tsx'
import { Button } from '../components/Button.tsx'
import { Text } from '../components/Text.tsx'

export interface BatchBarProps {
  count: number
  onClear: () => void
  children?: ReactNode
  label?: string
}

export function BatchBar({ count, onClear, children, label = '已选' }: BatchBarProps) {
  if (count <= 0) return null
  return (
    <Surface variant="raised" padding="sm" className="hs-batchbar">
      <Badge tone="brand">{count}</Badge>
      <Text tone="secondary">{label}</Text>
      <span className="hs-batchbar-actions">{children}</span>
      <Button size="sm" variant="ghost" onClick={onClear}>
        清除选择
      </Button>
    </Surface>
  )
}