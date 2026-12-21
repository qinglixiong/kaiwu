/** 配方预览：Section。面板级内容区块（标题/说明/动作/内容）。 */

import { Section } from '../../../../ui/recipes/Section.tsx'
import { Button } from '../../../../ui/components/Button.tsx'
import { Stack } from '../../../../ui/components/Stack.tsx'
import { Text } from '../../../../ui/components/Text.tsx'

export default function SectionDemo() {
  return (
    <Stack gap={3}>
      <Section
        title="服务配置"
        description="管理当前项目绑定的数据库、邮件等服务实例与运行配置。"
        actions={<Button size="sm" variant="secondary">编辑配置</Button>}
      >
        <Text tone="secondary">主体内容：表单、说明或子列表都可以放进 Section，不额外手拼面板标题。</Text>
      </Section>
      <Section title="变更记录" description="没有动作时只保留标题与说明。">
        <Text variant="caption" tone="tertiary">今天 10:20 · 更新了邮件服务绑定</Text>
      </Section>
    </Stack>
  )
}