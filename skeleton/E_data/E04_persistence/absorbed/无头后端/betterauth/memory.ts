/**
 * 内存账户面（测试用）：实现 AuthFacade 端口的最小内存实现，无持久化。
 * 语义与 Better Auth 适配器一致：首账户初始化、邮箱+密码登录、会话解析、封禁。
 */

import type { AccountView, AuthFacade, AuthSession } from '../../kernel/ports/auth.ts'

interface MemAccount {
  id: string
  /** 登录账号：用户名或邮箱 */
  account: string
  password: string
  name: string
  email: string
  role: string
  banned: boolean
}

export function createMemoryAuthFacade(): AuthFacade {
  const accounts: MemAccount[] = []
  const sessions = new Map<string, { userId: string; expiresAt: number }>()
  let seq = 0
  const SESSION_TTL = 7 * 24 * 60 * 60 * 1000

  const me = (a: MemAccount): AccountView => ({ id: a.id, account: a.account, email: a.email, name: a.name, role: a.role, banned: a.banned })

  return {
    async hasUsers() {
      return accounts.length > 0
    },
    async initAdmin(account, password, email) {
      if (accounts.length > 0) throw new Error('已存在账户，禁止重复初始化')
      if (password.length < 6) throw new Error('密码长度不足')
      const acct = account.trim()
      accounts.push({ id: `u${++seq}`, account: acct, email: email?.trim().toLowerCase() || (acct.includes('@') ? acct : `${acct}@users.local`), password, name: acct.split('@')[0] ?? 'admin', role: 'admin', banned: false })
    },
    async login(account, password) {
      const a = accounts.find((x) => x.account === account.trim() || x.email === account.trim().toLowerCase())
      if (!a || a.password !== password) throw new Error('账号或密码不正确')
      if (a.banned) throw new Error('账户已停用')
      const token = `mem-sess-${++seq}`
      const expiresAt = Date.now() + SESSION_TTL
      sessions.set(token, { userId: a.id, expiresAt })
      return { status: 'ok' as const, token, expiresAt }
    },
    async resolveSession(cookie) {
      const token = cookie.split(';').map((s) => s.trim()).find((s) => s.startsWith('better-auth.session_token='))
      if (!token) return null
      const value = decodeURIComponent(token.slice('better-auth.session_token='.length))
      const sess = sessions.get(value)
      if (!sess || sess.expiresAt < Date.now()) return null
      const a = accounts.find((x) => x.id === sess.userId)
      if (!a || a.banned) return null
      const s: AuthSession = { userId: a.id, email: a.email, username: a.account, role: a.role }
      return s
    },
    async logout(token) {
      sessions.delete(token)
    },
    async listUsers() {
      return accounts.map(me)
    },
    async createUser(_adminCookie, input) {
      const account = input.account.trim()
      if (accounts.some((x) => x.account === account)) throw new Error('账号已存在')
      if (input.password.length < 6) throw new Error('密码长度不足')
      accounts.push({ id: `u${++seq}`, account, email: account.includes('@') ? account : `${account}@users.local`, password: input.password, name: input.name || (account.split('@')[0] ?? 'user'), role: 'user', banned: false })
    },
    async setUserPassword(_adminCookie, userId, password) {
      const a = accounts.find((x) => x.id === userId)
      if (!a) throw new Error('账户不存在')
      if (password.length < 6) throw new Error('密码长度不足')
      a.password = password
    },
    async setBanned(_adminCookie, userId, banned) {
      const a = accounts.find((x) => x.id === userId)
      if (!a) throw new Error('账户不存在')
      a.banned = banned
    },
  }
}
