<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# cross-cutting · 运行支撑（历史系统条目）

> LEGACY-ONLY：本页仅记录旧 15 System / 83 Layer 目录映射与存量消费者，不代表当前目标架构、能力目录或新产品选型。

| 栏 | 内容 |
|---|---|
| 历史实体引用 | `system:kaiwu/cross-cutting` |
| 历史 Domain | delivery-runtime |
| 历史 Owner | `group:platform/cross-cutting` |
| 历史 Lifecycle | production |
| 版本 | 1.0.0 |
| 消费类型 | runtime |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 历史职责描述 | 可观测、配置、特性开关、安全、弹性、并发、国际化、隐私 |

## 历史适用场景记录


## whenToUse

- 需要可观测、配置、特性开关、安全、弹性、并发、国际化或隐私能力
- 跨业务的横切技术能力接入

## whenNotToUse

- 藏业务规则的实现
- 替代领域层的不变量与策略

## examples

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

## 历史契约引用（不作为新 API 入口）

| API | 名称 | 历史路径 |
|---|---|---|
| `cross-cutting/observability` | 可观测接口 | `cross-cutting/H01_observability/src` |

## 历史依赖记录

- `system:kaiwu/contracts`

## 历史反向引用

`resource-engine`、`host`、`ai-platform`

## 历史 83 Layer 归位映射（仅迁移参考）

| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |
|---|---|---|---|---|
| H01 | H01 可观测性层 | library | production | `cross-cutting/H01_observability` |
| H02 | H02 配置层 | library | production | `cross-cutting/H02_config` |
| H03 | H03 特性开关层 | library | production | `cross-cutting/H03_feature_flag` |
| H04 | H04 安全层 | library | production | `cross-cutting/H04_security` |
| H05 | H05 弹性层 | library | production | `cross-cutting/H05_resilience` |
| H06 | H06 幂等与并发层 | library | production | `cross-cutting/H06_concurrency` |
| H07 | H07 国际化与本地化层 | library | production | `cross-cutting/H07_i18n` |
| H08 | H08 隐私与合规层 | library | production | `cross-cutting/H08_privacy` |

## 迁移检查

- 仅用于核对旧目录生成物：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`。
- 新能力不得新增 System/Layer、#层码别名或依赖此目录作为公开 API。

[返回历史兼容目录](../%E7%9B%AE%E5%BD%95.md)
