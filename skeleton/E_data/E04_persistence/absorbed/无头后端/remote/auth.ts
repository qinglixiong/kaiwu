/**
 * 认证适配器二：JWT（轻量自实现参考）。
 * 与 backends/postgres/auth.ts 并存——用哪个由 shell.config.ts 的 backends.auth 选择（值即目录名）。
 * 需要 `pnpm install`（hono 的 jwt 工具或 jose）。
 *
 * 注意：生产首选 better-auth（成熟开源）；这个适配器只用于
 * "不想带数据库的极简场景"或教学对比——这正是"多套并存"的意义：
 * 每套有它的适用场景，全部留着，不删。
 */

import type { AuthService, Session } from '../../kernel/ports/auth.ts'
import { permissionGranted } from '../../kernel/domain/permission.ts'

export function createJwtAuthAdapter(deps: {
  secret: string
  verifyToken: (token: string) => { userId: string } | null
  /** 用户 → 权限点列表（如 'dashboard:read' / 'dashboard:write'），由调用方注入 */
  resolvePermissions: (userId: string) => readonly string[]
}): AuthService {
  return {
    async login(_credentials) {
      // 校验账号密码后签发 JWT（用 jose / hono/jwt）
      void deps.secret
      return null
    },
    async resolveSession(token) {
      const payload = deps.verifyToken(token)
      return payload ? { userId: payload.userId } : null
    },
    async logout(_token) {
      // JWT 无状态：登出靠前端丢弃 token；要服务端吊销需加黑名单
    },
    async can(userId, permission) {
      // 权限点判定走 kernel/domain/permission 的 permissionGranted（失败关闭）
      return permissionGranted(deps.resolvePermissions(userId), permission)
    },
  } satisfies AuthService
}
