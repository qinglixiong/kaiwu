<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# design-system · 设计系统（历史系统条目）

> LEGACY-ONLY：本页仅记录旧 15 System / 83 Layer 目录映射与存量消费者，不代表当前目标架构、能力目录或新产品选型。

| 栏 | 内容 |
|---|---|
| 历史实体引用 | `system:kaiwu/design-system` |
| 历史 Domain | experience |
| 历史 Owner | `group:platform/design-system` |
| 历史 Lifecycle | production |
| 版本 | 1.0.0 |
| 消费类型 | runtime |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 历史职责描述 | 令牌、主题、组件、规范与展台 |

## 历史适用场景记录


## whenToUse

- 需要统一设计令牌、主题、外观套或组件库的界面开发
- 通过 #platform/design-system 取用交互、渲染、设计系统三层能力

## whenNotToUse

- 与界面无关的服务端脚本或纯数据任务
- 想绕过设计令牌直接写裸色或临时组件

## examples

- `projects/crud-kit`

## 发布记录（releases）

| 版本 | 日期 | 摘要 |
|---|---|---|
| 1.0.0 | 2026-12-22 | 定为 1.0.0 稳定基线：三套外观与组件规范随目录 v2 定版 |

## 系统门面命名空间

入口 `platform/design-system/index.mjs`，按层命名空间导出（不做扁平合并，避免同名导出碰撞）：

| 命名空间 | 来源模块 |
|---|---|
| `interaction` | `platform/design-system/A02_interaction/src/index.mjs` |
| `rendering` | `platform/design-system/A08_rendering/src/index.mjs` |
| `designSystem` | `platform/design-system/A10_design_system/src/index.mjs` |

## 历史契约引用（不作为新 API 入口）

| API | 名称 | 历史路径 |
|---|---|---|
| `design-system/tokens` | 设计令牌 | `design-system/A10_design_system/tokens` |
| `design-system/components` | 组件契约 | `design-system/A10_design_system/components` |

## 历史依赖记录

- `system:kaiwu/app-shell`
- `system:kaiwu/client-runtime`

## 历史反向引用

`app-shell`、`client-runtime`、`resource-engine`、`host`

## 历史 83 Layer 归位映射（仅迁移参考）

| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |
|---|---|---|---|---|
| A02 | A02 交互层 | library | production | `design-system/A02_interaction` |
| A08 | A08 渲染与平台绑定层 | library | production | `design-system/A08_rendering` |
| A10 | A10 设计系统层 | library | production | `design-system/A10_design_system` |

## 迁移检查

- 仅用于核对旧目录生成物：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`。
- 新能力不得新增 System/Layer、#层码别名或依赖此目录作为公开 API。

[返回历史兼容目录](../%E7%9B%AE%E5%BD%95.md)
