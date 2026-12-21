/**
 * 项目↔服务结构化关联（004）：纯函数，零 IO。
 * 回答"哪个项目用哪个服务/库，凭据在哪取"，替代 note 文字描述。
 */

import type { Clock } from '@kernel/ports/clock.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'
import type { ServiceBinding } from './types.ts'

export interface NewBindingInput {
  /** 更新既有关联时传 id */
  id?: string
  projectId: string
  serviceId: string
  note?: string
}

export function createBinding(
  deps: { ids: IdGenerator; clock: Clock },
  input: NewBindingInput,
): ServiceBinding {
  const projectId = input.projectId.trim()
  const serviceId = input.serviceId.trim()
  if (!projectId) throw new Error('projectId 不能为空')
  if (!serviceId) throw new Error('serviceId 不能为空')
  const now = deps.clock.now()
  return {
    id: deps.ids.newId(),
    projectId,
    serviceId,
    note: input.note?.trim() ?? '',
    createdAt: now,
    updatedAt: now,
  }
}

export function updateBinding(prev: ServiceBinding, patch: NewBindingInput, clock: Clock): ServiceBinding {
  return {
    ...prev,
    projectId: patch.projectId?.trim() || prev.projectId,
    serviceId: patch.serviceId?.trim() || prev.serviceId,
    note: patch.note?.trim() ?? prev.note,
    updatedAt: clock.now(),
  }
}
