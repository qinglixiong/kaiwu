<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# cross-cutting · 运行支撑

> 可观测、配置、特性开关、安全、弹性、并发、国际化、隐私

| 栏 | 内容 |
|---|---|
| System | `cross-cutting` |
| Domain | delivery-runtime |
| Owner | `group:platform/cross-cutting` |
| Lifecycle | production |
| 版本 | 1.0.0（兼容策略 semver） |
| 消费类型 | runtime |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 组件数 | 8 层 |

## 怎么用

- **项目按需选用**：项目是主体，本系统是可复用平台能力；需要时在 `projects/<id>/project.json` 的 `systems` 中声明 `cross-cutting`（门禁 R-ARCH-08 校验；源码引用必须声明对应系统；`runtime: host`（含缺省）须声明 `host`）。
- **代码入口（系统门面）**：项目经 `#platform/cross-cutting` 按层命名空间取用，例如 `import { observability, config, featureFlag, security, resilience, concurrency, i18n, privacy } from '#platform/cross-cutting'`；门面入口 `platform/cross-cutting/index.mjs`，平台层间依赖仍走 `#层码` 正门。
- **改能力**：先改 `governance/J02_docs/software-catalog/catalog.json` 与对应契约，再跑 `node kaiwu.mjs check --scope <受影响层码>`（局部验证；阶段性验收才用 `node kaiwu.mjs verify --full`）。

## 适用场景

- 需要可观测、配置、特性开关、安全、弹性、并发、国际化或隐私能力
- 跨业务的横切技术能力接入

## 示例

- `projects/crud-kit`

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `cross-cutting/observability` | 可观测接口 | `cross-cutting/H01_observability/src` |

## 消费契约（consumesApis）

不消费其他系统的对外契约。

## 依赖系统（dependsOn）

- `system:kaiwu/contracts`（[contracts](../contracts/README.md)）

## 被依赖（反向）

[resource-engine](../resource-engine/README.md)、[host](../host/README.md)、[ai-platform](../ai-platform/README.md)

## 归位组件（8 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 | 层卡 |
|---|---|---|---|---|---|
| H01 | H01 可观测性层 | library | production | `cross-cutting/H01_observability` | [README](./H01_observability/README.md) |
| H02 | H02 配置层 | library | production | `cross-cutting/H02_config` | [README](./H02_config/README.md) |
| H03 | H03 特性开关层 | library | production | `cross-cutting/H03_feature_flag` | [README](./H03_feature_flag/README.md) |
| H04 | H04 安全层 | library | production | `cross-cutting/H04_security` | [README](./H04_security/README.md) |
| H05 | H05 弹性层 | library | production | `cross-cutting/H05_resilience` | [README](./H05_resilience/README.md) |
| H06 | H06 幂等与并发层 | library | production | `cross-cutting/H06_concurrency` | [README](./H06_concurrency/README.md) |
| H07 | H07 国际化与本地化层 | library | production | `cross-cutting/H07_i18n` | [README](./H07_i18n/README.md) |
| H08 | H08 隐私与合规层 | library | production | `cross-cutting/H08_privacy` | [README](./H08_privacy/README.md) |

## 验收信号

- 系统门牌一致：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`
- 局部验证：`node kaiwu.mjs check --scope <层码>`（默认不跑全量；全量用 `node kaiwu.mjs verify --full`）

[查看软件目录条目](../governance/J02_docs/software-catalog/entries/cross-cutting.md)
