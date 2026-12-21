/** 配方预览：Approval。审批卡三态与处理动作。 */

import { useState } from 'react'
import { Approval, type ApprovalStatus } from '../../../../ui/recipes/Approval.tsx'
import { Button } from '../../../../ui/components/Button.tsx'
import { Stack } from '../../../../ui/components/Stack.tsx'
import { DemoRow } from '../../preview-kit.tsx'

export default function ApprovalDemo() {
  const [status, setStatus] = useState<ApprovalStatus>('pending')
  return (
    <Stack gap={3}>
      <Approval
        title="调价审批：伟星 PPR 管"
        requester="李工"
        status={status}
        detail="单价 18.5 → 19.2，影响 3 个未确认报价单。"
        onApprove={() => setStatus('approved')}
        onReject={() => setStatus('rejected')}
      />
      <DemoRow label="状态由业务传入；通过或驳回后动作区收起">
        <Button size="sm" variant="ghost" onClick={() => setStatus('pending')}>重置为待审批</Button>
      </DemoRow>
    </Stack>
  )
}