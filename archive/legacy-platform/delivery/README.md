<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# delivery · 交付与发布（历史系统门牌）

> LEGACY-ONLY：本 README 是旧 15/83 结构的生成投影，不代表当前目标架构或稳定能力承诺。不得据此为新产品添加 systems 字段、#层码依赖或固定目录。

> 构建编排、制品、部署、发布回滚、流水线与基础设施即代码

| 栏 | 内容 |
|---|---|
| 历史 System | `delivery` |
| 历史 Domain | delivery-runtime |
| 历史 Owner | `group:platform/delivery` |
| 历史 Lifecycle | production |
| 版本 | 1.0.0（兼容策略 semver） |
| 消费类型 | tooling |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 历史组件数 | 6 |

## 迁移说明（不是新项目用法）

- 本页只帮助识别历史目录、旧 import alias 和旧项目装配字段；新产品不得通过 `project.json.systems` 选用旧 System。
- 新产品通过 `platform/tools/create-product.mjs` 创建独立仓库，按需消费 capability assets、公开契约和明确版本/provenance。
- 本页中的 lifecycle、version、support 和 API 记录是历史登记，不构成当前支持承诺或安全/兼容保证。
- **历史代码入口**：旧代码可能通过 `#层码` / `#层码` 访问本目录；这些别名仅为兼容迁移保留。新代码不得新增层码别名或私有路径依赖，应消费已登记的公开 capability entrypoint / contract。
- 旧目录数据维护仅用于迁移对账；新能力登记到 capability manifest / public contract，不得新增旧 System/Layer。

## 历史适用场景

- 开发/交付期：构建编排、制品、部署清单、发布流水线与 IaC 配置
- 仓库生成器与交付剖面构建

## 历史示例

- `platform/delivery/README.md`

## 历史契约引用

| API | 名称 | 历史路径 |
|---|---|---|
| `delivery/build` | 构建编排入口 | `delivery/I01_build/build-all.mjs` |
| `delivery/deploy` | 部署清单 | `delivery/I05_deploy/部署清单.yaml` |

## 历史依赖记录

- `system:kaiwu/contracts`
- `system:kaiwu/host`
- `api:contracts/ports`

## 历史 83 Layer 归位映射（仅迁移参考）

| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |
|---|---|---|---|---|
| I01 | I01 构建与打包层 | tooling | production | `delivery/I01_build` | [README](./I01_build/README.md) |
| I04 | I04 制品与依赖层 | scaffold | experimental | `delivery/I04_artifact` | [README](./I04_artifact/README.md) |
| I05 | I05 部署编排层 | tooling | production | `delivery/I05_deploy` | [README](./I05_deploy/README.md) |
| I07 | I07 发布与回滚层 | scaffold | experimental | `delivery/I07_release` | [README](./I07_release/README.md) |
| I08 | I08 流水线层 | tooling | production | `delivery/I08_pipeline` | [README](./I08_pipeline/README.md) |
| I09 | I09 基础设施即代码层 | scaffold | experimental | `delivery/I09_iac` | [README](./I09_iac/README.md) |

## 迁移检查

- 仅用于历史目录一致性：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`。
- 旧层码检查不是新架构门禁；新模块边界通过 capability manifest、公开入口和依赖图验证。

[查看历史软件目录条目](../../../platform/governance/archive/legacy-15-83/software-catalog/entries/delivery.md)
