# Auth 契约（D08 端口）

状态：冻结（Wave 0 自旧地基 foundation/kernel/ports/auth.contract.md 迁移；核心门面 + 能力组冻结）
一句话：业务只依赖"能登录、能验会话、能判权限"；认证引擎藏在适配器后。扩展能力按能力组显式声明，不做单方法可选。

## 接口面（核心门面 AuthFacade，冻结）
- `AuthService.login({ email, password }): Promise<Session | null>`
- `AuthService.resolveSession(token): Promise<{ userId } | null>`
- `AuthService.logout(token): Promise<void>`
- `AuthService.can(userId, permission): Promise<boolean>`（RBAC 权限点判定）
- `AuthFacade.hasUsers / initAdmin / login / resolveSession(cookie) / logout / listUsers / createUser / setUserPassword / setBanned`

## 接口面（能力组，整组给或不给）
- AuthSelfService（自助）：changePassword / requestPasswordReset / resetPassword / listMySessions / revokeOtherSessions
- AuthAccountControl（账户管控，管理员键）：setUserRole / setPending / revokeUserSessions
- `AuthCapabilities = { selfService?; accountControl? }`——全功能引擎两组都给（Required<AuthCapabilities>），最小假面可只实现核心门面。

## 授权模型与会话投影（S71C：信任模型匹配 + 平台派生；详表见 `security-projection.md`）

- 本端口负责认证 AuthN（登录/会话/令牌/刷新吊销）；开发只写业务策略声明（角色/权限点/数据范围/字段脱敏），**不写 `authzModel`、不写裁决点**。平台按目标档与数据端派生授权适配器：
  - `local-policy`：本机单机档（G0/桌面，信任设备所有者）——`local-realm` 本机账户 + 本机角色/范围策略，一等合法（多操作员/防误操作/本机数据分隔；不防拿到设备的人）。
  - `server-policy`：共享在线档 G3/G4/G5/G6 默认（云函数/常驻/边缘 + L0/L1/L2 数据端）。
  - `db-rls-policy` / `baas-policy`：G1–G6 + L2/L3 数据端（Postgres RLS/Supabase/PostgREST，每用户 JWT；BaaS 规则如 Firebase/PocketBase 由同一策略 DSL 编译求值）；简单 CRUD/隔离可直连，复杂业务/多步事务补 `server-policy`；混合多后端须唯一权威。
  - `token-scope`：仅租户级/公开只读/短时预签名，不是用户级权限系统。
- **认证端口技术中立**：端口是 `IdentityProvider`（业务语言），适配器有本地 `local-realm` 与网络 `http-identity-provider`。OIDC/JWT/Auth HTTP API 属外部服务①类（HTTP 请求-响应），在 `network.outbound=true` 的静态浏览器与 G1–G6 共用同一 HTTP 适配器（`tier-independent`）；浏览器登录用 OIDC + PKCE，不把长期 client secret 放前端（升级选项见 `security-projection.md` §3.2）。`local-realm` 用于离线/本机信任模型，不按档位禁用外部认证适配器。
- **同一 `authorize` 接口**：`local-policy` / `server-policy` / `db-rls-policy` / `baas-policy` 共用 `authorize(actor, action, resource, ctx) → allow | deny | not-found`；策略 DSL 一套（角色、权限点、数据范围 own/tenant/role、字段脱敏），在 local/server/RLS/BaaS 四处求值，多适配器结果一致；对象级归属规则归 D06，结果统一并审计；服务间调用独立 `service-token`；禁 `if(role)`。
- 会话形态不写死在业务代码：由目标画像生成——本机 `local-realm` 会话记录；同源 HttpOnly Cookie+CSRF；跨域 Bearer 或 `SameSite=None; Secure`；云函数/边缘用 JWT 或外置会话表，禁进程内会话。
- 凭据暴露/安全组合不阻断构建或部署；平台生成“运行环境风险告知”由使用人决策（见 `security-projection.md` §3.1），不做安全硬拒绝。
- 数据契约的实体状态/同步语义：本机账户与共享身份用同一 `userId/tenantId` 语义，实体带 `id/userId/tenantId/version/syncState`（待同步/已同步/冲突）；升档时 local-realm 映射到同 `userId` 的 SSO，local-policy 切 server-policy/RLS 不改业务声明。

## 行为条款
- 账号 = 用户名或邮箱；不强制邮箱，格式校验只在必要处。
- resolveSession 对无会话 / 过期 / 封禁一律返回 null，不抛错。
- 密码重置唯一契约是 PasswordResetEvent：适配器只签发一次性 token，不产出 URL、不认识前端路由、不认识邮件——链接由应用层按自己的路径与邮件通道拼装。
- 人走账号会话（Cookie）；AI 走各自令牌通道，不在此端口。
- 管理方法要求传入已验证管理员会话的 Cookie 头。

## 限制
- 会话有效期 7 天（引擎默认与 kv/memory 假面同口径）。
- 密码重置一次性 token 有效期 30 分钟，用后即废、重设后吊销全部旧会话。
- 登录失败限流：同账号 + IP 15 分钟内失败 5 次 → 锁 15 分钟（入口兜底，不依赖前端走哪条入口）。
- 密码最小长度 6 位（各实现一致）。
- 首次登录须改密的账号由 mustChangePassword 标记，改密成功自动清除。
- 认证表（user/session/account/verification）归认证适配器拥有，业务不得直连。

## 不支持
- 不做对象级授权（另走领域规则 D06）；不做 OAuth / 短信登录（端口未声明）。

## 实现
- 迁移源：foundation/backends/betterauth/{auth,memory}.ts（Better Auth + drizzle/libsql：线上 Turso 同库、本地回退 SQLite；memory 为内存实现）。
- 新实现落点：iam/F04_auth（Wave 1）；换认证库 = 换适配器，端口与数值口径不变。