# tooling/shared · 登记与公共目录共享契约

> 状态：active for prototype tooling / 内部工具契约，不是产品通用 Manifest。
> 消费者：`tooling/public-catalog/`、`tooling/registration-simulator/` 及其测试。

## 职责

共享公共发现目录和登记模拟器使用的领域 Schema、测试 fixtures 和纯策略类型。它们描述项目声明、服务端登记、仓库核验、发布决策、Webhook 交付和目录投影，不是所有独立产品必须填写的需求问卷，也不是产品运行时的通用契约。

## Schema 规则

- `schemas/` 是当前原型工具的契约来源；变更必须同步更新消费者、fixture、验证器和测试。
- Schema 版本通过 `schemaVersion`/`schema` 明确演进；破坏性变化必须更新消费者和迁移测试。
- 不得把 fake adapter 或模拟器验证描述为真实 GitHub/OIDC/Webhook 生产集成。
- 当前 `manifest.schema.json` 的 `kaiwu.manifest/1` 是旧项目意图模型，`$id` 仍含 D08 历史路径；它不等于当前能力包 `manifest.json`，也不应成为新产品通用项目结构声明。
- 部分 `$id` 仍沿用旧 D08 命名，是迁移债务；在确认消费者和兼容策略前不要单独改 ID 或删除 Schema。
- 新的通用平台契约应归入明确的 `platform/public/contracts/` 能力或平台治理契约 owner；仅供该原型内部使用的领域 Schema 可留在本目录。

## 当前工程债务

当前消费者与验证器均为第一方 TypeScript + ESM；不存在本目录的 MJS 实现迁移任务。`validate-schemas.ts` 从本目录 `schemas/` 加载 Schema，`public-catalog/build.ts` 使用该本地校验器和 `contract-types.ts`。部分 Schema `$id` 保留 D08 历史标识，这是契约标识迁移债务，不代表文件仍从 archive 加载。另有 `platform/tools/check-all.ts` 继续运行 archive 中的 D08 历史测试；这是质量门的兼容消费者，不是当前 Schema 文件的来源。退役这些测试前，必须迁移其覆盖的契约与断言。

## 变更验证

修改 Schema 时，运行公共目录和登记模拟器的相关单元/契约测试，检查成功、非法输入、身份/仓库不匹配、权限撤销、并发、重放、超时、失败恢复和公共字段 allowlist。记录最终 SHA 和真实测试结果。
