/** 配方预览：Stat。指标卡组合，通常配合 Grid 横排。 */

import { Stat } from '../../../../ui/recipes/Stat.tsx'
import { Grid } from '../../../../ui/recipes/Grid.tsx'
import { Stack } from '../../../../ui/components/Stack.tsx'

export default function StatDemo() {
  return (
    <Stack gap={3}>
      <Grid columns={3}>
        <Stat label="库存总量" value="400" />
        <Stat label="待审批" value="2" />
        <Stat label="本月新增" value="12" />
      </Grid>
    </Stack>
  )
}