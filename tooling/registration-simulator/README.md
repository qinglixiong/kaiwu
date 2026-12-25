# 项目登记领域模拟器（registration-simulator）

> 状态：deterministic prototype / 领域和安全语义模拟器。
> **不是生产 API、不是 Control Center、不是 GitHub App/OIDC/Webhook 集成。** 所有外部行为由显式 fake ports 和 fixtures 模拟，不连接网络、不读真实账户、不保存生产数据、不部署。

## 职责

- OIDC 已验签 claims 的纯策略判定（不实现 JWT 密码学验签）；
- 有界重试与退避计算；
- 内存 Store、幂等键和状态转换；
- Fake OIDC、GitHub App、GitHub Repository、Clock、Catalog Publisher 和 ID Generator；
- Registration、VerificationAttempt、PublicationDecision、CatalogSync 等领域实体的独立状态语义。

## 当前工程状态

实现、入口和测试仍主要为第一方 MJS，按 ADR-0073 迁移。当前测试覆盖数量和历史阶段回执只表示当时提交的模拟器证据，不代表最新主干、真实外部集成或生产级安全验收。任何测试数量必须以实际运行结果和最终 SHA 为准。

部分 Schema/验证命令仍引用 `archive/legacy-platform/` 历史契约和工具。这些是当前代码消费者，不是长期规范来源；迁移时必须先将契约迁入 `platform/public/contracts/` 的唯一 owner，再移除历史依赖。

## 运行

```bash
node --test tooling/registration-simulator/tests/*.test.mjs
```

历史 Schema 验证器仅在迁移完成前作为兼容检查，不应成为新工具链入口。模拟器结果不得描述成真实 GitHub/OIDC/Webhook 验证。

## 安全边界

- 身份 claims、App installation 授权和仓库事实分开验证；
- 客户端不得自报 repositoryId、ownerId、visibility 或 eligible；
- Registration、VerificationAttempt、PublicationDecision、CatalogSync 状态职责分离；
- token、私钥和 webhook secret 不进入领域对象、审计、响应或公共产物；
- 模拟器不能代替真实供应商集成、持久化并发和生产故障恢复测试。
