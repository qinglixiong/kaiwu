<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# resource-engine · 资源引擎

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/resource-engine` |
| Domain | core |
| Owner | `group:platform/resource-engine` |
| Lifecycle | production |
| 版本 | 1.0.0 |
| 消费类型 | runtime |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 一句话职责 | 契约驱动的 API 与页面生成、领域建模、应用服务与工作流编排 |

## 适用场景（whenToUse）

- 契约驱动的 CRUD 生成、领域建模与应用服务编排
- 需要聚合、实体、值对象、不变量与限界上下文原语

## 不适用场景（whenNotToUse）

- 只需单一静态页面的轻量项目
- 把具体业务规则下沉到平台层

## 示例（examples）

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

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `resource-engine/codegen` | 业务资源生成器契约 | `resource-engine/I02_codegen/generators` |

## 依赖（dependsOn / consumesApis）

- 依赖 `system:kaiwu/contracts`（[contracts](./contracts.md)）
- 依赖 `system:kaiwu/cross-cutting`（[cross-cutting](./cross-cutting.md)）
- 依赖 `system:kaiwu/data`（[data](./data.md)）
- 依赖 `system:kaiwu/design-system`（[design-system](./design-system.md)）
- 依赖 `system:kaiwu/iam`（[iam](./iam.md)）
- 消费契约 `api:contracts/resource`
- 消费契约 `api:data/persistence`
- 消费契约 `api:iam/policy`

## 被依赖（反向）

[data](./data.md)、[host](./host.md)、[governance](./governance.md)

## 归位层（10 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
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

## 验收信号

- 目录门禁：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
