<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# quality · 质量与测试（历史系统条目）

> LEGACY-ONLY：本页仅记录旧 15 System / 83 Layer 目录映射与存量消费者，不代表当前目标架构、能力目录或新产品选型。

| 栏 | 内容 |
|---|---|
| 历史实体引用 | `system:kaiwu/quality` |
| 历史 Domain | delivery-runtime |
| 历史 Owner | `group:platform/quality` |
| 历史 Lifecycle | production |
| 版本 | 1.0.0 |
| 消费类型 | tooling |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 历史职责描述 | 测试与验收、门禁脚本与工具、测试夹具与数据 |

## 历史适用场景记录


## whenToUse

- 开发期：测试与验收、统一门禁脚本、测试夹具与数据
- 新增或调整门禁时登记到检查全部.mjs

## whenNotToUse

- 项目运行时引用（工具型系统不提供运行时门面）
- 产物或业务功能实现

## examples

- `platform/quality/README.md`

## 发布记录（releases）

| 版本 | 日期 | 摘要 |
|---|---|---|
| 1.0.0 | 2026-12-22 | 定为 1.0.0 稳定基线：质量与测试工具定版 |

## 系统门面命名空间

本系统未开门面：门面仅面向 `consumption=runtime` 且 `lifecycle=production` 的系统；按归位层 `#层码` 正门使用。

## 历史契约引用（不作为新 API 入口）

| API | 名称 | 历史路径 |
|---|---|---|
| `quality/gate` | 统一门禁入口 | `quality/J06_scripts/脚本/检查全部.mjs` |

## 历史依赖记录

- `system:kaiwu/client-runtime`
- `system:kaiwu/data`
- `system:kaiwu/governance`
- 消费历史契约 `api:governance/rules`

## 历史反向引用

暂无登记。

## 历史 83 Layer 归位映射（仅迁移参考）

| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |
|---|---|---|---|---|
| I03 | I03 测试与验收层 | library | production | `quality/I03_test` |
| J06 | J06 脚本与工具层 | tooling | production | `quality/J06_scripts` |
| J07 | J07 测试夹具与数据层 | tooling | production | `quality/J07_fixtures` |

## 迁移检查

- 仅用于核对旧目录生成物：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`。
- 新能力不得新增 System/Layer、#层码别名或依赖此目录作为公开 API。

[返回历史兼容目录](../%E7%9B%AE%E5%BD%95.md)
