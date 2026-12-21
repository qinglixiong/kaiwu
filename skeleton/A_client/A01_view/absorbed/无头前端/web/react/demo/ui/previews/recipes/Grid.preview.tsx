/** 配方预览：Grid。受控列数的布局网格。 */

import { Grid } from '../../../../ui/recipes/Grid.tsx'
import { Surface } from '../../../../ui/components/Surface.tsx'
import { Stack } from '../../../../ui/components/Stack.tsx'
import { Text } from '../../../../ui/components/Text.tsx'

export default function GridDemo() {
  return (
    <Stack gap={3}>
      <Text variant="caption" tone="tertiary">显式选择列数：2 / 3 / 4 或 auto，断点在样式内收档。</Text>
      <Grid columns={3}>
        {['管材库存', '电气库存', '待审批', '本月新增', '低库存', '已归档'].map((label) => (
          <Surface key={label} variant="outline" padding="md">
            <Text tone="secondary">{label}</Text>
          </Surface>
        ))}
      </Grid>
      <Grid columns={2}>
        {['表单左列', '表单右列'].map((label) => (
          <Surface key={label} variant="flat" padding="md">
            <Text variant="caption" tone="tertiary">{label}</Text>
          </Surface>
        ))}
      </Grid>
    </Stack>
  )
}