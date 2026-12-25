<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# integration · 接入与集成

> DNS、CDN、网关、BFF、消息总线、服务间通信、外部集成、对象存储、通知

| 栏 | 内容 |
|---|---|
| System | `integration` |
| Domain | data-integration |
| Owner | `group:platform/integration` |
| Lifecycle | experimental |
| 版本 | 0.1.0（兼容策略 semver） |
| 消费类型 | runtime |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 组件数 | 11 层 |

## 怎么用

- **项目按需选用**：项目是主体，本系统是可复用平台能力；需要时在 `projects/<id>/project.json` 的 `systems` 中声明 `integration`（门禁 R-ARCH-08 校验；源码引用必须声明对应系统；`runtime: host`（含缺省）须声明 `host`）。
- **稳定性提示**：本系统 lifecycle=experimental，属于实验性能力，不是稳定可选；新项目默认不选用，须显式评估后再声明。
- **代码入口**：本系统不提供 `#platform/integration` 门面（门面仅面向 runtime 且 production 的系统）；按归位层使用 `#层码` 正门。
- **改能力**：先改 `governance/J02_docs/software-catalog/catalog.json` 与对应契约，再跑 `node kaiwu.mjs check --scope <受影响层码>`（局部验证；阶段性验收才用 `node kaiwu.mjs verify --full`）。

## 适用场景

- 评估消息总线、RPC、外部集成、对象存储或通知能力
- 实验性接入第三方系统与服务间通信

## 示例

- `projects/crud-kit`

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `integration/messaging` | 消息总线接口 | `integration/F01_message_bus/src` |

## 消费契约（consumesApis）

- `api:contracts/resource`

## 依赖系统（dependsOn）

- `system:kaiwu/contracts`（[contracts](../contracts/README.md)）

## 被依赖（反向）

[host](../host/README.md)

## 归位组件（11 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 | 层卡 |
|---|---|---|---|---|---|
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

## 验收信号

- 系统门牌一致：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`
- 局部验证：`node kaiwu.mjs check --scope <层码>`（默认不跑全量；全量用 `node kaiwu.mjs verify --full`）

[查看软件目录条目](../governance/J02_docs/software-catalog/entries/integration.md)
