/** Stat：指标卡（标签 + 数值），基于 Surface。 */

import type { ReactNode } from 'react'
import { Surface } from '../components/Surface.tsx'
import { Stack } from '../components/Stack.tsx'
import { Text } from '../components/Text.tsx'
import './recipes.css'

export function Stat({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <Surface variant="raised" padding="md" className="hs-stat">
      <Text variant="caption" tone="secondary">{label}</Text>
      <Text className="hs-stat-value">{value}</Text>
    </Surface>
  )
}
