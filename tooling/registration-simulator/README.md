# 项目自动登记最小闭环 · 确定性领域模拟器（阶段 2.0）

> 依据：`platform/governance/evidence/阶段2.0-项目自动登记最小闭环详细设计.md` 、 `阶段2.0.1-模拟器安全语义与验收缺口修正设计.md` 与 `阶段2.0.2-登记模拟器并发安全与验收闭环修正设计.md`（OIDC 交叉绑定、intent 终态与幂等顺序、lease 与原子事务提交门、强制 5 参数发布命令与 projection digest、不可变 commit 快照与必需 CI）。
> **明确声明：本目录不是生产 API、不是 Control Center、不是 GitHub App/OIDC/Webhook 集成。** 所有外部行为由显式注入的 fake ports 与测试 fixtures 模拟，不连接网络、不读真实账户、不保存生产数据、不部署。

## 目录职责

- `src/oidc-policy.mjs`：纯 OIDC claims 策略判定（只处理已验签/规范化 claims，不实现 JWT 密码学验签）。
- `src/retry-policy.mjs`：确定性有界重试与退避计算。
- `src/store.mjs`：测试内存 Store（实例隔离、projectId/repositoryId 唯一、幂等、Attempt、CatalogSync、脱敏审计）。
- `src/fake-ports.mjs`：FakeOidcVerifier、FakeGitHubAppPort、FakeGitHubRepositoryPort、FakeClock、FakeCatalogPublisher、FakeIdGenerator。
- `src/registration-engine.mjs`：纯领域用例与状态转换（三套状态机分离、webhook 仅触发重新核验）。
- `src/transition-policy.mjs`：显式 Registration 状态转换表（revoked 终态）。
- `tests/registration-simulator.test.mjs`：设计 §11 全部 46 项 + 阶段 2.0.1 F01–F26 + 状态转换表覆盖，共 87 项独立命名测试（46 + F01–F26 + 状态转换表 + G01–G14）。

## 运行

```bash
node --test tooling/registration-simulator/tests/*.test.mjs
node archive/legacy-platform/delivery/I01_build/tools/validate-schemas.mjs --ci   # 22 份 Schema + fixtures + 公共目录投影
```

## 边界

- OIDC 身份、App installation 授权、GitHub 仓库事实三者分别验证，不互相替代。
- 客户端请求只接受固定 `kaiwu.project.json` 与 `register_or_refresh`，不接受自报 `repositoryId`/`ownerId`/`visibility`/`eligible`。
- Registration、VerificationAttempt、PublicationDecision、CatalogSync 四种实体/状态职责分离。
- 所有 token、私钥、webhook secret 不进入领域对象、审计、响应或公共产物。
