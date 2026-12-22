<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# resource-engine · 资源引擎

> 契约驱动的 API 与页面生成、领域建模、应用服务与工作流编排

| 栏 | 内容 |
|---|---|
| System | `resource-engine` |
| Domain | core |
| Owner | `group:platform/resource-engine` |
| Lifecycle | production |
| 组件数 | 10 层 |

## 怎么用

- **项目按需选用**：项目是主体，本系统是可复用平台能力；需要时在 `projects/<id>/project.json` 的 `systems` 中声明 `resource-engine`（门禁 R-ARCH-08 校验；源码引用必须声明对应系统；`runtime: host`（含缺省）须声明 `host`）。
- **代码入口**：按归位层使用 `#层码` 正门（本系统暂未启用系统级门面，准入标准见 ADR-0046）。
- **改能力**：先改 `governance/J02_docs/software-catalog/catalog.json` 与对应契约，再跑 `node platform/quality/J06_scripts/脚本/检查全部.mjs --fix`。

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
- `system:kaiwu/data`（[data](../data/README.md)）
- `system:kaiwu/iam`（[iam](../iam/README.md)）

## 被依赖（反向）

暂无其他系统依赖本系统。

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
- 全量门禁：`node platform/quality/J06_scripts/脚本/检查全部.mjs --quiet`

[查看软件目录条目](../governance/J02_docs/software-catalog/entries/resource-engine.md)
