/**
 * 远程服务客户端（组合根）：把服务方法的调用转成 HTTP 动作。
 * 只认内核端口的管理接口与通用远程代理，不 import 任何具体业务模块——模块可删。
 */

import type { ApiCaller } from '../../../kernel/ports/admin-caller.ts'
import type { AdminApi, AuditQuery, AuditView, MeState, TokenView } from '../../../kernel/ports/admin.ts'
import type { AccountView } from '../../../kernel/ports/auth.ts'
import type { RemoteService } from '../../../kernel/ports/runtime.ts'
import type { RemoteCachePolicy, RemoteReadCacheRule } from '../../../kernel/ports/assembly.ts'
import { createCachedRpcCaller, createRemoteReadCache, stableCacheKey } from './cache.ts'
import { perfNow, recordPerf } from '../../../kernel/domain/perf.ts'

export type { ApiCaller } from '../../../kernel/ports/admin-caller.ts'
export type { AdminApi, MeState, TokenView } from '../../../kernel/ports/admin.ts'
export type { AccountView } from '../../../kernel/ports/auth.ts'

export interface ApiCallerOptions {
  /** 单次请求超时（毫秒）；超时后中止并给出可重试提示，避免页面永远停在加载中 */
  timeoutMs?: number
  /** 429/5xx 重试等待基数（毫秒），测试可调小 */
  retryDelayMs?: number
}

export function createApiCaller(apiUrl: string, options: ApiCallerOptions = {}): ApiCaller {
  const timeoutMs = options.timeoutMs ?? 15_000
  const retryDelayMs = options.retryDelayMs ?? 800
  return async (action, body = {}) => {
    const startedAt = perfNow()
    try {
      return await sendAction(apiUrl, action, body, timeoutMs, retryDelayMs)
    } finally {
      recordPerf({ name: 'rpc', ms: perfNow() - startedAt, detail: action })
    }
  }
}

async function sendAction(
  apiUrl: string,
  action: string,
  body: Record<string, unknown>,
  timeoutMs: number,
  retryDelayMs: number,
): Promise<unknown> {
  let lastError = ''
  for (let attempt = 0; attempt < 3; attempt++) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    let res: Response
    try {
      res = await fetch(`${apiUrl}?action=${encodeURIComponent(action)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(body),
        signal: controller.signal,
      })
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error(`请求超时（${Math.round(timeoutMs / 1000)} 秒），请检查网络后重试`)
      }
      throw new Error('网络异常，请检查网络后重试')
    } finally {
      clearTimeout(timer)
    }
    const text = await res.text()
    // 热铁盒有请求频率限制：429 时退避重试，避免界面被瞬时限流打断。
    if (res.status === 429 && attempt < 2) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs * (attempt + 1)))
      continue
    }
    let data: unknown = {}
    try {
      data = text ? JSON.parse(text) : {}
    } catch {
      data = { error: text }
    }
    if (!res.ok) {
      lastError = (data as { error?: string })?.error || `请求失败（${res.status}）`
      // 只对限流/服务端临时错误重试；密码错误、参数错误应立即返回。
      if ((res.status === 429 || res.status >= 500) && attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs))
        continue
      }
      throw new Error(lastError)
    }
    return data
  }
  throw new Error(lastError || '请求失败')
}

/**
 * methods 由入口从生成物传入（DASHBOARD_RPC_METHODS 单源）：地基不手抄业务方法名，杜绝新增方法漂移。
 * 缓存策略同样由项目声明（generated 汇总），地基只提供通用读缓存与写后失效能力。
 */
export function createRemoteDashboard(
  call: ApiCaller,
  methods: readonly string[],
  cachePolicy?: RemoteCachePolicy,
): RemoteService {
  const callRpc = async (method: string, args: unknown[]) => {
    const data = (await call('rpc', { method, args })) as { result?: unknown }
    return data.result
  }
  const cachedCall = createCachedRpcCaller(callRpc, cachePolicy)
  const proxy: RemoteService = {}
  for (const method of methods) {
    proxy[method] = (...args) => cachedCall(method, args)
  }
  return proxy
}

// ---------- 管理端（账户登录 / AI 令牌） ----------

/** 管理端读缓存策略：读多写少的后台列表短时缓存；密码/令牌等敏感动作不缓存。 */
const ADMIN_CACHE_READS: Record<string, RemoteReadCacheRule> = {
  me: { ttlMs: 15_000 },
  'accounts.list': { ttlMs: 10_000, staleMs: 60_000 },
  'audit.list': { ttlMs: 10_000, staleMs: 30_000 },
  'settings.get': { ttlMs: 60_000, staleMs: 300_000 },
  'roles.list': { ttlMs: 60_000, staleMs: 300_000 },
  'adapters.list': { ttlMs: 300_000, staleMs: 1_800_000 },
  projects: { ttlMs: 30_000, staleMs: 300_000 },
  'sessions.list': { ttlMs: 10_000, staleMs: 60_000 },
  'relations.list': { ttlMs: 5_000, staleMs: 30_000 },
}

const ADMIN_CACHE_WRITES: Record<string, readonly string[] | '*'> = {
  setup: '*',
  login: '*',
  logout: '*',
  'auth.mfa': '*',
  'auth.mfa.enable': ['me', 'sessions.list', 'audit.list'],
  'auth.mfa.confirm': ['me', 'sessions.list', 'audit.list'],
  'auth.mfa.disable': ['me', 'sessions.list', 'audit.list'],
  'auth.changePassword': '*',
  'accounts.create': ['me', 'accounts.list', 'sessions.list', 'audit.list'],
  'accounts.password': ['accounts.list', 'audit.list'],
  'accounts.ban': ['accounts.list', 'sessions.list', 'audit.list'],
  'accounts.setRole': ['me', 'accounts.list', 'roles.list', 'audit.list'],
  'accounts.invite': ['accounts.list', 'audit.list'],
  'accounts.approve': ['accounts.list', 'audit.list'],
  'accounts.reject': ['accounts.list', 'audit.list'],
  'accounts.revoke': ['accounts.list', 'sessions.list', 'audit.list'],
  'accounts.resetPassword': ['accounts.list', 'audit.list'],
  'relations.set': ['relations.list', 'audit.list'],
  'roles.upsert': ['me', 'roles.list', 'accounts.list', 'audit.list'],
  'roles.remove': ['me', 'roles.list', 'accounts.list', 'audit.list'],
  'settings.update': ['settings.get', 'audit.list'],
  'tokens.create': ['tokens.list', 'audit.list'],
  'tokens.revoke': ['tokens.list', 'audit.list'],
}

export function createAdminApi(call: ApiCaller, apiUrl: string): AdminApi {
  const cache = createRemoteReadCache()
  const invoke = async <T>(action: string, body: Record<string, unknown> = {}): Promise<T> => {
    const rule = ADMIN_CACHE_READS[action]
    if (rule) return cache.read(action, stableCacheKey(body), () => call(action, body) as Promise<T>, rule)
    const targets = ADMIN_CACHE_WRITES[action]
    const result = (await call(action, body)) as T
    if (targets === '*') cache.invalidate()
    else if (targets) for (const target of targets) cache.invalidate(target)
    return result
  }
  void apiUrl
  return {
    me: () => invoke<MeState>('me'),
    async initAdmin(bootstrap, account, password, email) {
      await invoke('setup', { bootstrap, account, password, email })
    },
    async requestPasswordReset(email) {
      await invoke('auth.forgot', { email })
    },
    async resetPassword(token, newPassword) {
      await invoke('auth.reset', { token, newPassword })
    },
    async login(account, password) {
      const out = (await invoke('login', { account, password })) as { twoFactorRequired?: boolean } | null
      return { twoFactorRequired: Boolean(out?.twoFactorRequired) }
    },
    async verifyMfa(code, account) {
      await invoke('auth.mfa', { code, account })
    },
    async enableTwoFactor(password) {
      const out = (await invoke('auth.mfa.enable', { password })) as { totpURI: string; backupCodes: string[] }
      return { totpURI: out.totpURI, backupCodes: out.backupCodes }
    },
    async confirmTwoFactor(code) {
      await invoke('auth.mfa.confirm', { code })
    },
    async disableTwoFactor(password) {
      await invoke('auth.mfa.disable', { password })
    },
    async logout() {
      await invoke('logout')
    },
    async listAccounts() {
      const data = (await invoke('accounts.list')) as { accounts: AccountView[] }
      return data.accounts
    },
    async createAccount(input) {
      await invoke('accounts.create', input)
    },
    async setAccountPassword(userId, password) {
      await invoke('accounts.password', { userId, password })
    },
    async setAccountBanned(userId, banned) {
      await invoke('accounts.ban', { userId, banned })
    },
    async changePassword(oldPassword, newPassword) {
      await invoke('auth.changePassword', { oldPassword, newPassword })
    },
    async listTokens() {
      const data = (await invoke('tokens.list')) as { tokens: TokenView[] }
      return data.tokens
    },
    async createToken(input) {
      return (await invoke('tokens.create', { ttlMs: input.ttlMs, note: input.note })) as TokenView
    },
    async revokeToken(token) {
      await invoke('tokens.revoke', { token })
    },
    async listAudit(query?: AuditQuery) {
      const data = (await invoke('audit.list', { ...(query ?? {}) })) as { entries: AuditView[] }
      return data.entries
    },
    // ---- 平台账号体系 ----
    async getSettings() {
      return (await invoke('settings.get')) as Awaited<ReturnType<AdminApi['getSettings']>>
    },
    async updateSettings(patch) {
      return (await invoke('settings.update', { ...patch })) as { policy: import('../../../kernel/ports/admin.ts').PolicyView }
    },
    async listRoles() {
      return (await invoke('roles.list')) as Awaited<ReturnType<AdminApi['listRoles']>>
    },
    async upsertRole(input) {
      return (await invoke('roles.upsert', { ...input })) as { role: import('../../../kernel/ports/admin.ts').RoleDetailView }
    },
    async removeRole(key) {
      await invoke('roles.remove', { key })
    },
    async inviteAccount(input) {
      return (await invoke('accounts.invite', { ...input })) as import('../../../kernel/ports/admin.ts').AccountOpResult
    },
    async setAccountRole(userId, role) {
      await invoke('accounts.setRole', { userId, role })
    },
    async resetAccountPassword(userId) {
      return (await invoke('accounts.resetPassword', { userId })) as import('../../../kernel/ports/admin.ts').AccountOpResult
    },
    async revokeAccountSessions(userId) {
      await invoke('accounts.revoke', { userId })
    },
    async approveAccount(userId) {
      await invoke('accounts.approve', { userId })
    },
    async rejectAccount(userId) {
      await invoke('accounts.reject', { userId })
    },
    async registerAccount(input) {
      return (await invoke('auth.register', { ...input })) as { ok: boolean; mode: string }
    },
    async listSessions() {
      const data = (await invoke('sessions.list')) as { sessions: import('../../../kernel/ports/auth.ts').MySessionView[] }
      return data.sessions
    },
    async revokeOtherSessions() {
      await invoke('sessions.revokeOthers')
    },
    // ---- 服务适配器目录（只读；项目服务在项目工作台管理） ----
    async listAdapters() {
      return (await invoke('adapters.list')) as Awaited<ReturnType<AdminApi['listAdapters']>>
    },
    async listRelations(userId, relation, type) {
      const data = (await invoke('relations.list', { userId, relation, type })) as { ids: string[] }
      return data.ids
    },
    async setRelations(userId, relation, type, ids) {
      const data = (await invoke('relations.set', { userId, relation, type, ids })) as { ids: string[] }
      return data.ids
    },
    async listProjects() {
      const data = (await invoke('projects')) as { projects: import('../../../kernel/ports/admin.ts').ProjectItemView[] }
      return data.projects
    },
  }
}
