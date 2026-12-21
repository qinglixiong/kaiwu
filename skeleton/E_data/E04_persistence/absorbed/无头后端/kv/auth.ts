/**
 * KV 账户面：在热铁盒云函数（或任何只有键值存储的运行面）承载 AuthFacade 端口。
 * 语义与 Better Auth 适配器一致：账号+密码登录、会话、封禁、角色；口令用内核纯 JS 口令原语哈希。
 * 键名只含 ASCII 字母/数字/_/-（热铁盒 KV 约束），值是 JSON 字符串。
 */
import type { AccountView, AuthCapabilities, AuthFacade, AuthSession, MySessionView, PasswordResetHandler } from '../../kernel/ports/auth.ts'
import type { KeyValueStore } from '../../kernel/ports/server.ts'
import { hashPassword, randomToken, verifyPassword, type PasswordRecord } from '../../kernel/defaults/password.ts'

const USER_PREFIX = 'hs_auth_user_'
const SESSION_PREFIX = 'hs_auth_session_'
const RESET_PREFIX = 'hs_auth_reset_'
const SESSION_TTL = 7 * 24 * 60 * 60 * 1000
const RESET_TTL = 30 * 60 * 1000
// 热铁盒云函数 CPU 慢：口令迭代次数压到 1,200（10,000 次实测登录 13~15 秒）；老记录登录成功后自动降轮次重存。
const KV_HASH_ITERATIONS = 1_200
const COOKIE = 'better-auth.session_token'

interface KvUser {
  id: string
  account: string
  email: string
  name: string
  role: string
  banned: boolean
  pending?: boolean
  mustChangePassword?: boolean
  password: PasswordRecord
  createdAt: number
}

interface KvReset {
  userId: string
  email: string
  name: string
  expiresAt: number
}

interface KvSession {
  token: string
  userId: string
  createdAt: number
  expiresAt: number
  /** 会话快照：解析身份只读一条记录；封禁/改角色/改密时由下面统一同步或吊销 */
  account?: string
  email?: string
  name?: string
  role?: string
  mustChangePassword?: boolean
}

function emailOf(account: string): string {
  return account.includes('@') ? account : `${account}@users.local`
}

function nameOf(account: string): string {
  return account.split('@')[0] || account
}

function cookieToken(raw: string): string {
  const pair = raw.split(';').map((s) => s.trim()).find((s) => s.startsWith(`${COOKIE}=`))
  if (!pair) return ''
  try { return decodeURIComponent(pair.slice(COOKIE.length + 1)) } catch { return pair.slice(COOKIE.length + 1) }
}

export function createKvAuthFacade(db: KeyValueStore, opts?: { onPasswordResetRequested?: PasswordResetHandler }): AuthFacade & Required<Omit<AuthCapabilities, 'mfa'>> {
  const users = async (): Promise<KvUser[]> => {
    const keys = (await db.listKeys()).filter((k) => k.startsWith(USER_PREFIX))
    const out: KvUser[] = []
    for (const key of keys) {
      const raw = await db.get(key)
      if (!raw) continue
      try { out.push(JSON.parse(raw) as KvUser) } catch { /* 跳过脏键 */ }
    }
    return out.sort((a, b) => a.createdAt - b.createdAt)
  }

  const findUser = async (id: string): Promise<KvUser | null> => {
    if (!id) return null
    const raw = await db.get(USER_PREFIX + id)
    if (!raw) return null
    try { return JSON.parse(raw) as KvUser } catch { return null }
  }

  const saveUser = (user: KvUser): void => {
    db.set(USER_PREFIX + user.id, JSON.stringify(user))
  }

  const sessions = async (): Promise<KvSession[]> => {
    const keys = (await db.listKeys()).filter((k) => k.startsWith(SESSION_PREFIX))
    const out: KvSession[] = []
    for (const key of keys) {
      const raw = await db.get(key)
      if (!raw) continue
      try { out.push(JSON.parse(raw) as KvSession) } catch { /* 跳过脏键 */ }
    }
    return out
  }

  const readSession = async (cookie: string): Promise<KvSession | null> => {
    const token = cookieToken(cookie)
    if (!token) return null
    const raw = await db.get(SESSION_PREFIX + token)
    if (!raw) return null
    let session: KvSession
    try { session = JSON.parse(raw) as KvSession } catch { return null }
    if (session.expiresAt <= Date.now()) {
      db.delete(SESSION_PREFIX + token)
      return null
    }
    return session
  }

  const currentUser = async (cookie: string): Promise<{ user: KvUser; session: KvSession } | null> => {
    const session = await readSession(cookie)
    if (!session) return null
    const user = await findUser(session.userId)
    if (!user) return null
    return { user, session }
  }

  const revokeAllSessions = async (userId: string): Promise<void> => {
    for (const s of await sessions()) if (s.userId === userId) db.delete(SESSION_PREFIX + s.token)
  }

  const updateSessions = async (userId: string, patch: Partial<KvSession>): Promise<void> => {
    for (const s of await sessions()) {
      if (s.userId !== userId) continue
      db.set(SESSION_PREFIX + s.token, JSON.stringify({ ...s, ...patch }))
    }
  }

  const viewOf = (u: KvUser): AccountView => ({
    id: u.id, account: u.account, email: u.email, name: u.name, role: u.role,
    banned: u.banned, pending: u.pending, mustChangePassword: u.mustChangePassword,
  })

  return {
    async hasUsers() {
      return (await db.listKeys()).some((k) => k.startsWith(USER_PREFIX))
    },
    async initAdmin(account, password, boundEmail) {
      if ((await users()).length > 0) throw new Error('已存在账户，禁止重复初始化')
      if (!account.trim()) throw new Error('账号不能为空')
      if (password.length < 6) throw new Error('密码长度不足')
      const now = Date.now()
      const acct = account.trim()
      const email = boundEmail?.trim().toLowerCase() || emailOf(acct)
      saveUser({
        id: `u_${randomToken(8)}`, account: acct, email, name: nameOf(acct),
        role: 'admin', banned: false, password: hashPassword(password, KV_HASH_ITERATIONS), createdAt: now,
      })
    },
    async login(account, password) {
      const input = account.trim().toLowerCase()
      const user = (await users()).find((u) => u.account.toLowerCase() === input || u.email.toLowerCase() === input)
      if (!user || !verifyPassword(password, user.password)) throw new Error('账号或密码不正确')
      if (user.banned || user.pending) throw new Error('账户已停用')
      if ((user.password.iterations || 0) > KV_HASH_ITERATIONS) {
        saveUser({ ...user, password: hashPassword(password, KV_HASH_ITERATIONS) })
      }
      const now = Date.now()
      const session: KvSession = {
        token: randomToken(24), userId: user.id, createdAt: now, expiresAt: now + SESSION_TTL,
        account: user.account, email: user.email, name: user.name, role: user.role,
        mustChangePassword: user.mustChangePassword,
      }
      db.set(SESSION_PREFIX + session.token, JSON.stringify(session))
      return { status: 'ok' as const, token: session.token, expiresAt: session.expiresAt }
    },
    async resolveSession(cookie) {
      const s = await readSession(cookie)
      if (!s) return null
      if (s.account && s.role) {
        const session: AuthSession = {
          userId: s.userId, email: s.email ?? emailOf(s.account), username: s.account, role: s.role,
          mustChangePassword: s.mustChangePassword,
        }
        return session
      }
      const hit = await currentUser(cookie)
      if (!hit || hit.user.banned || hit.user.pending) return null
      const u = hit.user
      return { userId: u.id, email: u.email, username: u.account, role: u.role, mustChangePassword: u.mustChangePassword }
    },
    async logout(token) {
      if (token) db.delete(SESSION_PREFIX + token)
    },
    selfService: {
    async requestPasswordReset(email, origin) {
      const target = (email ?? '').trim().toLowerCase()
      const user = (await users()).find((u) => u.email.toLowerCase() === target)
      if (!user || user.banned || user.pending) return
      const oldKeys = (await db.listKeys()).filter((k) => k.startsWith(RESET_PREFIX))
      const now = Date.now()
      for (const key of oldKeys) {
        const raw = await db.get(key)
        if (!raw) continue
        try {
          if ((JSON.parse(raw) as KvReset).userId === user.id) db.delete(key)
        } catch { /* 跳过脏键 */ }
      }
      const token = randomToken(24)
      const reset: KvReset = { userId: user.id, email: user.email, name: user.name, expiresAt: now + RESET_TTL }
      db.set(RESET_PREFIX + token, JSON.stringify(reset))
      if (!opts?.onPasswordResetRequested) {
        db.delete(RESET_PREFIX + token)
        throw new Error('未接入密码重置处理器：无法发送重置邮件')
      }
      try {
        await opts.onPasswordResetRequested({ email: user.email, name: user.name, token, origin })
      } catch (error) {
        db.delete(RESET_PREFIX + token)
        throw error
      }
    },
    async resetPassword(token, newPassword) {
      const key = RESET_PREFIX + token
      const raw = token ? await db.get(key) : null
      let reset: KvReset | null = null
      try { reset = raw ? (JSON.parse(raw) as KvReset) : null } catch { reset = null }
      if (!reset || reset.expiresAt <= Date.now()) {
        if (token) db.delete(key)
        throw new Error('重置链接无效或已过期，请重新申请')
      }
      if (newPassword.length < 6) throw new Error('密码至少 6 位')
      const user = await findUser(reset.userId)
      if (!user) {
        db.delete(key)
        throw new Error('重置链接无效：账号不存在')
      }
      saveUser({ ...user, password: hashPassword(newPassword, KV_HASH_ITERATIONS), mustChangePassword: false })
      await revokeAllSessions(user.id)
      db.delete(key)
    },
    async changePassword(cookie, oldPassword, newPassword) {
      const hit = await currentUser(cookie)
      if (!hit) throw new Error('未登录或会话已失效')
      if (!verifyPassword(oldPassword, hit.user.password)) throw new Error('原密码不正确')
      if (newPassword.length < 6) throw new Error('密码至少 6 位')
      saveUser({ ...hit.user, password: hashPassword(newPassword, KV_HASH_ITERATIONS), mustChangePassword: false })
      await revokeAllSessions(hit.user.id)
    },
      async listMySessions(cookie) {
        const cur = await readSession(cookie)
        if (!cur) return []
        const all = (await sessions()).filter((s) => s.userId === cur.userId && s.expiresAt > Date.now())
        return all.sort((a, b) => b.createdAt - a.createdAt).map((s): MySessionView => ({
          id: s.token, createdAt: new Date(s.createdAt).toISOString(), expiresAt: new Date(s.expiresAt).toISOString(),
          current: s.token === cur.token,
        }))
      },
      async revokeOtherSessions(cookie) {
        const cur = await readSession(cookie)
        if (!cur) return
        const all = await sessions()
        for (const s of all) if (s.userId === cur.userId && s.token !== cur.token) db.delete(SESSION_PREFIX + s.token)
      },
    },
    async listUsers() {
      return (await users()).map(viewOf)
    },
    async createUser(_adminCookie, input) {
      const account = input.account.trim()
      if (!account) throw new Error('账号不能为空')
      if ((await users()).some((u) => u.account.toLowerCase() === account.toLowerCase())) throw new Error('账号已存在')
      if (input.password.length < 6) throw new Error('密码长度不足')
      saveUser({
        id: `u_${randomToken(8)}`, account, email: emailOf(account), name: input.name || nameOf(account),
        role: 'member', banned: false, password: hashPassword(input.password, KV_HASH_ITERATIONS), createdAt: Date.now(),
      })
    },
    async setUserPassword(_adminCookie, userId, password) {
      const user = await findUser(userId)
      if (!user) throw new Error('账户不存在')
      if (password.length < 6) throw new Error('密码长度不足')
      saveUser({ ...user, password: hashPassword(password, KV_HASH_ITERATIONS), mustChangePassword: false })
      await updateSessions(userId, { mustChangePassword: false })
    },
    async setBanned(_adminCookie, userId, banned) {
      const user = await findUser(userId)
      if (!user) throw new Error('账户不存在')
      saveUser({ ...user, banned })
      if (banned) await revokeAllSessions(userId)
    },
    accountControl: {
      async setUserRole(_adminCookie, userId, role) {
        const user = await findUser(userId)
        if (!user) throw new Error('账户不存在')
        if (user.role === 'admin' && role !== 'admin') {
          const admins = (await users()).filter((u) => u.role === 'admin' && !u.banned)
          if (admins.length <= 1) throw new Error('至少要保留一个管理员账号')
        }
        saveUser({ ...user, role })
        await updateSessions(userId, { role })
      },
      async setPending(userId, pending) {
        const user = await findUser(userId)
        if (!user) throw new Error('账户不存在')
        saveUser({ ...user, pending, banned: pending ? true : user.banned })
        if (pending) await revokeAllSessions(userId)
      },
      async revokeUserSessions(userId) {
        const all = await sessions()
        for (const s of all) if (s.userId === userId) db.delete(SESSION_PREFIX + s.token)
      },
    },
  }
}
