<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# host · 宿主与运行时（历史系统门牌）

> LEGACY-ONLY：本 README 是旧 15/83 结构的生成投影，不代表当前目标架构或稳定能力承诺。不得据此为新产品添加 systems 字段、#层码依赖或固定目录。

> 装配根、事务协调、任务调度、内核能力、运行时挂载

| 栏 | 内容 |
|---|---|
| 历史 System | `host` |
| 历史 Domain | delivery-runtime |
| 历史 Owner | `group:platform/host` |
| 历史 Lifecycle | production |
| 版本 | 1.0.0（兼容策略 semver） |
| 消费类型 | runtime |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 历史组件数 | 5 |

## 迁移说明（不是新项目用法）

- 本页只帮助识别历史目录、旧 import alias 和旧项目装配字段；新产品不得通过 `project.json.systems` 选用旧 System。
- 新产品通过 `platform/tools/create-product.mjs` 创建独立仓库，按需消费 capability assets、公开契约和明确版本/provenance。
- 本页中的 lifecycle、version、support 和 API 记录是历史登记，不构成当前支持承诺或安全/兼容保证。
- **历史代码入口**：旧代码可能通过 `#platform/host` / `#层码` 访问本目录；这些别名仅为兼容迁移保留。新代码不得新增层码别名或私有路径依赖，应消费已登记的公开 capability entrypoint / contract。
- 旧目录数据维护仅用于迁移对账；新能力登记到 capability manifest / public contract，不得新增旧 System/Layer。

## 历史适用场景

- 选用 host 运行形态的通用宿主：登录、SSR、同源 API、权限与审计上下文
- 需要装配根 C05 或内核能力 F07

## 历史示例

- `projects/cockpit`
- `projects/storefront`

## 历史契约引用

| API | 名称 | 历史路径 |
|---|---|---|
| `host/composition` | 宿主装配入口 | `host/C05_composition_root/src` |

## 历史依赖记录

- `system:kaiwu/ai-platform`
- `system:kaiwu/app-shell`
- `system:kaiwu/contracts`
- `system:kaiwu/cross-cutting`
- `system:kaiwu/data`
- `system:kaiwu/design-system`
- `system:kaiwu/iam`
- `system:kaiwu/integration`
- `system:kaiwu/resource-engine`
- `api:contracts/ports`

## 历史 83 Layer 归位映射（仅迁移参考）

| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |
|---|---|---|---|---|
| C03 | C03 事务协调层 | scaffold | experimental | `host/C03_transaction` | [README](./C03_transaction/README.md) |
| C04 | C04 任务调度与后台作业层 | scaffold | experimental | `host/C04_scheduler` | [README](./C04_scheduler/README.md) |
| C05 | C05 入口与装配层 | library | production | `host/C05_composition_root` | [README](./C05_composition_root/README.md) |
| F07 | F07 内核能力层 | library | production | `host/F07_kernel_capability` | [README](./F07_kernel_capability/README.md) |
| I06 | I06 运行时与资源层 | scaffold | experimental | `host/I06_runtime` | [README](./I06_runtime/README.md) |

## 迁移检查

- 仅用于历史目录一致性：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`。
- 旧层码检查不是新架构门禁；新模块边界通过 capability manifest、公开入口和依赖图验证。

[查看历史软件目录条目](../../../platform/governance/archive/legacy-15-83/software-catalog/entries/host.md)
