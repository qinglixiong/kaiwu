/**
 * 凭据（纯函数，零 IO、零存储后端）。
 *
 * 存储口径（2026-12-17 拍板）：所有级别一律存明文——驾驶舱是凭据集中登记处，
 * AI 与新设备经 credentials.reveal（凭口令、每次写审计）取用；列表视图一律脱敏。
 * 级别（L1/L2/L3）只表示敏感度与用途，不再决定是否存明文。
 */

import type { Clock } from '@kernel/ports/clock.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'
import type { Credential, CredentialLevel } from './types.ts'

export interface NewCredentialInput {
  name: string
  kind: string
  level: CredentialLevel
  scope: string
  value?: string
  fingerprint?: string
  rotatable?: boolean
  note?: string
}

function normalizeLevel(level: CredentialLevel): CredentialLevel {
  if (level !== 'L1' && level !== 'L2' && level !== 'L3') {
    throw new Error(`未知凭据级别：${String(level)}（只许 L1/L2/L3）`)
  }
  return level
}

/** 建凭据（纯函数）：所有级别都存明文，value 必填。 */
export function createCredential(
  deps: { ids: IdGenerator; clock: Clock },
  input: NewCredentialInput,
): Credential {
  const name = input.name?.trim()
  if (!name) throw new Error('凭据名不能为空')
  const level = normalizeLevel(input.level)
  const scope = (input.scope || 'global').trim()
  const now = deps.clock.now()
  const value = (input.value ?? '').trim()
  if (!value) throw new Error(`凭据必须有明文 value（${name}）`)
  return {
    id: deps.ids.newId(), name, kind: (input.kind || '未分类').trim(), level, scope,
    value, fingerprint: input.fingerprint?.trim() || undefined,
    rotatable: input.rotatable ?? (level !== 'L1'), note: input.note?.trim() || undefined,
    createdAt: now, updatedAt: now,
  }
}

/** 更新凭据：换值即记 rotatedAt；值不能清空（要废止请走轮换）。 */
export function updateCredential(prev: Credential, patch: Partial<NewCredentialInput>, clock: Clock): Credential {
  const level = normalizeLevel(patch.level ?? prev.level)
  const value = patch.value !== undefined ? patch.value.trim() : prev.value
  if (!value) throw new Error(`凭据必须有明文 value（${prev.name}）`)
  return {
    ...prev,
    name: patch.name?.trim() ?? prev.name,
    kind: patch.kind?.trim() ?? prev.kind,
    level,
    scope: patch.scope?.trim() ?? prev.scope,
    value,
    fingerprint: patch.fingerprint ?? prev.fingerprint,
    rotatable: patch.rotatable ?? prev.rotatable,
    note: patch.note ?? prev.note,
    rotatedAt: patch.value !== undefined ? clock.now() : prev.rotatedAt,
    updatedAt: clock.now(),
  }
}

/** 列表下视图：一律脱敏（value 恒为空）；明文只走 credentials.reveal（凭口令、写审计）。 */
export interface CredentialView {
  id: string
  name: string
  kind: string
  level: CredentialLevel
  scope: string
  /** 列表视图恒为空；明文经 credentials.reveal 取用 */
  value: string
  fingerprint?: string
  hint?: string
}

export function publicView(c: Credential): CredentialView {
  const base = { id: c.id, name: c.name, kind: c.kind, level: c.level, scope: c.scope, fingerprint: c.fingerprint }
  return {
    ...base,
    value: '',
    hint: c.value ? '明文已存：按口令经 credentials.reveal 取用（每次写审计）' : '未存明文：需先轮换写入',
  }
}

/** 是否可被指定 scope 的下发请求看到（global 全局可见；project:<id> 仅本项目）。 */
export function visibleTo(c: Credential, scope: string): boolean {
  if (c.scope === 'global') return true
  return c.scope === scope
}
