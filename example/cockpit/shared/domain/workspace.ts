/**
 * 工作区（多设备 / 多会话协作）——纯函数，零 IO。
 * 每个设备/环境登记一个工作区："我是谁、在哪个分支、在改什么"。
 * 别的会话开工前看简报，就知道"别人改到哪了、有没有人在动同一处"。
 */

import type { Clock } from '@kernel/ports/clock.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'
import type { Workspace } from './types.ts'

/** 工作区超时（毫秒）：多久没活动算"已离开" */
export const WORKSPACE_STALE_MS = 6 * 60 * 60 * 1000 // 6 小时

export interface CheckinInput {
  projectId: string
  /** 工作区标识（一个文件夹一个，如 "mac-a1b2"） */
  id: string
  device: string
  branch: string
  doing: string
  sessions: number
}

/** 登记工作区（纯函数）：更新活动时间，标记在场 */
export function checkinWorkspace(
  deps: { clock: Clock },
  input: CheckinInput,
): Workspace {
  const now = deps.clock.now()
  return {
    id: input.id,
    projectId: input.projectId,
    device: input.device,
    branch: input.branch,
    doing: input.doing,
    sessions: input.sessions,
    seen: now,
    left: false,
  }
}

/** 工作区是否"已离开"（显式离开 或 超时未活动） */
export function isWorkspaceStale(ws: Workspace, now: number): boolean {
  return ws.left || now - ws.seen > WORKSPACE_STALE_MS
}

/** 标记离开（纯函数） */
export function markLeft(ws: Workspace): Workspace {
  return { ...ws, left: true, seen: ws.seen }
}
