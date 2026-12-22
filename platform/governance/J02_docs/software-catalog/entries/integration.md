<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# integration · 接入与集成

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/integration` |
| Domain | data-integration |
| Owner | `group:platform/integration` |
| Lifecycle | experimental |
| 版本 | 0.1.0 |
| 消费类型 | runtime |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 一句话职责 | DNS、CDN、网关、BFF、消息总线、服务间通信、外部集成、对象存储、通知 |

## 适用场景（whenToUse）

- 评估消息总线、RPC、外部集成、对象存储或通知能力
- 实验性接入第三方系统与服务间通信

## 不适用场景（whenNotToUse）

- 新项目的稳定起步能力（尚未到 production）
- 要求兼容承诺的对外交付

## 示例（examples）

- `projects/crud-kit`

## 发布记录（releases）

| 版本 | 日期 | 摘要 |
|---|---|---|
| 0.1.0 | 2026-12-22 | 定为 0.1.0 实验基线：接入与集成能力仍在收敛 |

## 系统门面命名空间

本系统未开门面：门面仅面向 `consumption=runtime` 且 `lifecycle=production` 的系统；按归位层 `#层码` 正门使用。

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `integration/messaging` | 消息总线接口 | `integration/F01_message_bus/src` |

## 依赖（dependsOn / consumesApis）

- 依赖 `system:kaiwu/contracts`（[contracts](./contracts.md)）
- 消费契约 `api:contracts/resource`

## 被依赖（反向）

[host](./host.md)

## 归位层（11 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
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

## 验收信号

- 目录门禁：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
