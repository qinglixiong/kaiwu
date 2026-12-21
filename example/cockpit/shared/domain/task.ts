/**
 * 任务状态机（纯函数，零 IO）。
 * 复用 kernel/domain/state-machine 的 canTransition/assertTransition。
 * 停滞阈值（状态越接近"正在做"，允许原地停留越短）见 lease.ts 的 STALE_MS。
 */

import {
  assertTransition,
  canTransition,
  type TransitionMap,
} from '@kernel/domain/state-machine.ts'
import type { Clock } from '@kernel/ports/clock.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'
import type { Face, Task, TaskStatus } from './types.ts'

export const TASK_TRANSITIONS: TransitionMap<TaskStatus> = {
  ready: ['doing', 'archived'],
  doing: ['verifying', 'ready', 'done', 'blocked'],
  verifying: ['done', 'doing', 'blocked'],
  done: ['archived', 'doing'],
  blocked: ['doing', 'archived'],
  archived: [],
}

/** 是否允许 from → to */
export function canMoveTask(from: TaskStatus, to: TaskStatus): boolean {
  return canTransition(TASK_TRANSITIONS, from, to)
}

/** 不合法即抛错 */
export function assertMoveTask(from: TaskStatus, to: TaskStatus): void {
  assertTransition(TASK_TRANSITIONS, from, to, '任务状态迁移')
}

export interface NewTaskInput {
  projectId: string
  goal: string
  /** 分拣：哪一面；缺省 project */
  face?: Face
  /** 工作范围边界（兼容旧输入 boundary） */
  scope?: string
  boundary?: string
  branch?: string
  resources?: string
  dependsOn?: string[]
  acceptance?: string
  nextStep?: string
  createdBy?: string
}

/** 建任务卡（纯函数）：初始状态 ready，无持有者 */
export function createTask(deps: { ids: IdGenerator; clock: Clock }, input: NewTaskInput): Task {
  const goal = input.goal.trim()
  if (!goal) throw new Error('任务目标不能为空')
  const now = deps.clock.now()
  const scope = input.scope?.trim() || input.boundary?.trim() || undefined
  return {
    id: deps.ids.newId(),
    projectId: input.projectId,
    goal,
    face: input.face ?? 'project',
    scope,
    boundary: scope,
    branch: input.branch?.trim() || undefined,
    resources: input.resources?.trim() || undefined,
    dependsOn: input.dependsOn?.length ? [...input.dependsOn] : undefined,
    acceptance: input.acceptance?.trim() || undefined,
    nextStep: input.nextStep?.trim() || undefined,
    createdBy: input.createdBy?.trim() || undefined,
    status: 'ready',
    createdAt: now,
    updatedAt: now,
  }
}
