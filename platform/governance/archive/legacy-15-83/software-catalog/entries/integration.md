<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# integration · 接入与集成（历史系统条目）

> LEGACY-ONLY：本页仅记录旧 15 System / 83 Layer 目录映射与存量消费者，不代表当前目标架构、能力目录或新产品选型。

| 栏 | 内容 |
|---|---|
| 历史实体引用 | `system:kaiwu/integration` |
| 历史 Domain | data-integration |
| 历史 Owner | `group:platform/integration` |
| 历史 Lifecycle | experimental |
| 版本 | 0.1.0 |
| 消费类型 | runtime |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 历史职责描述 | DNS、CDN、网关、BFF、消息总线、服务间通信、外部集成、对象存储、通知 |

## 历史适用场景记录


## whenToUse

- 评估消息总线、RPC、外部集成、对象存储或通知能力
- 实验性接入第三方系统与服务间通信

## whenNotToUse

- 新项目的稳定起步能力（尚未到 production）
- 要求兼容承诺的对外交付

## examples

- `projects/crud-kit`

## 发布记录（releases）

| 版本 | 日期 | 摘要 |
|---|---|---|
| 0.1.0 | 2026-12-22 | 定为 0.1.0 实验基线：接入与集成能力仍在收敛 |

## 系统门面命名空间

本系统未开门面：门面仅面向 `consumption=runtime` 且 `lifecycle=production` 的系统；按归位层 `#层码` 正门使用。

## 历史契约引用（不作为新 API 入口）

| API | 名称 | 历史路径 |
|---|---|---|
| `integration/messaging` | 消息总线接口 | `integration/F01_message_bus/src` |

## 历史依赖记录

- `system:kaiwu/contracts`
- 消费历史契约 `api:contracts/resource`

## 历史反向引用

`host`

## 历史 83 Layer 归位映射（仅迁移参考）

| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |
|---|---|---|---|---|
| B01 | B01 DNS解析层 | scaffold | experimental | `integration/B01_dns` |
| B02 | B02 CDN分发层 | scaffold | experimental | `integration/B02_cdn` |
| B03 | B03 边缘计算层 | scaffold | experimental | `integration/B03_compute` |
| B04 | B04 负载均衡层 | scaffold | experimental | `integration/B04_load_balancer` |
| B05 | B05 API网关层 | scaffold | experimental | `integration/B05_api_gateway` |
| B06 | B06 BFF层 | scaffold | experimental | `integration/B06_bff` |
| F01 | F01 消息与事件总线层 | library | production | `integration/F01_message_bus` |
| F02 | F02 服务间通信层 | library | production | `integration/F02_rpc` |
| F03 | F03 外部集成适配层 | library | production | `integration/F03_integration` |
| F05 | F05 对象存储与媒体层 | library | production | `integration/F05_object_storage` |
| F06 | F06 通知与推送层 | library | production | `integration/F06_notification` |

## 迁移检查

- 仅用于核对旧目录生成物：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`。
- 新能力不得新增 System/Layer、#层码别名或依赖此目录作为公开 API。

[返回历史兼容目录](../%E7%9B%AE%E5%BD%95.md)
