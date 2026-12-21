# Auth 契约

状态：核心门面冻结；能力组（selfService / accountControl）冻结
一句话：业务只依赖"能登录、能验会话、能判权限"；认证引擎（Better Auth / 自研）藏在适配器后。扩展能力按能力组显式声明，不做单方法可选。

## 接口面（核心门面 AuthFacade，冻结）
- `AuthService.login({ email, password }): Promise<Session | null>`
- `AuthService.resolveSession(token): Promise<{ userId } | null>`
- `AuthService.logout(token): Promise<void>`
- `AuthService.can(userId, permission): Promise<boolean>`（RBAC 权限点判定）
- `AuthFacade.hasUsers / initAdmin / login / resolveSession(cookie) / logout / listUsers / createUser / setUserPassword / setBanned`

## 接口面（能力组，整组给或不给）
- `AuthSelfService`（自助：会话 Cookie 键或一次性 token）：`changePassword / requestPasswordReset / resetPassword / listMySessions / revokeOtherSessions`
- `AuthAccountControl`（账户管控：管理员键）：`setUserRole / setPending / revokeUserSessions`
- `AuthCapabilities = { selfService?; accountControl? }`——全功能认证引擎两组都给（`Required<AuthCapabilities>`），最小假面可只实现核心门面。

## 行为条款
- 账号 = 用户名或邮箱；不强制邮箱，格式校验只在必要处。
- `resolveSession` 对无会话 / 过期 / 封禁一律返回 `null`，不抛错。
- 密码重置唯一契约是 `PasswordResetEvent`：适配器只签发一次性 token，不产出 URL、不认识前端路由、不认识邮件——链接由应用层按自己的路径与邮件通道拼装。
- 人走账号会话（Cookie）；AI 走各自令牌通道，不在此端口。
- 管理方法要求传入已验证管理员会话的 Cookie 头。

## 限制
- 会话有效期 **7 天**（better-auth 默认与 kv / memory 假面同口径）。
- 密码重置一次性 token 有效期 **30 分钟**（betterauth `resetPasswordTokenExpiresIn: 1800` 与 kv `RESET_TTL` 同口径），用后即废、重设后吊销全部旧会话。
- 登录失败限流：同账号 + IP **15 分钟内失败 5 次 → 锁 15 分钟**（betterauth 入口兜底，不依赖前端走哪条入口）。
- 密码最小长度 **6 位**（三处实现一致）。
- 首次登录须改密的账号由 `mustChangePassword` 标记，改密成功自动清除。
- 认证表（user/session/account/verification）归认证适配器拥有，业务不得直连。

## 不支持
- 不做对象级授权（另走领域规则）；不做 OAuth / 短信登录（端口未声明）。

## 实现
- `foundation/backends/betterauth/`（Better Auth + drizzle/libsql：线上 Turso 同库、本地回退 SQLite 文件）；`memory.ts` 为内存实现。
