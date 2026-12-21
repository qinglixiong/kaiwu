/** 配方预览：FilterPanel。字段收进筛选面板，应用后显示已生效数量。 */

import { useMemo, useState } from 'react'
import { FilterPanel } from '../../../../ui/recipes/FilterPanel.tsx'
import { Stack } from '../../../../ui/components/Stack.tsx'
import { Text } from '../../../../ui/components/Text.tsx'
import { activeFilterCount, type FilterField, type FilterValues } from '../../../../../../../kernel/domain/table-filter.ts'
import { DemoRow, demoRows, type DemoRowData } from '../../preview-kit.tsx'

const FIELDS: FilterField<DemoRowData>[] = [
  {
    key: 'category',
    label: '类别',
    kind: 'multi',
    options: [{ value: 'pipe', label: '管材', count: 2 }, { value: 'electric', label: '电气', count: 1 }],
    match: (row, value) => (value === 'pipe' ? row.name.includes('管') : !row.name.includes('管')),
  },
  {
    key: 'stock',
    label: '库存状态',
    kind: 'select',
    options: [{ value: 'in', label: '有库存' }, { value: 'low', label: '低库存' }],
    match: (row, value) => (value === 'low' ? row.qty < 100 : row.qty >= 100),
  },
  {
    key: 'qty',
    label: '库存数量',
    kind: 'number',
    valueOf: (row) => row.qty,
  },
]

export default function FilterPanelDemo() {
  const [open, setOpen] = useState(false)
  const [applied, setApplied] = useState<FilterValues>({})
  const [draft, setDraft] = useState<FilterValues>({})
  const appliedCount = useMemo(() => activeFilterCount(FIELDS, applied), [applied])
  const matched = useMemo(() => demoRows.filter((row) => appliedCount === 0 || !applied.category || (Array.isArray(applied.category) && applied.category.includes('pipe') ? row.name.includes('管') : true)), [applied, appliedCount])
  return (
    <Stack gap={3}>
      <DemoRow label="点击「筛选」打开面板，修改后点应用生效">
        <FilterPanel
          fields={FIELDS}
          value={draft}
          onChange={setDraft}
          appliedCount={appliedCount}
          mode="apply"
          onApply={() => {
            setApplied(draft)
            setOpen(false)
          }}
          onReset={() => {
            setDraft({})
            setApplied({})
            setOpen(false)
          }}
          open={open}
          onOpenChange={(next) => {
            if (next) setDraft(applied)
            setOpen(next)
          }}
        />
      </DemoRow>
      <Text variant="caption" tone="tertiary">
        {appliedCount > 0 ? `已生效 ${appliedCount} 项条件，匹配 ${matched.length} / ${demoRows.length} 条` : '尚未应用筛选：字段声明后收进面板，工具栏只留一个入口。'}
      </Text>
    </Stack>
  )
}