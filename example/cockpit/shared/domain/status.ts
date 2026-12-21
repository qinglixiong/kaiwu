/**
 * 当前状态（纯函数，零 IO）。
 * 挂在项目下（单例），人机共用的“现在做到哪、下一步是什么”。
 */

import type { Clock } from '@kernel/ports/clock.ts'
import type { CurrentStatus } from './types.ts'

/** 当前状态的 id：一个项目只有一条 */
export function statusId(projectId: string): string {
  return `status:${projectId}`
}

export interface StatusPatch {
  summary?: string
  next?: string
}

/** 更新当前状态（纯函数）：只改传入字段，其余保留 */
export function updateStatus(prev: CurrentStatus, patch: StatusPatch, clock: Clock): CurrentStatus {
  return {
    id: prev.id,
    projectId: prev.projectId,
    summary: patch.summary ?? prev.summary,
    next: patch.next ?? prev.next,
    updatedAt: clock.now(),
  }
}

/** 建初始状态（纯函数） */
export function createInitialStatus(projectId: string, clock: Clock): CurrentStatus {
  return {
    id: statusId(projectId),
    projectId,
    summary: '尚未开始',
    next: '确定这个项目当前要做的第一件事',
    updatedAt: clock.now(),
  }
}
