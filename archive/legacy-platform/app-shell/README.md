<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# app-shell · 外壳与导航（历史系统门牌）

> LEGACY-ONLY：本 README 是旧 15/83 结构的生成投影，不代表当前目标架构或稳定能力承诺。不得据此为新产品添加 systems 字段、#层码依赖或固定目录。

> 五区壳、槽位契约、多壳切换、导航

| 栏 | 内容 |
|---|---|
| 历史 System | `app-shell` |
| 历史 Domain | experience |
| 历史 Owner | `group:platform/app-shell` |
| 历史 Lifecycle | production |
| 版本 | 1.0.0（兼容策略 semver） |
| 消费类型 | runtime |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 历史组件数 | 1 |

## 迁移说明（不是新项目用法）

- 本页只帮助识别历史目录、旧 import alias 和旧项目装配字段；新产品不得通过 `project.json.systems` 选用旧 System。
- 新产品通过 `platform/tools/create-product.mjs` 创建独立仓库，按需消费 capability assets、公开契约和明确版本/provenance。
- 本页中的 lifecycle、version、support 和 API 记录是历史登记，不构成当前支持承诺或安全/兼容保证。
- **历史代码入口**：旧代码可能通过 `#platform/app-shell` / `#层码` 访问本目录；这些别名仅为兼容迁移保留。新代码不得新增层码别名或私有路径依赖，应消费已登记的公开 capability entrypoint / contract。
- 旧目录数据维护仅用于迁移对账；新能力登记到 capability manifest / public contract，不得新增旧 System/Layer。

## 历史适用场景

- 需要五区外壳、槽位契约、导航与页面模型（h、createPageModel）
- host 或 standalone 项目的页面 view.mjs

## 历史示例

- `projects/cockpit`
- `projects/storefront`

## 历史契约引用

| API | 名称 | 历史路径 |
|---|---|---|
| `app-shell/slots` | 槽位契约 | `design-system/A10_design_system/shells` |

## 历史依赖记录

- `system:kaiwu/client-runtime`
- `system:kaiwu/contracts`
- `system:kaiwu/design-system`
- `api:design-system/tokens`
- `api:design-system/components`

## 历史 83 Layer 归位映射（仅迁移参考）

| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |
|---|---|---|---|---|
| A01 | A01 视图层 | library | production | `app-shell/A01_view` | [README](./A01_view/README.md) |

## 迁移检查

- 仅用于历史目录一致性：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`。
- 旧层码检查不是新架构门禁；新模块边界通过 capability manifest、公开入口和依赖图验证。

[查看历史软件目录条目](../../../platform/governance/archive/legacy-15-83/software-catalog/entries/app-shell.md)
