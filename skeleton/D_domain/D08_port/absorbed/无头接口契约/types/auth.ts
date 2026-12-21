/**
 * Auth 端口：业务只依赖"能登录、能验会话、能判权限"。
 * 具体实现（Better Auth / 自研）藏在适配器后。
 */

import type { Id } from './data-source.ts'
import type { ApiCookie } from './server.ts'

export interface Session {
  userId: Id
  token: string
  expiresAt: number
}

export interface AuthService {
  login(credentials: { email: string; password: string }): Promise<Session | null>
  resolveSession(token: string): Promise<{ userId: Id } | null>
  logout(token: string): Promise<void>
  /** 权限点判定（RBAC）；对象级范围另走 Authorization 端口或领域规则 */
  can(userId: Id, permission: string): Promise<boolean>
}

/** 账户视图（账户管理栏） */
export interface AccountView {
  id: string
  /** 账号：用户名或邮箱 */
  account: string
  email: string
  name: string
  role: string
  banned: boolean
  /** 审批制下自助注册、等待管理员通过 */
  pending?: boolean
  /** 一次性初始口令/邀请后的账号：首次登录须先改密 */
  mustChangePassword?: boolean
}

/** 会话解析结果 */
export interface AuthSession {
  userId: string
  email: string
  /** 登录账号的规范用户名（展示优先用它，无则回落邮箱） */
  username?: string
  role: string
  /** 首次登录须先改密（管理员发放一次性初始口令后置位，改密成功自动清除） */
  mustChangePassword?: boolean
  /** 该账号是否已开启两步验证（MFA） */
  twoFactorEnabled?: boolean
}

/**
 * 登录第一步的结果：
 * - ok：直接拿到会话（未开两步验证）
 * - twoFactorRequired：密码正确但账号已开两步验证，尚未建立会话；
 *   challengeCookies 是短期挑战凭据（由部署层原样写回浏览器），第二步验证时随请求带回
 */
export type LoginResult =
  | { status: 'ok'; token: string; expiresAt: number }
  | { status: 'twoFactorRequired'; challengeCookies: ApiCookie[] }

/**
 * 密码重置事件（认证适配器 → 应用层的唯一契约）：
 * 适配器只负责签发 token；不产出 URL、不认识前端路由、不认识邮件。
 * origin 是当次请求推导出的站点来源（通用 Web 能力）；链接由各自应用层按自己的前端路径与邮件通道拼装。
 */
export interface PasswordResetEvent {
  email: string
  name?: string
  token: string
  origin?: string
}

export type PasswordResetHandler = (event: PasswordResetEvent) => Promise<void>

/** 我的登录设备（会话）视图 */
export interface MySessionView {
  id: string
  createdAt?: string
  expiresAt?: string
  ipAddress?: string
  userAgent?: string
  current: boolean
}

/**
 * 账户面端口：多账户登录 + 会话解析 + 账户管理（Better Auth 承载）。
 * 账号 = 用户名或邮箱（自托管后台不强制邮箱，格式校验只在必要处）。
 * 人走账号会话；AI 走各自令牌通道，不在此。管理方法要求传入已验证管理员会话的 Cookie 头。
 */
export interface AuthFacade {
  /** 有无账户：决定登录屏显示"首次初始化"还是"登录" */
  hasUsers(): Promise<boolean>
  /** 首次初始化：创建首个管理员账户（账号+密码+可选绑定邮箱）；已有账户则抛错 */
  initAdmin(account: string, password: string, email?: string): Promise<void>
  /** 账号密码登录：返回会话 token（调用方写 better-auth 会话 Cookie）或两步验证挑战 */
  login(account: string, password: string): Promise<LoginResult>
  /** 用原始 Cookie 头解析会话；无会话/过期/封禁返回 null */
  resolveSession(cookie: string): Promise<AuthSession | null>
  logout(token: string): Promise<void>
  listUsers(adminCookie: string): Promise<AccountView[]>
  createUser(adminCookie: string, input: { account: string; password: string; name?: string }): Promise<void>
  setUserPassword(adminCookie: string, userId: string, password: string): Promise<void>
  /** 停用 = 封禁（登录被拒）；解封 = 恢复 */
  setBanned(adminCookie: string, userId: string, banned: boolean): Promise<void>
  // ---- 核心门面到此为止（冻结）；扩展能力按能力组显式声明，见下 ----
}

/**
 * 自助能力组（会话 Cookie 键或一次性 token）：改密、找回、我的登录设备。
 * 适配器实现了就给全组，不给就没有——不做单方法有无的组合。
 */
export interface AuthSelfService {
  /** 申请给账号发重置/设密邮件：认证引擎只签发一次性 token 并触发 PasswordResetHandler；origin 为当次请求的站点来源 */
  requestPasswordReset(email: string, origin?: string): Promise<void>
  /** 用一次性重置 token 设置新密码，并吊销旧会话 */
  resetPassword(token: string, newPassword: string): Promise<void>
  /** 已登录账号自助改密：校验原密码，成功后吊销旧会话 */
  changePassword(cookie: string, oldPassword: string, newPassword: string): Promise<void>
  /** 我的登录设备列表 */
  listMySessions(cookie: string): Promise<MySessionView[]>
  /** 退出其他设备 */
  revokeOtherSessions(cookie: string): Promise<void>
}

/** 账户管控能力组（管理员会话键）：角色、审批、强制下线 */
export interface AuthAccountControl {
  /** 改账号角色（角色 key，如 admin / member / viewer 或自定义角色） */
  setUserRole(adminCookie: string, userId: string, role: string): Promise<void>
  /** 审批制：pending=true 置待审批标记（封禁 + 原因 pending）；false 通过并解封 */
  setPending(userId: string, pending: boolean): Promise<void>
  /** 吊销某账号全部会话（强制下线） */
  revokeUserSessions(userId: string): Promise<void>
}

/**
 * 两步验证（MFA / TOTP + 一次性备份码）能力组：
 * 适配器实现了就给全组；没有此能力的适配器（如 KV 兜底）登录流程保持单步。
 */
export interface AuthMfa {
  /**
   * 登录第二步：cookie 为携带挑战凭据的完整 Cookie 头；TOTP 6 位码或一次性备份码均可。
   * 校验通过返回新会话（挑战凭据一次性，成功即作废）；失败抛错。
   */
  verifyLogin(cookie: string, code: string): Promise<{ token: string; expiresAt: number }>
  /**
   * 开启两步验证（需已登录会话 + 密码二次确认）：返回 otpauth:// 链接与一次性备份码。
   * 在 confirmEnable 用一次有效验证码确认之前不生效（避免用户配错 App 把自己锁在外面）。
   */
  enableTwoFactor(cookie: string, password: string): Promise<{ totpURI: string; backupCodes: string[] }>
  /**
   * 用一次有效验证码确认激活两步验证（账号随即进入两步保护）。
   * 激活时客户端会换发会话 Cookie：返回的 cookies 必须写回响应，否则当前浏览器会话立即失效。
   */
  confirmEnableTwoFactor(cookie: string, code: string): Promise<ApiCookie[]>
  /** 关闭两步验证（需已登录会话 + 密码二次确认）；同样换发会话 Cookie，返回的 cookies 必须写回响应 */
  disableTwoFactor(cookie: string, password: string): Promise<ApiCookie[]>
}

/** 能力组有无由适配器显式声明：全功能认证引擎三组都给；最小假面可只实现核心门面 */
export interface AuthCapabilities {
  selfService?: AuthSelfService
  accountControl?: AuthAccountControl
  /** 两步验证：未实现 = 该部署形态无 MFA（登录不出现第二步） */
  mfa?: AuthMfa
}
