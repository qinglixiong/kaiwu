<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# client-runtime · 端侧运行时（历史系统门牌）

> LEGACY-ONLY：本 README 是旧 15/83 结构的生成投影，不代表当前目标架构或稳定能力承诺。不得据此为新产品添加 systems 字段、#层码依赖或固定目录。

> 端侧状态、用例、计算、数据访问、本地存储、平台适配

| 栏 | 内容 |
|---|---|
| 历史 System | `client-runtime` |
| 历史 Domain | experience |
| 历史 Owner | `group:platform/client-runtime` |
| 历史 Lifecycle | experimental |
| 版本 | 0.1.0（兼容策略 semver） |
| 消费类型 | runtime |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 历史组件数 | 6 |

## 迁移说明（不是新项目用法）

- 本页只帮助识别历史目录、旧 import alias 和旧项目装配字段；新产品不得通过 `project.json.systems` 选用旧 System。
- 新产品通过 `platform/tools/create-product.mjs` 创建独立仓库，按需消费 capability assets、公开契约和明确版本/provenance。
- 本页中的 lifecycle、version、support 和 API 记录是历史登记，不构成当前支持承诺或安全/兼容保证。
- **历史代码入口**：旧代码可能通过 `#层码` / `#层码` 访问本目录；这些别名仅为兼容迁移保留。新代码不得新增层码别名或私有路径依赖，应消费已登记的公开 capability entrypoint / contract。
- 旧目录数据维护仅用于迁移对账；新能力登记到 capability manifest / public contract，不得新增旧 System/Layer。

## 历史适用场景

- 端侧状态管理、本地存储或远程数据访问的评估性使用
- 设计端侧离线与平台适配方案时参考

## 历史示例

- `platform/client-runtime/A03_state/README.md`

## 历史契约引用

| API | 名称 | 历史路径 |
|---|---|---|
| `client-runtime/state` | 端侧状态接口 | `client-runtime/A03_state/src` |

## 历史依赖记录

- `system:kaiwu/contracts`
- `system:kaiwu/design-system`
- `api:design-system/components`
- `api:contracts/ports`

## 历史 83 Layer 归位映射（仅迁移参考）

| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |
|---|---|---|---|---|
| A03 | A03 状态层 | library | production | `client-runtime/A03_state` | [README](./A03_state/README.md) |
| A04 | A04 端侧用例层 | scaffold | experimental | `client-runtime/A04_use_case` | [README](./A04_use_case/README.md) |
| A05 | A05 端侧计算层 | library | production | `client-runtime/A05_compute` | [README](./A05_compute/README.md) |
| A06 | A06 端侧数据访问层 | library | production | `client-runtime/A06_data_access` | [README](./A06_data_access/README.md) |
| A07 | A07 端侧存储层 | scaffold | experimental | `client-runtime/A07_local_storage` | [README](./A07_local_storage/README.md) |
| A09 | A09 平台适配层 | scaffold | experimental | `client-runtime/A09_platform_adapter` | [README](./A09_platform_adapter/README.md) |

## 迁移检查

- 仅用于历史目录一致性：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`。
- 旧层码检查不是新架构门禁；新模块边界通过 capability manifest、公开入口和依赖图验证。

[查看历史软件目录条目](../../../platform/governance/archive/legacy-15-83/software-catalog/entries/client-runtime.md)
