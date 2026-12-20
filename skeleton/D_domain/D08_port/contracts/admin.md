# Admin 契约（D08 端口 · 平台管理）

状态：冻结（Wave 0 自旧地基 foundation/kernel/ports/admin.contract.md 迁移；既有方法签名冻结）
一句话：平台侧管理端口（登录 / 口令 / 令牌 / 审计 / 角色 / 适配器目录），实现在远程适配器，消费在管理视图；不认识任何业务项目的数据表。

## 接口面
- AdminApi 全部方法分组（签名源 admin.ts）：
  - 会话：me / login / logout / changePassword / listSessions / revokeOtherSessions
  - 初始化与找回：initAdmin / requestPasswordReset / resetPassword
  - 账户管理（管理员）：listAccounts / createAccount / setAccountPassword / setAccountBanned / inviteAccount / setAccountRole / resetAccountPassword / revokeAccountSessions / approveAccount / rejectAccount / registerAccount
  - 令牌：listTokens / createToken({ ttlMs, note? }) / revokeToken
  - 审计：listAudit(query?: AuditQuery): Promise<AuditView[]>（按 projectId/action/actorId/actorLabel/outcome/requestId/from/to 过滤，倒序分页，最多 500 条）
  - 策略与角色：getSettings / updateSettings / listRoles / upsertRole / removeRole
  - 目录（只读）：listAdapters / listProjects

## 行为条款
- 放端口层的原因：避免装配根与适配器 import 具体业务模块——模块可删的前提。
- 注册模式三态：closed / approval / open；审批制下自助注册账号 pending，管理员通过或拒绝。
- 权限点 '*' = 全部；服务适配器目录只读，项目服务在项目内按项目子表管理。
- 审计事件模型统一：who/what/when/where/target/outcome/requestId/脱敏 metadata；追加写。

## 限制
- 审计默认返回 100 条、上限 500 条；令牌带 expiresAt / remainingMs / active，过期即失效。

## 不支持
- 不做短信通道管理；不认识任何业务项目的数据表。

## 实现
- 迁移源：foundation/kernel/ports/admin.ts + kernel/domain/audit.ts（审计模型）；远程适配器实现，动作经 admin-caller 端口送达服务端 AdminApi 分发。
- 新实现落点：F_infrastructure/F04_auth（账户/会话/令牌）+ H08_privacy（审计留痕，机动层）；管理视图属项目业务，Wave 0 不迁。