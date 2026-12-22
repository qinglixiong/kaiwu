<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# resource-engine · 资源引擎

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/resource-engine` |
| Domain | core |
| Owner | `group:platform/resource-engine` |
| Lifecycle | production |
| 一句话职责 | 契约驱动的 API 与页面生成、领域建模、应用服务与工作流编排 |

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `resource-engine/codegen` | 业务资源生成器契约 | `resource-engine/I02_codegen/generators` |

## 依赖（dependsOn / consumesApis）

- 依赖 `system:kaiwu/contracts`（[contracts](./contracts.md)）
- 依赖 `system:kaiwu/data`（[data](./data.md)）
- 依赖 `system:kaiwu/iam`（[iam](./iam.md)）
- 消费契约 `api:contracts/resource`
- 消费契约 `api:data/persistence`
- 消费契约 `api:iam/policy`

## 被依赖（反向）

暂无其他系统依赖本系统。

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
