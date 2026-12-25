<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# resource-engine · 资源引擎

> 契约驱动的 API 与页面生成、领域建模、应用服务与工作流编排

| 栏 | 内容 |
|---|---|
| System | `resource-engine` |
| Domain | core |
| Owner | `group:platform/resource-engine` |
| Lifecycle | production |
| 版本 | 1.0.0（兼容策略 semver） |
| 消费类型 | runtime |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 组件数 | 10 层 |

## 怎么用

- **项目按需选用**：项目是主体，本系统是可复用平台能力；需要时在 `projects/<id>/project.json` 的 `systems` 中声明 `resource-engine`（门禁 R-ARCH-08 校验；源码引用必须声明对应系统；`runtime: host`（含缺省）须声明 `host`）。
- **代码入口（系统门面）**：项目经 `#platform/resource-engine` 按层命名空间取用，例如 `import { applicationService, domainService, aggregate, entity, valueObject, invariant, boundedContext, codegen } from '#platform/resource-engine'`；门面入口 `platform/resource-engine/index.mjs`，平台层间依赖仍走 `#层码` 正门。
- **改能力**：先改 `governance/J02_docs/software-catalog/catalog.json` 与对应契约，再跑 `node kaiwu.mjs check --scope <受影响层码>`（局部验证；阶段性验收才用 `node kaiwu.mjs verify --full`）。

## 适用场景

- 契约驱动的 CRUD 生成、领域建模与应用服务编排
- 需要聚合、实体、值对象、不变量与限界上下文原语

## 示例

- `projects/admin-scaffold`
- `projects/crud-kit`

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `resource-engine/codegen` | 业务资源生成器契约 | `resource-engine/I02_codegen/generators` |

## 消费契约（consumesApis）

- `api:contracts/resource`
- `api:data/persistence`
- `api:iam/policy`

## 依赖系统（dependsOn）

- `system:kaiwu/contracts`（[contracts](../contracts/README.md)）
- `system:kaiwu/cross-cutting`（[cross-cutting](../cross-cutting/README.md)）
- `system:kaiwu/data`（[data](../data/README.md)）
- `system:kaiwu/design-system`（[design-system](../design-system/README.md)）
- `system:kaiwu/iam`（[iam](../iam/README.md)）

## 被依赖（反向）

[data](../data/README.md)、[host](../host/README.md)、[governance](../governance/README.md)

## 归位组件（10 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 | 层卡 |
|---|---|---|---|---|---|
| C01 | C01 应用服务层 | library | production | `resource-engine/C01_service` | [README](./C01_service/README.md) |
| C02 | C02 工作流编排层 | scaffold | experimental | `resource-engine/C02_workflow` | [README](./C02_workflow/README.md) |
| D01 | D01 领域服务层 | library | production | `resource-engine/D01_service` | [README](./D01_service/README.md) |
| D02 | D02 聚合层 | library | production | `resource-engine/D02_aggregate` | [README](./D02_aggregate/README.md) |
| D03 | D03 实体层 | library | production | `resource-engine/D03_entity` | [README](./D03_entity/README.md) |
| D04 | D04 值对象层 | library | production | `resource-engine/D04_value_object` | [README](./D04_value_object/README.md) |
| D05 | D05 领域事件层 | scaffold | experimental | `resource-engine/D05_event` | [README](./D05_event/README.md) |
| D06 | D06 不变量与规则层 | library | production | `resource-engine/D06_invariant` | [README](./D06_invariant/README.md) |
| D07 | D07 限界上下文层 | library | production | `resource-engine/D07_bounded_context` | [README](./D07_bounded_context/README.md) |
| I02 | I02 代码生成层 | library | production | `resource-engine/I02_codegen` | [README](./I02_codegen/README.md) |

## 验收信号

- 系统门牌一致：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`
- 局部验证：`node kaiwu.mjs check --scope <层码>`（默认不跑全量；全量用 `node kaiwu.mjs verify --full`）

[查看软件目录条目](../governance/J02_docs/software-catalog/entries/resource-engine.md)
