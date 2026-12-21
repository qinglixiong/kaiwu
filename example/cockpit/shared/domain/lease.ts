/**
 * 租约（纯函数，零 IO）。
 * 多会话 / 多工具防打架的核心：谁在干这件事，就挂一个带 fencing token 的锁。
 * fencing token 单调递增——旧会话拿旧 token 无法覆盖新会话（防"过期会话覆盖新会话"）。
 */

import type { Clock } from '@kernel/ports/clock.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'
import type { Lease, TaskStatus } from './types.ts'

/** 停滞阈值（毫秒）：状态越接近"正在做"，允许原地停留越短 */
export const STALE_MS: Record<TaskStatus, number> = {
  ready: 3 * 24 * 60 * 60 * 1000, // 3 天
  doing: 24 * 60 * 60 * 1000, // 1 天
  verifying: 24 * 60 * 60 * 1000, // 1 天
  blocked: 3 * 24 * 60 * 60 * 1000, // 3 天（阻塞可久留，等解除）
  done: 7 * 24 * 60 * 60 * 1000, // 7 天
  archived: 0, // 已归档不参与停滞判定
}

/** 从线索识别工具持有者（纯函数）：显式指定 > tool@host > tool > host */
export function detectHolder(clues: { explicit?: string; tool?: string; host?: string }): string {
  if (clues.explicit) return clues.explicit
  const tool = clues.tool?.trim()
  const host = clues.host?.trim()
  if (tool && host) return `${tool}@${host}`
  if (tool) return tool
  if (host) return host
  return 'unknown'
}

/** 下一个 fencing token */
export function nextFencingToken(current: number): number {
  return current + 1
}

export interface AcquireInput {
  taskId: string
  holder: string
  /** 租约有效期（毫秒），默认按任务状态取停滞阈值 */
  ttlMs?: number
  /** 当前最大 token，用于递增（续约 / 接管时传当前值） */
  lastToken?: number
}

/** 领租约：生成新 token，active 状态 */
export function acquireLease(
  deps: { ids: IdGenerator; clock: Clock },
  ttlMs: number | undefined,
  input: AcquireInput,
): Lease {
  const now = deps.clock.now()
  return {
    id: deps.ids.newId(),
    taskId: input.taskId,
    holder: input.holder,
    token: nextFencingToken(input.lastToken ?? 0),
    status: 'active',
    startedAt: now,
    expiresAt: now + (ttlMs ?? 24 * 60 * 60 * 1000),
  }
}

/** 租约是否仍有效（active 且未过期） */
export function isLeaseActive(lease: Lease, now: number): boolean {
  return lease.status === 'active' && lease.expiresAt > now
}

/** 放租约：status → released */
export function releaseLease(lease: Lease): Lease {
  return { ...lease, status: 'released' }
}

/** 接管：仅当新 token 更大才允许（防旧会话覆盖新会话） */
export function takeOverLease(lease: Lease, newHolder: string, newToken: number): Lease {
  if (newToken <= lease.token) {
    throw new Error(`接管失败：新 token ${newToken} 不大于当前 ${lease.token}`)
  }
  return { ...lease, holder: newHolder, token: newToken, status: 'taken-over' }
}


/** 续约：延长当前有效租约到期时间（token 不变） */
export function renewLease(lease: Lease, ttlMs: number, clock: Clock): Lease {
  if (lease.status !== 'active') throw new Error('只有生效中的租约可以续约')
  return { ...lease, expiresAt: clock.now() + ttlMs }
}
