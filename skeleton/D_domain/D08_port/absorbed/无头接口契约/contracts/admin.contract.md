# Admin 契约

状态：演进中（006 后台管理扩展中；既有方法签名冻结）
一句话：平台侧管理端口（登录 / 口令 / 令牌 / 审计 / 角色 / 适配器目录），实现在远程适配器，消费在模块视图。

## 接口面
- `AdminApi` 全部方法见 `admin.ts`（唯一签名源）。分组：
  - 会话：`me / login / logout / changePassword / listSessions / revokeOtherSessions`
  - 初始化与找回：`initAdmin / requestPasswordReset / resetPassword`
  - 账户管理（管理员）：`listAccounts / createAccount / setAccountPassword / setAccountBanned / inviteAccount / setAccountRole / resetAccountPassword / revokeAccountSessions / approveAccount / rejectAccount / registerAccount`
  - 令牌：`listTokens / createToken({ ttlMs, note? }) / revokeToken`
  - 审计：`listAudit(query?: AuditQuery): Promise<AuditView[]>`（按 projectId/action/actorId/actorLabel/outcome/requestId/from/to 过滤，倒序分页，最多 500 条）
  - 策略与角色：`getSettings / updateSettings / listRoles / upsertRole / removeRole`
  - 目录（只读）：`listAdapters / listProjects`

## 行为条款
- 放内核端口层的原因：避免组合根与适配器 import 具体业务模块——模块可删的前提。
- 注册模式三态：`closed / approval / open`；审批制下自助注册账号 `pending`，管理员通过或拒绝。
- 权限点 `'*'` = 全部；服务适配器目录只读，项目服务在项目内按项目子表管理。
- 审计事件模型由 `foundation/kernel/domain/audit.ts` 统一：who/what/when/where/target/outcome/requestId/脱敏 metadata；追加写。

## 限制
- 审计默认返回 100 条、上限 500 条；令牌带 `expiresAt / remainingMs / active`，过期即失效。

## 不支持
- 不做短信通道管理；不认识任何业务项目的数据表。

## 实现
- 远程适配器实现；动作经 admin-caller 端口送达服务端 `AdminApi` 分发。
