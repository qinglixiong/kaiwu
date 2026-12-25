<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# app-shell · 外壳与导航（历史系统条目）

> LEGACY-ONLY：本页仅记录旧 15 System / 83 Layer 目录映射与存量消费者，不代表当前目标架构、能力目录或新产品选型。

| 栏 | 内容 |
|---|---|
| 历史实体引用 | `system:kaiwu/app-shell` |
| 历史 Domain | experience |
| 历史 Owner | `group:platform/app-shell` |
| 历史 Lifecycle | production |
| 版本 | 1.0.0 |
| 消费类型 | runtime |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 历史职责描述 | 五区壳、槽位契约、多壳切换、导航 |

## 历史适用场景记录


## whenToUse

- 需要五区外壳、槽位契约、导航与页面模型（h、createPageModel）
- host 或 standalone 项目的页面 view.mjs

## whenNotToUse

- 只需要纯静态 HTML 资产而不使用页面模型
- 要在平台层间替代 #层码 直接依赖外壳实现

## examples

- `projects/cockpit`
- `projects/storefront`

## 发布记录（releases）

| 版本 | 日期 | 摘要 |
|---|---|---|
| 1.0.0 | 2026-12-22 | 定为 1.0.0 稳定基线：页面模型、五区外壳与槽位契约定版 |

## 系统门面命名空间

入口 `platform/app-shell/index.mjs`，按层命名空间导出（不做扁平合并，避免同名导出碰撞）：

| 命名空间 | 来源模块 |
|---|---|
| `view` | `platform/app-shell/A01_view/src/index.mjs` |

## 历史契约引用（不作为新 API 入口）

| API | 名称 | 历史路径 |
|---|---|---|
| `app-shell/slots` | 槽位契约 | `design-system/A10_design_system/shells` |

## 历史依赖记录

- `system:kaiwu/client-runtime`
- `system:kaiwu/contracts`
- `system:kaiwu/design-system`
- 消费历史契约 `api:design-system/tokens`
- 消费历史契约 `api:design-system/components`

## 历史反向引用

`design-system`、`host`

## 历史 83 Layer 归位映射（仅迁移参考）

| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |
|---|---|---|---|---|
| A01 | A01 视图层 | library | production | `app-shell/A01_view` |

## 迁移检查

- 仅用于核对旧目录生成物：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`。
- 新能力不得新增 System/Layer、#层码别名或依赖此目录作为公开 API。

[返回历史兼容目录](../%E7%9B%AE%E5%BD%95.md)
