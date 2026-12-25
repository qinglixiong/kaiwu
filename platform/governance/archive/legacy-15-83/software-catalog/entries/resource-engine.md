<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# resource-engine · 资源引擎（历史系统条目）

> LEGACY-ONLY：本页仅记录旧 15 System / 83 Layer 目录映射与存量消费者，不代表当前目标架构、能力目录或新产品选型。

| 栏 | 内容 |
|---|---|
| 历史实体引用 | `system:kaiwu/resource-engine` |
| 历史 Domain | core |
| 历史 Owner | `group:platform/resource-engine` |
| 历史 Lifecycle | production |
| 版本 | 1.0.0 |
| 消费类型 | runtime |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 历史职责描述 | 契约驱动的 API 与页面生成、领域建模、应用服务与工作流编排 |

## 历史适用场景记录


## whenToUse

- 契约驱动的 CRUD 生成、领域建模与应用服务编排
- 需要聚合、实体、值对象、不变量与限界上下文原语

## whenNotToUse

- 只需单一静态页面的轻量项目
- 把具体业务规则下沉到平台层

## examples

- `projects/admin-scaffold`
- `projects/crud-kit`

## 发布记录（releases）

| 版本 | 日期 | 摘要 |
|---|---|---|
| 1.0.0 | 2026-12-22 | 定为 1.0.0 稳定基线：八层运行能力与代码生成定版 |

## 系统门面命名空间

入口 `platform/resource-engine/index.mjs`，按层命名空间导出（不做扁平合并，避免同名导出碰撞）：

| 命名空间 | 来源模块 |
|---|---|
| `applicationService` | `platform/resource-engine/C01_service/src/index.mjs` |
| `domainService` | `platform/resource-engine/D01_service/src/index.mjs` |
| `aggregate` | `platform/resource-engine/D02_aggregate/src/index.mjs` |
| `entity` | `platform/resource-engine/D03_entity/src/index.mjs` |
| `valueObject` | `platform/resource-engine/D04_value_object/src/index.mjs` |
| `invariant` | `platform/resource-engine/D06_invariant/src/index.mjs` |
| `boundedContext` | `platform/resource-engine/D07_bounded_context/src/index.mjs` |
| `codegen` | `platform/resource-engine/I02_codegen/src/index.mjs` |

## 历史契约引用（不作为新 API 入口）

| API | 名称 | 历史路径 |
|---|---|---|
| `resource-engine/codegen` | 业务资源生成器契约 | `resource-engine/I02_codegen/generators` |

## 历史依赖记录

- `system:kaiwu/contracts`
- `system:kaiwu/cross-cutting`
- `system:kaiwu/data`
- `system:kaiwu/design-system`
- `system:kaiwu/iam`
- 消费历史契约 `api:contracts/resource`
- 消费历史契约 `api:data/persistence`
- 消费历史契约 `api:iam/policy`

## 历史反向引用

`data`、`host`、`governance`

## 历史 83 Layer 归位映射（仅迁移参考）

| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |
|---|---|---|---|---|
| C01 | C01 应用服务层 | library | production | `resource-engine/C01_service` |
| C02 | C02 工作流编排层 | scaffold | experimental | `resource-engine/C02_workflow` |
| D01 | D01 领域服务层 | library | production | `resource-engine/D01_service` |
| D02 | D02 聚合层 | library | production | `resource-engine/D02_aggregate` |
| D03 | D03 实体层 | library | production | `resource-engine/D03_entity` |
| D04 | D04 值对象层 | library | production | `resource-engine/D04_value_object` |
| D05 | D05 领域事件层 | scaffold | experimental | `resource-engine/D05_event` |
| D06 | D06 不变量与规则层 | library | production | `resource-engine/D06_invariant` |
| D07 | D07 限界上下文层 | library | production | `resource-engine/D07_bounded_context` |
| I02 | I02 代码生成层 | library | production | `resource-engine/I02_codegen` |

## 迁移检查

- 仅用于核对旧目录生成物：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`。
- 新能力不得新增 System/Layer、#层码别名或依赖此目录作为公开 API。

[返回历史兼容目录](../%E7%9B%AE%E5%BD%95.md)
