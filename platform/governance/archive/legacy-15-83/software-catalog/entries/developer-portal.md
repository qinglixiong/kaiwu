<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# developer-portal · 开发者门户（历史系统条目）

> LEGACY-ONLY：本页仅记录旧 15 System / 83 Layer 目录映射与存量消费者，不代表当前目标架构、能力目录或新产品选型。

| 栏 | 内容 |
|---|---|
| 历史实体引用 | `system:kaiwu/developer-portal` |
| 历史 Domain | governance-ai |
| 历史 Owner | `group:platform/developer-portal` |
| 历史 Lifecycle | experimental |
| 版本 | 0.1.0 |
| 消费类型 | tooling |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 历史职责描述 | 软件目录与验收台：一屏看全平台系统与验收状态 |

## 历史适用场景记录


## whenToUse

- 查看验收台与平台系统总览（由 projects/console 承载）
- 评估开发者门户层口径

## whenNotToUse

- 新项目的稳定起步能力（尚未到 production）
- 项目运行时引用

## examples

- `projects/console`

## 发布记录（releases）

| 版本 | 日期 | 摘要 |
|---|---|---|
| 0.1.0 | 2026-12-22 | 定为 0.1.0 实验基线：门户层口径仍在收敛 |

## 系统门面命名空间

本系统未开门面：门面仅面向 `consumption=runtime` 且 `lifecycle=production` 的系统；按归位层 `#层码` 正门使用。

## 历史契约引用（不作为新 API 入口）

（未登记）

## 历史依赖记录

- `system:kaiwu/governance`
- 消费历史契约 `api:governance/rules`

## 历史反向引用

暂无登记。

## 历史 83 Layer 归位映射（仅迁移参考）

| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |
|---|---|---|---|---|
| J10 | J10 验收台层 | tooling | production | `developer-portal/J10_console` |

## 迁移检查

- 仅用于核对旧目录生成物：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`。
- 新能力不得新增 System/Layer、#层码别名或依赖此目录作为公开 API。

[返回历史兼容目录](../%E7%9B%AE%E5%BD%95.md)
