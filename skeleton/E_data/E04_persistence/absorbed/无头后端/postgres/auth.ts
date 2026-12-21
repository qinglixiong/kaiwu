/**
 * 认证适配器（胶水）：用 Better Auth 实现 AuthService 端口。
 * 依赖：pnpm install（better-auth）。Better Auth 是 2026 年的新默认：MIT、自托管、存你自己库。
 *
 * 关键：业务只认 AuthService 端口；换认证库 = 换这个适配器。
 */

import type { AuthService, Session } from '../../kernel/ports/auth.ts'

/** 把 Better Auth 的能力收窄成我们的 AuthService 端口形状 */
export function createBetterAuthAdapter(deps: {
  /** Better Auth 实例（auth.api.* 走服务端、不受限流，生产请走 HTTP handler） */
  auth: {
    api: {
      signInEmail: (input: { body: { email: string; password: string } }) => Promise<{
        data?: { user?: { id: string }; token?: string }
      }>
      getSession: (input: { headers: Headers }) => Promise<{ data?: { user?: { id: string } } }>
      signOut: (input: { headers: Headers }) => Promise<unknown>
    }
  }
}): AuthService {
  return {
    async login({ email, password }) {
      const res = await deps.auth.api.signInEmail({ body: { email, password } })
      if (!res.data?.token) return null
      return {
        userId: res.data.user?.id ?? '',
        token: res.data.token,
        expiresAt: 0, // 由 Better Auth 会话表管理过期
      } satisfies Session
    },
    async resolveSession(token) {
      const res = await deps.auth.api.getSession({ headers: new Headers({ cookie: token }) })
      return res.data?.user ? { userId: res.data.user.id } : null
    },
    async logout(token) {
      await deps.auth.api.signOut({ headers: new Headers({ cookie: token }) })
    },
    async can(_userId, _permission) {
      // 权限点判定是业务规则，放 kernel/domain/permission.ts；这里只做会话到用户 id 的映射。
      // 完整实现：查出用户角色/权限点后调用 core 的 permissionGranted。
      return false
    },
  }
}
