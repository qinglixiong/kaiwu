/**
 * 管理端端口（登录 / 口令 / 令牌）：平台侧能力，实现在远程适配器，消费在模块视图。
 * 放内核端口层，避免组合根与适配器 import 具体业务模块——模块可删的前提。
 */

import type { AccountView, MySessionView } from './auth.ts'
import type { AdapterDescriptor } from './service-adapter.ts'
import type { AuditEvent, AuditQuery } from '../domain/audit.ts'

export type { AccountView } from './auth.ts'

export interface ChannelStatus {
  email: { available: boolean; service?: string }
  sms: { available: boolean; service?: string }
}

export interface MeState {
  authenticated: boolean
  initialized: boolean
  kind?: 'session' | 'token'
  label?: string
  /** 会话角色 key（admin / member / viewer / 自定义；token 通道缺省） */
  role?: string
  mustChangePassword?: boolean
  /** 当前账号的权限点（'*' = 全部） */
  permissions?: string[]
  registrationMode?: 'closed' | 'approval' | 'open'
  channels?: ChannelStatus
  /** 两步验证：available = 当前认证适配器具备该能力；enabled = 当前登录账号已开启 */
  mfa?: { available: boolean; enabled: boolean }
}

/** 登录第一步结果：账号开了两步验证时尚未建立会话，需继续提交验证码 */
export interface LoginOutcome {
  twoFactorRequired: boolean
}

export interface PolicyView {
  projectId: string
  registrationMode: 'closed' | 'approval' | 'open'
  emailMode: 'off' | 'optional' | 'required'
  phoneMode: 'off' | 'optional' | 'required'
  securityQuestion: boolean
  updatedAt: number
}

export interface PermissionView { key: string; label: string; group: string }
export interface RoleDetailView { key: string; name: string; description: string; builtin: boolean; permissions: string[] }

export interface ProjectItemView { id: string; name: string; projectType?: string }

export interface AccountOpResult { ok: boolean; mode?: 'email' | 'password'; userId?: string; initialPassword?: string }

export interface TokenView {
  token: string
  note: string
  createdAt: number
  expiresAt: number
  remainingMs: number
  active: boolean
}

/** 审计事件视图：与内核 domain/audit.ts 同一模型（who/what/when/where/target/outcome/requestId） */
export type AuditView = AuditEvent
export type { AuditQuery }

export interface AdminApi {
  me(): Promise<MeState>
  /** 首次初始化：部署口令 + 创建首个管理员账户（账号=用户名或邮箱，email=找回密码的绑定邮箱） */
  initAdmin(bootstrap: string, account: string, password: string, email?: string): Promise<void>
  /** 申请找回密码：向绑定邮箱发送重置链接 */
  requestPasswordReset(email: string): Promise<void>
  /** 用邮箱里的一次性 token 设置新密码 */
  resetPassword(token: string, newPassword: string): Promise<void>
  /** 账号密码登录（会话 Cookie 由服务端写入）；返回是否还要走两步验证 */
  login(account: string, password: string): Promise<LoginOutcome>
  /** 登录第二步：提交验证器 6 位码或一次性备份码（挑战凭据在 Cookie 里），成功即写会话 Cookie */
  verifyMfa(code: string, account?: string): Promise<void>
  /** 两步验证自助管理（当前会话）：校验密码 → 返回 otpauth:// 链接与一次性备份码；确认后需 confirmTwoFactor 激活 */
  enableTwoFactor(password: string): Promise<{ totpURI: string; backupCodes: string[] }>
  /** 用一次有效验证码确认激活两步验证 */
  confirmTwoFactor(code: string): Promise<void>
  /** 关闭两步验证（校验密码） */
  disableTwoFactor(password: string): Promise<void>
  logout(): Promise<void>
  /** 自助改密：当前会话身份，校验原密码（Better Auth 原生端点） */
  changePassword(oldPassword: string, newPassword: string): Promise<void>
  /** 账户管理（管理员） */
  listAccounts(): Promise<AccountView[]>
  createAccount(input: { account: string; password: string; name?: string }): Promise<void>
  setAccountPassword(userId: string, password: string): Promise<void>
  setAccountBanned(userId: string, banned: boolean): Promise<void>
  listTokens(): Promise<TokenView[]>
  createToken(input: { ttlMs: number; note?: string }): Promise<TokenView>
  revokeToken(token: string): Promise<void>
  /** 审计日志：按 projectId/action/actor/outcome/requestId/from/to 过滤，倒序分页（最多 500 条） */
  listAudit(query?: AuditQuery): Promise<AuditView[]>
  // ---- 平台账号体系：设置 / 角色 / 邀请审批 / 我的会话 ----
  getSettings(): Promise<{ policy: PolicyView; channels: ChannelStatus }>
  updateSettings(patch: Partial<Pick<PolicyView, 'registrationMode' | 'emailMode' | 'phoneMode' | 'securityQuestion'>>): Promise<{ policy: PolicyView }>
  listRoles(): Promise<{ roles: RoleDetailView[]; permissions: PermissionView[] }>
  upsertRole(input: { key: string; name: string; description?: string; permissions: string[] }): Promise<{ role: RoleDetailView }>
  removeRole(key: string): Promise<void>
  inviteAccount(input: { email: string; name?: string; role?: string }): Promise<AccountOpResult>
  setAccountRole(userId: string, role: string): Promise<void>
  resetAccountPassword(userId: string): Promise<AccountOpResult>
  revokeAccountSessions(userId: string): Promise<void>
  approveAccount(userId: string): Promise<void>
  rejectAccount(userId: string): Promise<void>
  registerAccount(input: { email: string; password: string; name?: string }): Promise<{ ok: boolean; mode: string }>
  listSessions(): Promise<MySessionView[]>
  revokeOtherSessions(): Promise<void>
  // ---- 服务适配器目录（只读；项目服务在项目内按项目子表管理） ----
  listAdapters(): Promise<{ capabilities: PermissionLike[]; adapters: AdapterDescriptor[] }>
  listProjects(): Promise<ProjectItemView[]>
  // ---- 通用关系（元组）：subject = 该账号；type 是对象类型前缀（如 project），壳不认识业务词 ----
  /** 某账号在某关系、某对象类型下挂的标识（如 relation='member', type='project' → ['p-001']） */
  listRelations(userId: string, relation: string, type: string): Promise<string[]>
  /** 覆盖式设置（只动这个命名空间；空数组 = 清空），返回落库后的标识 */
  setRelations(userId: string, relation: string, type: string, ids: string[]): Promise<string[]>
}

export interface PermissionLike { key: string; label: string; description: string }
