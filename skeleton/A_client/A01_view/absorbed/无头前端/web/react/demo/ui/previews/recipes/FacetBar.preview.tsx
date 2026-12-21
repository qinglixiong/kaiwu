/** 配方预览：FacetBar。已生效条件独立成一行，逐项可删、清空后可重置。 */

import { useMemo, useState } from 'react'
import { FacetBar } from '../../../../ui/recipes/FacetBar.tsx'
import { Button } from '../../../../ui/components/Button.tsx'
import { Stack } from '../../../../ui/components/Stack.tsx'
import {
  activeFilterFacets,
  removeFilterFacet,
  type FilterField,
  type FilterValues,
} from '../../../../../../../kernel/domain/table-filter.ts'
import { DemoRow, type DemoRowData } from '../../preview-kit.tsx'

const FIELDS: FilterField<DemoRowData>[] = [
  {
    key: 'category',
    label: '类别',
    kind: 'multi',
    options: [{ value: 'pipe', label: '管材' }, { value: 'electric', label: '电气' }],
  },
  {
    key: 'stock',
    label: '库存状态',
    kind: 'select',
    options: [{ value: 'in', label: '有库存' }, { value: 'low', label: '低库存' }],
  },
]

const INITIAL: FilterValues = { category: ['pipe', 'electric'], stock: 'in' }

export default function FacetBarDemo() {
  const [values, setValues] = useState<FilterValues>(INITIAL)
  const facets = useMemo(() => activeFilterFacets(FIELDS, values), [values])
  return (
    <Stack gap={3}>
      <DemoRow label="已生效条件（multi 按值拆成多条，多于一条件时提供清除全部）">
        <FacetBar
          facets={facets}
          onRemove={(key) => setValues((prev) => removeFilterFacet(FIELDS, prev, key))}
          onClearAll={() => setValues({})}
        />
      </DemoRow>
      {facets.length === 0 ? (
        <DemoRow label="全部条件已移除">
          <Button size="sm" onClick={() => setValues(INITIAL)}>重置演示条件</Button>
        </DemoRow>
      ) : null}
    </Stack>
  )
}