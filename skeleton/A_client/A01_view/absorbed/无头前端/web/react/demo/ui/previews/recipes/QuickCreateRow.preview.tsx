/** 配方预览：QuickCreateRow。表格页脚一行快录，回车提交并清空。 */

import { QuickCreateRow } from '../../../../ui/recipes/QuickCreateRow.tsx'
import { Surface } from '../../../../ui/components/Surface.tsx'
import { Stack } from '../../../../ui/components/Stack.tsx'
import { toast } from '../../../../ui/components/Toast.tsx'
import { Text } from '../../../../ui/components/Text.tsx'
import type { QuickCreateSpec } from '../../../../../../../kernel/domain/view-spec.ts'

const SPEC: QuickCreateSpec = {
  fields: [
    { key: 'name', label: '品名', placeholder: '输入品名，回车提交' },
    { key: 'category', label: '类别', kind: 'select', options: [{ value: 'pipe', label: '管材' }, { value: 'electric', label: '电气' }] },
    { key: 'qty', label: '数量', kind: 'number', placeholder: '数量' },
  ],
  submitLabel: '添加',
  onSubmit: async (values) => {
    await new Promise((resolve) => setTimeout(resolve, 120))
    toast.create({ title: `已添加 ${values.name?.trim() || '新物料'}`, type: 'success' })
  },
}

export default function QuickCreateRowDemo() {
  return (
    <Stack gap={3}>
      <Text variant="caption" tone="tertiary">放进表格页脚：填完直接回车，成功后输入清空，可继续录下一条。</Text>
      <Surface variant="outline" padding="sm">
        <QuickCreateRow spec={SPEC} />
      </Surface>
    </Stack>
  )
}