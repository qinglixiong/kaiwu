<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# resource-engine · 资源引擎（历史系统门牌）

> LEGACY-ONLY：本 README 是旧 15/83 结构的生成投影，不代表当前目标架构或稳定能力承诺。不得据此为新产品添加 systems 字段、#层码依赖或固定目录。

> 契约驱动的 API 与页面生成、领域建模、应用服务与工作流编排

| 栏 | 内容 |
|---|---|
| 历史 System | `resource-engine` |
| 历史 Domain | core |
| 历史 Owner | `group:platform/resource-engine` |
| 历史 Lifecycle | production |
| 版本 | 1.0.0（兼容策略 semver） |
| 消费类型 | runtime |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 历史组件数 | 10 |

## 迁移说明（不是新项目用法）

- 本页只帮助识别历史目录、旧 import alias 和旧项目装配字段；新产品不得通过 `project.json.systems` 选用旧 System。
- 新产品通过 `platform/tools/create-product.mjs` 创建独立仓库，按需消费 capability assets、公开契约和明确版本/provenance。
- 本页中的 lifecycle、version、support 和 API 记录是历史登记，不构成当前支持承诺或安全/兼容保证。
- **历史代码入口**：旧代码可能通过 `#platform/resource-engine` / `#层码` 访问本目录；这些别名仅为兼容迁移保留。新代码不得新增层码别名或私有路径依赖，应消费已登记的公开 capability entrypoint / contract。
- 旧目录数据维护仅用于迁移对账；新能力登记到 capability manifest / public contract，不得新增旧 System/Layer。

## 历史适用场景

- 契约驱动的 CRUD 生成、领域建模与应用服务编排
- 需要聚合、实体、值对象、不变量与限界上下文原语

## 历史示例

- `projects/admin-scaffold`
- `projects/crud-kit`

## 历史契约引用

| API | 名称 | 历史路径 |
|---|---|---|
| `resource-engine/codegen` | 业务资源生成器契约 | `resource-engine/I02_codegen/generators` |

## 历史依赖记录

- `system:kaiwu/contracts`
- `system:kaiwu/cross-cutting`
- `system:kaiwu/data`
- `system:kaiwu/design-system`
- `system:kaiwu/iam`
- `api:contracts/resource`
- `api:data/persistence`
- `api:iam/policy`

## 历史 83 Layer 归位映射（仅迁移参考）

| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |
|---|---|---|---|---|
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

## 迁移检查

- 仅用于历史目录一致性：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`。
- 旧层码检查不是新架构门禁；新模块边界通过 capability manifest、公开入口和依赖图验证。

[查看历史软件目录条目](../../../platform/governance/archive/legacy-15-83/software-catalog/entries/resource-engine.md)
