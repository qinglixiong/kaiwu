<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# integration · 接入与集成（历史系统门牌）

> LEGACY-ONLY：本 README 是旧 15/83 结构的生成投影，不代表当前目标架构或稳定能力承诺。不得据此为新产品添加 systems 字段、#层码依赖或固定目录。

> DNS、CDN、网关、BFF、消息总线、服务间通信、外部集成、对象存储、通知

| 栏 | 内容 |
|---|---|
| 历史 System | `integration` |
| 历史 Domain | data-integration |
| 历史 Owner | `group:platform/integration` |
| 历史 Lifecycle | experimental |
| 版本 | 0.1.0（兼容策略 semver） |
| 消费类型 | runtime |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 历史组件数 | 11 |

## 迁移说明（不是新项目用法）

- 本页只帮助识别历史目录、旧 import alias 和旧项目装配字段；新产品不得通过 `project.json.systems` 选用旧 System。
- 新产品通过 `platform/tools/create-product.mjs` 创建独立仓库，按需消费 capability assets、公开契约和明确版本/provenance。
- 本页中的 lifecycle、version、support 和 API 记录是历史登记，不构成当前支持承诺或安全/兼容保证。
- **历史代码入口**：旧代码可能通过 `#层码` / `#层码` 访问本目录；这些别名仅为兼容迁移保留。新代码不得新增层码别名或私有路径依赖，应消费已登记的公开 capability entrypoint / contract。
- 旧目录数据维护仅用于迁移对账；新能力登记到 capability manifest / public contract，不得新增旧 System/Layer。

## 历史适用场景

- 评估消息总线、RPC、外部集成、对象存储或通知能力
- 实验性接入第三方系统与服务间通信

## 历史示例

- `projects/crud-kit`

## 历史契约引用

| API | 名称 | 历史路径 |
|---|---|---|
| `integration/messaging` | 消息总线接口 | `integration/F01_message_bus/src` |

## 历史依赖记录

- `system:kaiwu/contracts`
- `api:contracts/resource`

## 历史 83 Layer 归位映射（仅迁移参考）

| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |
|---|---|---|---|---|
| B01 | B01 DNS解析层 | scaffold | experimental | `integration/B01_dns` | [README](./B01_dns/README.md) |
| B02 | B02 CDN分发层 | scaffold | experimental | `integration/B02_cdn` | [README](./B02_cdn/README.md) |
| B03 | B03 边缘计算层 | scaffold | experimental | `integration/B03_compute` | [README](./B03_compute/README.md) |
| B04 | B04 负载均衡层 | scaffold | experimental | `integration/B04_load_balancer` | [README](./B04_load_balancer/README.md) |
| B05 | B05 API网关层 | scaffold | experimental | `integration/B05_api_gateway` | [README](./B05_api_gateway/README.md) |
| B06 | B06 BFF层 | scaffold | experimental | `integration/B06_bff` | [README](./B06_bff/README.md) |
| F01 | F01 消息与事件总线层 | library | production | `integration/F01_message_bus` | [README](./F01_message_bus/README.md) |
| F02 | F02 服务间通信层 | library | production | `integration/F02_rpc` | [README](./F02_rpc/README.md) |
| F03 | F03 外部集成适配层 | library | production | `integration/F03_integration` | [README](./F03_integration/README.md) |
| F05 | F05 对象存储与媒体层 | library | production | `integration/F05_object_storage` | [README](./F05_object_storage/README.md) |
| F06 | F06 通知与推送层 | library | production | `integration/F06_notification` | [README](./F06_notification/README.md) |

## 迁移检查

- 仅用于历史目录一致性：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`。
- 旧层码检查不是新架构门禁；新模块边界通过 capability manifest、公开入口和依赖图验证。

[查看历史软件目录条目](../../../platform/governance/archive/legacy-15-83/software-catalog/entries/integration.md)
