# ADR-0001 · 权限内核选 Casbin 并规格重实现

- 状态：accepted / scoped historical capability reference; not a global product mandate
- 日期：2026-12-21
- deciders：用户（业务目标：一套能内化、配置驱动、不被框架绑死的权限内核）＋治理者（技术选型）
- next_review_due：2027-06-21
- supersedes / superseded_by：无

> **架构范围更新（2026-12-26，ADR-0071/0070/0072）**：本文的权限/菜单/数据范围/生成器业务语义、来源追溯和行为测试仍作为历史能力资产参考；D09 物理层归属、旧层码、MJS-only 实现和硬编码套装配不再是目标规范。后续重构按真实消费者将权限/身份能力归入独立 capability（优先评估 IAM/authorization 边界），长期维护业务逻辑使用 TypeScript，外部引擎通过 Ports/Adapters 接入。存量实现继续兼容，迁移前必须审计消费者、数据语义、权限边界和回滚，不得直接搬目录或机械改扩展名。

> **适用范围澄清（2026-12-26，ADR-0071/0075）**：本文仅记录当时权限/菜单/数据范围/CRUD/代码生成等样例能力的来源、业务语义与验证经验。它不要求所有 Kaiwu 产品采用 Casbin、CoolAdmin、scaffold-master 或完整管理后台套件；新产品只按真实需求消费相关能力，技术实现遵循当前 TypeScript、Ports/Adapters 和独立产品边界。

---

## 背景（Context）

骨架需要一个可复用的权限内核，约束四条：能内化进进程（不额外部署）、配置驱动、零框架依赖、JS/TS 生态。候选：Casbin、OPA、Cerbos、Permify、OpenFGA/SpiceDB、CASL。

## 决策（Decision）

选 **Casbin（node-casbin，Apache-2.0）**，深度 `refactor` 规格重实现，产物落 D09 策略层；只取两个公开 `.conf` 的 PERM 元模型范式，不搬实现源码。

## 考虑过的选项及利弊（MADR 关键项）

| 选项 | 优点 | 缺点 | 为何不选 |
|---|---|---|---|
| OPA | 表达力最强、CNCF 毕业 | sidecar/WASM 运行时、Rego 学习曲线、运行时改规则要自建分发 | 不满足「可内化」 |
| Cerbos | YAML+CEL 可读、决策日志 | 独立 PDP 服务、版本 <1.0、网络调用 | 不满足「可内化」 |
| Permify | ReBAC 强、多租户原生 | 独立服务+PostgreSQL、2025 改 AGPL-3.0、被收购路线不明 | 许可与部署双不满足 |
| OpenFGA/SpiceDB | ReBAC 强 | 独立关系库服务，纯 RBAC 属过度设计 | 不满足「可内化」、过重 |
| CASL | 纯 JS/TS、UI 集成好 | 规则写死在代码里，非配置驱动 | 不满足「配置驱动」 |
| cool-admin 整体 | 一看就懂、模块化 | 权限模型粘 Vue 前端、MIT 但绑框架 | 只借权限规则，内核另选 |

## 后果（Consequences）

- 正：一套零框架、配置驱动的纯内核；来源清晰（commit 7b6a390）；双跑 360 组合差异 0。
- 负：ABAC matcher/多 effect 本批未实现（留扩展点）；Node 版滞后 Go 参考实现需持续跟踪。
- 待还：见技术债台账对应条目；到期复审是否升级 ABAC 扩展点。

## 自动化验证

- `检查依赖方向.mjs`：内核纯性/依赖朝内绿。
- `检查内化与教学.mjs` R-CN-19：isolation 契约绿。
- `D09_policy/tests/policy-kernel.test.mjs`：内核断言全绿。
