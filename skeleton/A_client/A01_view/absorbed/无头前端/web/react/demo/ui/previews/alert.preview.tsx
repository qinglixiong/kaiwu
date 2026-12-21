/** 组件预览：alert。 */
import { Alert } from '../../../ui/components/Alert.tsx'
import { Stack } from '../../../ui/components/Stack.tsx'
import { DemoRow } from '../preview-kit.tsx'

export default function AlertDemo() {
  return (
    <Stack gap={3}>
      <DemoRow label="四种语气">
        <Stack gap={2}>
          <Alert tone="info" title="说明">这是一条信息提示。</Alert>
          <Alert tone="success" title="成功">保存已完成。</Alert>
          <Alert tone="warning" title="注意">有 2 项待处理。</Alert>
          <Alert tone="danger" title="错误">请检查必填项。</Alert>
        </Stack>
      </DemoRow>
    </Stack>
  )
}
