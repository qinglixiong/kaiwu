<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# client-runtime · 端侧运行时（历史系统条目）

> LEGACY-ONLY：本页仅记录旧 15 System / 83 Layer 目录映射与存量消费者，不代表当前目标架构、能力目录或新产品选型。

| 栏 | 内容 |
|---|---|
| 历史实体引用 | `system:kaiwu/client-runtime` |
| 历史 Domain | experience |
| 历史 Owner | `group:platform/client-runtime` |
| 历史 Lifecycle | experimental |
| 版本 | 0.1.0 |
| 消费类型 | runtime |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 历史职责描述 | 端侧状态、用例、计算、数据访问、本地存储、平台适配 |

## 历史适用场景记录


## whenToUse

- 端侧状态管理、本地存储或远程数据访问的评估性使用
- 设计端侧离线与平台适配方案时参考

## whenNotToUse

- 新项目的稳定起步能力（尚未到 production）
- 需要长期兼容承诺的对外交付

## examples

- `platform/client-runtime/A03_state/README.md`

## 发布记录（releases）

| 版本 | 日期 | 摘要 |
|---|---|---|
| 0.1.0 | 2026-12-22 | 定为 0.1.0 实验基线：端侧状态与数据访问仍在收敛 |

## 系统门面命名空间

本系统未开门面：门面仅面向 `consumption=runtime` 且 `lifecycle=production` 的系统；按归位层 `#层码` 正门使用。

## 历史契约引用（不作为新 API 入口）

| API | 名称 | 历史路径 |
|---|---|---|
| `client-runtime/state` | 端侧状态接口 | `client-runtime/A03_state/src` |

## 历史依赖记录

- `system:kaiwu/contracts`
- `system:kaiwu/design-system`
- 消费历史契约 `api:design-system/components`
- 消费历史契约 `api:contracts/ports`

## 历史反向引用

`design-system`、`app-shell`、`quality`

## 历史 83 Layer 归位映射（仅迁移参考）

| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |
|---|---|---|---|---|
| A03 | A03 状态层 | library | production | `client-runtime/A03_state` |
| A04 | A04 端侧用例层 | scaffold | experimental | `client-runtime/A04_use_case` |
| A05 | A05 端侧计算层 | library | production | `client-runtime/A05_compute` |
| A06 | A06 端侧数据访问层 | library | production | `client-runtime/A06_data_access` |
| A07 | A07 端侧存储层 | scaffold | experimental | `client-runtime/A07_local_storage` |
| A09 | A09 平台适配层 | scaffold | experimental | `client-runtime/A09_platform_adapter` |

## 迁移检查

- 仅用于核对旧目录生成物：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`。
- 新能力不得新增 System/Layer、#层码别名或依赖此目录作为公开 API。

[返回历史兼容目录](../%E7%9B%AE%E5%BD%95.md)
