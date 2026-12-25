<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# cross-cutting · 运行支撑（历史系统门牌）

> LEGACY-ONLY：本 README 是旧 15/83 结构的生成投影，不代表当前目标架构或稳定能力承诺。不得据此为新产品添加 systems 字段、#层码依赖或固定目录。

> 可观测、配置、特性开关、安全、弹性、并发、国际化、隐私

| 栏 | 内容 |
|---|---|
| 历史 System | `cross-cutting` |
| 历史 Domain | delivery-runtime |
| 历史 Owner | `group:platform/cross-cutting` |
| 历史 Lifecycle | production |
| 版本 | 1.0.0（兼容策略 semver） |
| 消费类型 | runtime |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 历史组件数 | 8 |

## 迁移说明（不是新项目用法）

- 本页只帮助识别历史目录、旧 import alias 和旧项目装配字段；新产品不得通过 `project.json.systems` 选用旧 System。
- 新产品通过 `platform/tools/create-product.mjs` 创建独立仓库，按需消费 capability assets、公开契约和明确版本/provenance。
- 本页中的 lifecycle、version、support 和 API 记录是历史登记，不构成当前支持承诺或安全/兼容保证。
- **历史代码入口**：旧代码可能通过 `#platform/cross-cutting` / `#层码` 访问本目录；这些别名仅为兼容迁移保留。新代码不得新增层码别名或私有路径依赖，应消费已登记的公开 capability entrypoint / contract。
- 旧目录数据维护仅用于迁移对账；新能力登记到 capability manifest / public contract，不得新增旧 System/Layer。

## 历史适用场景

- 需要可观测、配置、特性开关、安全、弹性、并发、国际化或隐私能力
- 跨业务的横切技术能力接入

## 历史示例

- `projects/crud-kit`

## 历史契约引用

| API | 名称 | 历史路径 |
|---|---|---|
| `cross-cutting/observability` | 可观测接口 | `cross-cutting/H01_observability/src` |

## 历史依赖记录

- `system:kaiwu/contracts`

## 历史 83 Layer 归位映射（仅迁移参考）

| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |
|---|---|---|---|---|
| H01 | H01 可观测性层 | library | production | `cross-cutting/H01_observability` | [README](./H01_observability/README.md) |
| H02 | H02 配置层 | library | production | `cross-cutting/H02_config` | [README](./H02_config/README.md) |
| H03 | H03 特性开关层 | library | production | `cross-cutting/H03_feature_flag` | [README](./H03_feature_flag/README.md) |
| H04 | H04 安全层 | library | production | `cross-cutting/H04_security` | [README](./H04_security/README.md) |
| H05 | H05 弹性层 | library | production | `cross-cutting/H05_resilience` | [README](./H05_resilience/README.md) |
| H06 | H06 幂等与并发层 | library | production | `cross-cutting/H06_concurrency` | [README](./H06_concurrency/README.md) |
| H07 | H07 国际化与本地化层 | library | production | `cross-cutting/H07_i18n` | [README](./H07_i18n/README.md) |
| H08 | H08 隐私与合规层 | library | production | `cross-cutting/H08_privacy` | [README](./H08_privacy/README.md) |

## 迁移检查

- 仅用于历史目录一致性：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`。
- 旧层码检查不是新架构门禁；新模块边界通过 capability manifest、公开入口和依赖图验证。

[查看历史软件目录条目](../../../platform/governance/archive/legacy-15-83/software-catalog/entries/cross-cutting.md)
