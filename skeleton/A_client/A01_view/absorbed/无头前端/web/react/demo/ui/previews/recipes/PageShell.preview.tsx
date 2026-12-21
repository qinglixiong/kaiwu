/** 配方预览：PageShell。页头、说明、右侧动作与内容区骨架。 */

import { PageShell } from '../../../../ui/recipes/PageShell.tsx'
import { Button } from '../../../../ui/components/Button.tsx'
import { Surface } from '../../../../ui/components/Surface.tsx'
import { Stack } from '../../../../ui/components/Stack.tsx'
import { Text } from '../../../../ui/components/Text.tsx'

export default function PageShellDemo() {
  return (
    <PageShell
      headingLevel={2}
      title="项目总览"
      description="每个业务页面共用同一套页头、说明、右侧动作与内容内边距，页面不再手拼滚动容器。"
      actions={<Button size="sm" variant="primary">新建项目</Button>}
    >
      <Stack gap={3}>
        <Surface variant="outline" padding="md">
          <Text tone="secondary">页面主体内容放在 PageShell 的 children 槽里，由页面模板继续组织表格、表单或分区。</Text>
        </Surface>
        <Surface variant="outline" padding="md">
          <Text tone="secondary">页头最多一个主操作；其余动作放工具条或分区动作槽，避免页头堆按钮。</Text>
        </Surface>
      </Stack>
    </PageShell>
  )
}