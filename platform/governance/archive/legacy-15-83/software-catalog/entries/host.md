<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# host · 宿主与运行时（历史系统条目）

> LEGACY-ONLY：本页仅记录旧 15 System / 83 Layer 目录映射与存量消费者，不代表当前目标架构、能力目录或新产品选型。

| 栏 | 内容 |
|---|---|
| 历史实体引用 | `system:kaiwu/host` |
| 历史 Domain | delivery-runtime |
| 历史 Owner | `group:platform/host` |
| 历史 Lifecycle | production |
| 版本 | 1.0.0 |
| 消费类型 | runtime |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 历史职责描述 | 装配根、事务协调、任务调度、内核能力、运行时挂载 |

## 历史适用场景记录


## whenToUse

- 选用 host 运行形态的通用宿主：登录、SSR、同源 API、权限与审计上下文
- 需要装配根 C05 或内核能力 F07

## whenNotToUse

- runtime: standalone 且自带界面与登录的项目
- 在业务代码里直接依赖宿主内部实现

## examples

- `projects/cockpit`
- `projects/storefront`

## 发布记录（releases）

| 版本 | 日期 | 摘要 |
|---|---|---|
| 1.0.0 | 2026-12-22 | 定为 1.0.0 稳定基线：装配根、通用宿主与内核能力定版 |

## 系统门面命名空间

入口 `platform/host/index.mjs`，按层命名空间导出（不做扁平合并，避免同名导出碰撞）：

| 命名空间 | 来源模块 |
|---|---|
| `compositionRoot` | `platform/host/C05_composition_root/src/index.mjs` |
| `scheduler` | `platform/host/C04_scheduler/src/index.mjs` |
| `transaction` | `platform/host/C03_transaction/src/index.mjs` |
| `kernel` | `platform/host/F07_kernel_capability/src/index.mjs` |

## 历史契约引用（不作为新 API 入口）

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
- 消费历史契约 `api:contracts/ports`

## 历史反向引用

`iam`、`delivery`

## 历史 83 Layer 归位映射（仅迁移参考）

| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |
|---|---|---|---|---|
| C03 | C03 事务协调层 | scaffold | experimental | `host/C03_transaction` |
| C04 | C04 任务调度与后台作业层 | scaffold | experimental | `host/C04_scheduler` |
| C05 | C05 入口与装配层 | library | production | `host/C05_composition_root` |
| F07 | F07 内核能力层 | library | production | `host/F07_kernel_capability` |
| I06 | I06 运行时与资源层 | scaffold | experimental | `host/I06_runtime` |

## 迁移检查

- 仅用于核对旧目录生成物：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`。
- 新能力不得新增 System/Layer、#层码别名或依赖此目录作为公开 API。

[返回历史兼容目录](../%E7%9B%AE%E5%BD%95.md)
