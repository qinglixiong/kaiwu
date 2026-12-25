/**
 * F04 认证 · KV 后端全功能适配器（Better Auth 兼容门面，存储落 KV）。
 * 与 betterauth 适配器同契约、同口径、同 Cookie 名；差异仅在持久化存储经 KV db 写入。
 */
import { createBetterAuthFacade } from './betterauth.mjs';
import { createKvAuthStore } from './kv-store.mjs';

/**
 * @param {{
 *   db?: object, kvPrefix?: string,
 *   clock?: {now: () => number}, id?: {newId: () => string}, random?: {hex: (n?: number) => string},
 *   passwordHasher?: any, passwordIterations?: number, rolePermissions?: Record<string, string[]>,
 *   onAudit?: (action: string, label: string) => void | Promise<void>,
 *   onPasswordResetRequested?: (event: object) => void | Promise<void>,
 *   store?: ReturnType<typeof createKvAuthStore>,
 * }} [options]
 */
export function createKvAuthFacade(options = {}) {
  const store = options.store || createKvAuthStore({ db: options.db, prefix: options.kvPrefix });
  return createBetterAuthFacade({ ...options, store });
}
