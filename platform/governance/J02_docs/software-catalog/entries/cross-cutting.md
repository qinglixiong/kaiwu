<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# cross-cutting · 运行支撑

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/cross-cutting` |
| Domain | delivery-runtime |
| Owner | `group:platform/cross-cutting` |
| Lifecycle | production |
| 版本 | 1.0.0 |
| 消费类型 | runtime |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 一句话职责 | 可观测、配置、特性开关、安全、弹性、并发、国际化、隐私 |

## 适用场景（whenToUse）

- 需要可观测、配置、特性开关、安全、弹性、并发、国际化或隐私能力
- 跨业务的横切技术能力接入

## 不适用场景（whenNotToUse）

- 藏业务规则的实现
- 替代领域层的不变量与策略

## 示例（examples）

- `projects/crud-kit`

## 发布记录（releases）

| 版本 | 日期 | 摘要 |
|---|---|---|
| 1.0.0 | 2026-12-22 | 定为 1.0.0 稳定基线：八层运行支撑能力定版 |

## 系统门面命名空间

入口 `platform/cross-cutting/index.mjs`，按层命名空间导出（不做扁平合并，避免同名导出碰撞）：

| 命名空间 | 来源模块 |
|---|---|
| `observability` | `platform/cross-cutting/H01_observability/src/index.mjs` |
| `config` | `platform/cross-cutting/H02_config/src/index.mjs` |
| `featureFlag` | `platform/cross-cutting/H03_feature_flag/src/index.mjs` |
| `security` | `platform/cross-cutting/H04_security/src/index.mjs` |
| `resilience` | `platform/cross-cutting/H05_resilience/src/index.mjs` |
| `concurrency` | `platform/cross-cutting/H06_concurrency/src/index.mjs` |
| `i18n` | `platform/cross-cutting/H07_i18n/src/index.mjs` |
| `privacy` | `platform/cross-cutting/H08_privacy/src/index.mjs` |

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `cross-cutting/observability` | 可观测接口 | `cross-cutting/H01_observability/src` |

## 依赖（dependsOn / consumesApis）

- 依赖 `system:kaiwu/contracts`（[contracts](./contracts.md)）

## 被依赖（反向）

[resource-engine](./resource-engine.md)、[host](./host.md)、[ai-platform](./ai-platform.md)

## 归位层（8 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
|---|---|---|---|---|
| H01 | H01 可观测性层 | library | production | `cross-cutting/H01_observability` |
| H02 | H02 配置层 | library | production | `cross-cutting/H02_config` |
| H03 | H03 特性开关层 | library | production | `cross-cutting/H03_feature_flag` |
| H04 | H04 安全层 | library | production | `cross-cutting/H04_security` |
| H05 | H05 弹性层 | library | production | `cross-cutting/H05_resilience` |
| H06 | H06 幂等与并发层 | library | production | `cross-cutting/H06_concurrency` |
| H07 | H07 国际化与本地化层 | library | production | `cross-cutting/H07_i18n` |
| H08 | H08 隐私与合规层 | library | production | `cross-cutting/H08_privacy` |

## 验收信号

- 目录门禁：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
