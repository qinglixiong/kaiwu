/**
 * 配方 Approval：Surface + Badge + Button + Text 组合的审批卡。
 * 状态→tone 映射是业务语义插槽（调用方可覆盖）；不持令牌、不内联 a11y。
 */

import type { ReactNode } from 'react'
import { Surface } from '../components/Surface.tsx'
import { Badge } from '../components/Badge.tsx'
import { Button } from '../components/Button.tsx'
import { Text } from '../components/Text.tsx'
import { Stack } from '../components/Stack.tsx'

export type ApprovalStatus = 'pending' | 'approved' | 'rejected'

const STATUS: Record<ApprovalStatus, { tone: 'warn' | 'success' | 'danger'; label: string }> = {
  pending: { tone: 'warn', label: '待审批' },
  approved: { tone: 'success', label: '已通过' },
  rejected: { tone: 'danger', label: '已驳回' },
}

export interface ApprovalProps {
  title: string
  requester: string
  status: ApprovalStatus
  detail?: ReactNode
  onApprove?: () => void
  onReject?: () => void
}

export function Approval({ title, requester, status, detail, onApprove, onReject }: ApprovalProps) {
  const s = STATUS[status]
  return (
    <Surface variant="outline" padding="md">
      <Stack gap={2}>
        <Stack direction="row" justify="between" align="center">
          <Text as="p">
            <strong>{title}</strong>
          </Text>
          <Badge tone={s.tone}>{s.label}</Badge>
        </Stack>
        <Text variant="caption" tone="tertiary">申请人：{requester}</Text>
        {detail ? <Text tone="secondary">{detail}</Text> : null}
        {status === 'pending' ? (
          <Stack direction="row" gap={2}>
            <Button size="sm" variant="primary" onClick={onApprove}>
              通过
            </Button>
            <Button size="sm" variant="danger" onClick={onReject}>
              驳回
            </Button>
          </Stack>
        ) : null}
      </Stack>
    </Surface>
  )
}