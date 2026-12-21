/**
 * 决策（纯函数，零 IO）。
 * 决策 = 一次不可逆 / 方向性的拍板；DEC 编号按项目单调递增，保证可追溯。
 */

import type { Clock } from '@kernel/ports/clock.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'
import type { Decision } from './types.ts'

/** 下一个决策编号：从已有决策取最大 DEC + 1（空则从 1 起） */
export function nextDecisionNumber(existing: readonly Decision[]): number {
  return existing.reduce((max, d) => Math.max(max, d.dec), 0) + 1
}

export interface NewDecisionInput {
  title: string
  content: string
  /** 记录人/会话 */
  actor?: string
  /** 更正/撤销时指向原决策编号 */
  refDec?: number
}

/** 建决策（纯函数）：projectId + dec（由调用方用 nextDecisionNumber 算好）传入 */
export function createDecision(
  deps: { ids: IdGenerator; clock: Clock },
  projectId: string,
  dec: number,
  input: NewDecisionInput,
): Decision {
  return {
    id: deps.ids.newId(),
    projectId,
    dec,
    title: input.title,
    content: input.content,
    actor: input.actor?.trim() || undefined,
    refDec: input.refDec,
    createdAt: deps.clock.now(),
  }
}
