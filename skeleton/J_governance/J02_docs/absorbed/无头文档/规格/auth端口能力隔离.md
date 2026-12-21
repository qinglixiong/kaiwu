# 计划：Auth 端口能力隔离（收口"可选方法"妥协）

日期：2026-12-18 · 提出人：用户 · 执行：豆包
状态：已完成（2026-12-18，`npm run check` 全绿）

## 背景与病灶
AuthFacade 把 8 个后加能力写成可选方法（调用方判空）。后果：①能力有没有藏在暗处，契约不可读；②路由层散落 14 处 `if (!ctx.auth?.xxx) throw 503` 运行时探测；③测试被迫用 `!` 非空断言；④类型系统帮不上忙。

## 调研：行业最优方式
- **接口隔离 ISP（选定）**：胖接口拆聚焦能力接口，消费方只依赖自己用的（SOLID 教科书、Strapi/StackPractices 实践指南一致）。
- **TS 可选属性定位**：官方手册明确其用途是"选项袋"，服务契约的能力有无不该用它。
- **Better Auth 本体**：插件模型即能力组附着——与选定方案同构。
- 候选"维持可选"（弃：契约暗处）；候选"判别联合/版本化门面"（弃：两个稳定能力组，过度设计）。

## 选型：核心门面冻结 + 能力组显式装配
- `AuthFacade` 核心 9 方法冻结不动。
- 新增 `AuthSelfService`（changePassword / requestPasswordReset / resetPassword / listMySessions / revokeOtherSessions，会话键或一次性 token）与 `AuthAccountControl`（setUserRole / setPending / revokeUserSessions，管理员键）。
- `AuthCapabilities = { selfService?; accountControl? }`：betterauth 与 kv 适配器返回 `AuthFacade & { 两个能力组非可选 }`；memory 最小假面只回核心（能力缺失合法）。
- 路由层单点取能力组；缺能力仍 503"未接入账户体系"，但从"每方法判空"变成"每能力组判空"，类型安全。
- 测试去掉全部 `!` 断言。

## 分步
1. ports/auth.ts 拆接口 → 2. betterauth / kv 适配器重组返回值 → 3. account-routes.ts 改能力组消费 → 4. 测试去 `!` → 5. auth.contract.md 同步 → 6. `npm run check` 全绿。

## 回滚
纯类型重组 + 调用点改写，`git checkout` 单文件可回滚。
