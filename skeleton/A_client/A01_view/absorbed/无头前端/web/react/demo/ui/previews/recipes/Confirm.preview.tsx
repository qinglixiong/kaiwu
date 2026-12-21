/** 配方预览：Confirm。普通确认与危险确认两种语气。 */

import { useState } from 'react'
import { Confirm } from '../../../../ui/recipes/Confirm.tsx'
import { Button } from '../../../../ui/components/Button.tsx'
import { Stack } from '../../../../ui/components/Stack.tsx'
import { Text } from '../../../../ui/components/Text.tsx'
import { toast } from '../../../../ui/components/Toast.tsx'
import { DemoRow } from '../../preview-kit.tsx'

type Mode = 'normal' | 'danger' | null

export default function ConfirmDemo() {
  const [mode, setMode] = useState<Mode>(null)
  return (
    <Stack gap={3}>
      <DemoRow label="点击查看两种确认语气">
        <Button onClick={() => setMode('normal')}>普通确认</Button>
        <Button variant="danger" onClick={() => setMode('danger')}>危险确认</Button>
      </DemoRow>
      <Confirm
        open={mode !== null}
        onOpenChange={(next) => { if (!next) setMode(null) }}
        title={mode === 'danger' ? '删除这条物料？' : '发布本次更改？'}
        description={mode === 'danger' ? '删除后不可恢复，关联的报价单会保留快照。' : '发布后所有协作设备立即看到新版本。'}
        confirmLabel={mode === 'danger' ? '删除' : '发布'}
        danger={mode === 'danger'}
        onConfirm={() => {
          const label = mode === 'danger' ? '已删除' : '已发布'
          setMode(null)
          toast.create({ title: label, type: mode === 'danger' ? 'info' : 'success' })
        }}
      />
      <Text variant="caption" tone="tertiary">危险动作与普通动作共用一套结构，只换语气与文案。</Text>
    </Stack>
  )
}