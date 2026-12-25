<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# design-system · 设计系统（历史系统门牌）

> LEGACY-ONLY：本 README 是旧 15/83 结构的生成投影，不代表当前目标架构或稳定能力承诺。不得据此为新产品添加 systems 字段、#层码依赖或固定目录。

> 令牌、主题、组件、规范与展台

| 栏 | 内容 |
|---|---|
| 历史 System | `design-system` |
| 历史 Domain | experience |
| 历史 Owner | `group:platform/design-system` |
| 历史 Lifecycle | production |
| 版本 | 1.0.0（兼容策略 semver） |
| 消费类型 | runtime |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 历史组件数 | 3 |

## 迁移说明（不是新项目用法）

- 本页只帮助识别历史目录、旧 import alias 和旧项目装配字段；新产品不得通过 `project.json.systems` 选用旧 System。
- 新产品通过 `platform/tools/create-product.mjs` 创建独立仓库，按需消费 capability assets、公开契约和明确版本/provenance。
- 本页中的 lifecycle、version、support 和 API 记录是历史登记，不构成当前支持承诺或安全/兼容保证。
- **历史代码入口**：旧代码可能通过 `#platform/design-system` / `#层码` 访问本目录；这些别名仅为兼容迁移保留。新代码不得新增层码别名或私有路径依赖，应消费已登记的公开 capability entrypoint / contract。
- 旧目录数据维护仅用于迁移对账；新能力登记到 capability manifest / public contract，不得新增旧 System/Layer。

## 历史适用场景

- 需要统一设计令牌、主题、外观套或组件库的界面开发
- 通过 #platform/design-system 取用交互、渲染、设计系统三层能力

## 历史示例

- `projects/crud-kit`

## 历史契约引用

| API | 名称 | 历史路径 |
|---|---|---|
| `design-system/tokens` | 设计令牌 | `design-system/A10_design_system/tokens` |
| `design-system/components` | 组件契约 | `design-system/A10_design_system/components` |

## 历史依赖记录

- `system:kaiwu/app-shell`
- `system:kaiwu/client-runtime`

## 历史 83 Layer 归位映射（仅迁移参考）

| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |
|---|---|---|---|---|
| A02 | A02 交互层 | library | production | `design-system/A02_interaction` | [README](./A02_interaction/README.md) |
| A08 | A08 渲染与平台绑定层 | library | production | `design-system/A08_rendering` | [README](./A08_rendering/README.md) |
| A10 | A10 设计系统层 | library | production | `design-system/A10_design_system` | [README](./A10_design_system/README.md) |

## 迁移检查

- 仅用于历史目录一致性：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`。
- 旧层码检查不是新架构门禁；新模块边界通过 capability manifest、公开入口和依赖图验证。

[查看历史软件目录条目](../../../platform/governance/archive/legacy-15-83/software-catalog/entries/design-system.md)
