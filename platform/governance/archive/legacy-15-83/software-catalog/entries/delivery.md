<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# delivery · 交付与发布（历史系统条目）

> LEGACY-ONLY：本页仅记录旧 15 System / 83 Layer 目录映射与存量消费者，不代表当前目标架构、能力目录或新产品选型。

| 栏 | 内容 |
|---|---|
| 历史实体引用 | `system:kaiwu/delivery` |
| 历史 Domain | delivery-runtime |
| 历史 Owner | `group:platform/delivery` |
| 历史 Lifecycle | production |
| 版本 | 1.0.0 |
| 消费类型 | tooling |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 历史职责描述 | 构建编排、制品、部署、发布回滚、流水线与基础设施即代码 |

## 历史适用场景记录


## whenToUse

- 开发/交付期：构建编排、制品、部署清单、发布流水线与 IaC 配置
- 仓库生成器与交付剖面构建

## whenNotToUse

- 项目运行时代码引用（工具型系统不提供运行时门面）
- 业务页面或 API 逻辑

## examples

- `platform/delivery/README.md`

## 发布记录（releases）

| 版本 | 日期 | 摘要 |
|---|---|---|
| 1.0.0 | 2026-12-22 | 定为 1.0.0 稳定基线：构建编排与交付工具定版 |

## 系统门面命名空间

本系统未开门面：门面仅面向 `consumption=runtime` 且 `lifecycle=production` 的系统；按归位层 `#层码` 正门使用。

## 历史契约引用（不作为新 API 入口）

| API | 名称 | 历史路径 |
|---|---|---|
| `delivery/build` | 构建编排入口 | `delivery/I01_build/build-all.mjs` |
| `delivery/deploy` | 部署清单 | `delivery/I05_deploy/部署清单.yaml` |

## 历史依赖记录

- `system:kaiwu/contracts`
- `system:kaiwu/host`
- 消费历史契约 `api:contracts/ports`

## 历史反向引用

暂无登记。

## 历史 83 Layer 归位映射（仅迁移参考）

| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |
|---|---|---|---|---|
| I01 | I01 构建与打包层 | tooling | production | `delivery/I01_build` |
| I04 | I04 制品与依赖层 | scaffold | experimental | `delivery/I04_artifact` |
| I05 | I05 部署编排层 | tooling | production | `delivery/I05_deploy` |
| I07 | I07 发布与回滚层 | scaffold | experimental | `delivery/I07_release` |
| I08 | I08 流水线层 | tooling | production | `delivery/I08_pipeline` |
| I09 | I09 基础设施即代码层 | scaffold | experimental | `delivery/I09_iac` |

## 迁移检查

- 仅用于核对旧目录生成物：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`。
- 新能力不得新增 System/Layer、#层码别名或依赖此目录作为公开 API。

[返回历史兼容目录](../%E7%9B%AE%E5%BD%95.md)
