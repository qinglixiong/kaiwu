/**
 * 组件预览共用的小块：标签行 + 演示表格数据。
 */

import type { ComponentType, ReactNode } from 'react'
import { Stack } from '../../ui/components/Stack.tsx'
import { Text } from '../../ui/components/Text.tsx'
import type { TableColumn } from '../../ui/components/Table.tsx'

/** 组件中心的一个预览场景：一个场景只讲一种真实用法，切换即看对应长相与行为。 */
export interface PreviewScenario {
  id: string
  label: string
  description: string
  Demo: ComponentType
}

export function DemoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Stack gap={2}>
      <Text variant="caption" tone="tertiary">{label}</Text>
      <Stack direction="row" gap={2} wrap align="center">{children}</Stack>
    </Stack>
  )
}

export interface DemoRowData { id: string; name: string; qty: number }
export const demoRows: DemoRowData[] = [
  { id: 'r1', name: '伟星 PPR 管', qty: 120 },
  { id: 'r2', name: '日丰 PPR 管', qty: 80 },
  { id: 'r3', name: '公牛插座', qty: 200 },
]
export const demoColumns: TableColumn<DemoRowData>[] = [
  { key: 'name', title: '品名', sortable: true, sortValue: (r) => r.name },
  { key: 'qty', title: '库存', align: 'right', sortable: true, sortValue: (r) => r.qty, aggregate: 'sum' },
]
