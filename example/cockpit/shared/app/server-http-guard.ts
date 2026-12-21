/**
 * 入口级请求防护（从 server-api 拆出，控制文件行数）：
 *  - 同源校验（CSRF 兜底）：浏览器跨站写请求一定带 Origin，与本服务来源不一致就拒绝；
 *  - 固定窗口限流：登录、找回密码、令牌重置、邀请等可被反复触发的入口共用一份计数（落 KV）。
 * 只做"放不放行"，不认识任何业务动作。
 */
import type { Clock } from '@kernel/ports/clock.ts'
import type { KeyValueStore, NormalizedRequest } from '@kernel/ports/server.ts'
import { crossOrigin } from '@kernel/domain/http-origin.ts'
import { consumeRate, type RateState } from '@kernel/domain/rate-limit.ts'

export interface RateVerdict {
  allowed: boolean
  retryAfterSec: number
}

export interface RequestGuard {
  assertSameOrigin(req: NormalizedRequest): void
  hit(name: string, limit: number, windowMs: number, key: string): Promise<RateVerdict>
  reset(name: string, key: string): Promise<void>
}

function httpFail(status: number, message: string): Error {
  return Object.assign(new Error(message), { status })
}

export function createRequestGuard(deps: {
  db: KeyValueStore
  clock: Clock
  /** 额外放行的来源（如一体化开发的 5173），生产同源部署不需要 */
  extraOrigins?: readonly string[]
}): RequestGuard {
  const extra = new Set(deps.extraOrigins ?? [])

  return {
    assertSameOrigin(req) {
      if (req.method === 'GET' || req.method === 'HEAD') return
      const bad = crossOrigin(req.headers)
      if (!bad || extra.has(bad)) return
      const host = String(req.headers['host'] ?? '')
      const localHost = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)
      // 本机开发：vite(5173) 直连或代理到入口端口属同机跨端口，不视为跨站
      if (localHost && /^http:\/\/(localhost|127\.0\.0\.1):5173$/.test(bad)) return
      throw httpFail(403, '跨站请求被拒绝：来源与该服务不一致')
    },

    async hit(name, limit, windowMs, key) {
      const bucket = `rl:${name}:${key}`
      let state: RateState | undefined
      try {
        const raw = await deps.db.get(bucket)
        if (raw) state = JSON.parse(raw) as RateState
      } catch {
        state = undefined
      }
      const decision = consumeRate(state, deps.clock.now(), limit, windowMs)
      try {
        await deps.db.set(bucket, JSON.stringify(decision.state))
      } catch {
        // 计数写失败不阻断主流程；下个窗口会重新计数
      }
      return { allowed: decision.allowed, retryAfterSec: decision.retryAfterSec }
    },

    async reset(name, key) {
      try {
        await deps.db.delete(`rl:${name}:${key}`)
      } catch {
        // 同上
      }
    },
  }
}