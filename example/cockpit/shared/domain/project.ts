/**
 * 项目档案（登记 / 身份）——纯函数，零 IO。
 * 一个项目从立项起，只登记“它是什么、代码在哪里”：标识、名称、简介、仓库地址。
 */

import type { Clock } from '@kernel/ports/clock.ts'
import type { Project } from './types.ts'

/** 项目标识（slug）合法性：小写字母/数字/横线/下划线，最长 40 位 */
export function isProjectIdValid(id: string): boolean {
  return /^[a-z0-9][a-z0-9_-]{0,39}$/.test(id)
}

/** 运行凭证长度：32 位，人工不可能猜中 */
export const RUNTIME_ID_LENGTH = 32

const RUNTIME_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz'

/** 把随机字节编码成运行凭证（纯函数，字节由调用方提供，便于测试固定） */
export function encodeRuntimeId(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < RUNTIME_ID_LENGTH; i++) {
    out += RUNTIME_ALPHABET[(bytes[i % bytes.length] ?? 0) % RUNTIME_ALPHABET.length]
  }
  return out
}

/** 运行凭证是否合法：32 位小写字母数字 */
export function isRuntimeIdValid(id: string): boolean {
  return new RegExp(`^[0-9a-z]{${RUNTIME_ID_LENGTH}}$`).test(id)
}

export interface NewProjectInput {
  /**
   * 项目标识（slug），唯一。缺省时由 ids.newId() 生成——"用户只给名字、驾驶舱发 ID"的接轨流程。
   * 显式传 id 用于已有项目按约定 slug 登记。
   */
  id?: string
  name: string
  summary?: string
  /**
   * 乐观并发前置条件（可选）：带已登记标识做更新时，若库里的 updatedAt 与它不一致，
   * 说明别人先改过——拒绝覆盖并提示刷新，不玩"最后写赢"。
   */
  expectedUpdatedAt?: number
  /** 仓库地址（跨设备 clone 的唯一入口） */
  repo?: string
  /** 运行凭证；缺省由 ids 生成（测试与旧数据兜底，正式登记由服务层给 32 位随机串） */
  runtimeId?: string
  /** 授权到期时间（毫秒） */
  expiresAt?: number
}

/** 建项目档案（纯函数）：只保留项目身份与仓库地址；id 缺省时由 ids 生成。 */
export function createProject(deps: { clock: Clock; ids?: import('@kernel/ports/id.ts').IdGenerator }, input: NewProjectInput): Project {
  const id = input.id ?? deps.ids?.newId()
  if (!id || !isProjectIdValid(id)) {
    throw new Error(`项目标识不合法：${String(id)}（小写字母/数字/横线/下划线，最长 40 位）`)
  }
  if (!input.name.trim()) throw new Error('项目名称不能为空')
  const now = deps.clock.now()
  return {
    id,
    name: input.name.trim(),
    summary: input.summary ?? '',
    repo: input.repo ?? '',
    runtimeId: input.runtimeId ?? deps.ids?.newId() ?? id,
    expiresAt: input.expiresAt,
    createdAt: now,
    updatedAt: now,
  }
}
