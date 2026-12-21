/**
 * 鉴权领域纯逻辑（零 IO）：会话与 AI 口令的时效判定。
 * 规划口径：AI 口令不分权限、不限制项目，唯一约束是"时效"。
 */

/** 管理会话有效期：7 天 */
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000

/** AI 口令有效期上限：365 天 */
export const MAX_TOKEN_TTL_MS = 365 * 24 * 60 * 60 * 1000

/** 口令默认有效期：7 天 */
export const DEFAULT_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000

export interface SessionRecord {
  /** 会话标识（Cookie 值） */
  id: string
  createdAt: number
  expiresAt: number
}

export interface AiToken {
  /** 口令凭据本身：新令牌存 sha256 哈希（`sha256:<hex>`），历史明文行在首次使用时原地升级 */
  token: string
  /** 展示用前缀（如 `hs_auth_ab12…`）：列表只给前缀，明文只在创建那一次返回 */
  prefix?: string
  note: string
  createdAt: number
  expiresAt: number
  /** 读写范围：read = 只读（禁止一切 audit=write 的动作），write = 可写（默认） */
  scope?: 'read' | 'write'
  /** 最近一次使用时间：用于识别"僵尸令牌"和长期未轮换的凭据 */
  lastUsedAt?: number
}

/** 把任意 ttl 收敛到 [60 秒, 365 天]，非法值回落默认 7 天 */
export function normalizeTokenTtl(ttlMs?: number): number {
  if (!ttlMs || !Number.isFinite(ttlMs)) return DEFAULT_TOKEN_TTL_MS
  return Math.min(Math.max(ttlMs, 60_000), MAX_TOKEN_TTL_MS)
}

export function isActive(record: { expiresAt: number }, now: number): boolean {
  return record.expiresAt > now
}

/** 剩余时长（毫秒），已过期返回 0 */
export function remainingMs(record: { expiresAt: number }, now: number): number {
  return Math.max(0, record.expiresAt - now)
}
