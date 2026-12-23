<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# host · 宿主与运行时

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/host` |
| Domain | delivery-runtime |
| Owner | `group:platform/host` |
| Lifecycle | production |
| 版本 | 1.0.0 |
| 消费类型 | runtime |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 一句话职责 | 装配根、事务协调、任务调度、内核能力、运行时挂载 |

## 适用场景（whenToUse）

- 选用 host 运行形态的通用宿主：登录、SSR、同源 API、权限与审计上下文
- 需要装配根 C05 或内核能力 F07

## 不适用场景（whenNotToUse）

- runtime: standalone 且自带界面与登录的项目
- 在业务代码里直接依赖宿主内部实现

## 示例（examples）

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

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `host/composition` | 宿主装配入口 | `host/C05_composition_root/src` |

## 依赖（dependsOn / consumesApis）

- 依赖 `system:kaiwu/ai-platform`（[ai-platform](./ai-platform.md)）
- 依赖 `system:kaiwu/app-shell`（[app-shell](./app-shell.md)）
- 依赖 `system:kaiwu/contracts`（[contracts](./contracts.md)）
- 依赖 `system:kaiwu/cross-cutting`（[cross-cutting](./cross-cutting.md)）
- 依赖 `system:kaiwu/data`（[data](./data.md)）
- 依赖 `system:kaiwu/design-system`（[design-system](./design-system.md)）
- 依赖 `system:kaiwu/iam`（[iam](./iam.md)）
- 依赖 `system:kaiwu/integration`（[integration](./integration.md)）
- 依赖 `system:kaiwu/resource-engine`（[resource-engine](./resource-engine.md)）
- 消费契约 `api:contracts/ports`

## 被依赖（反向）

[iam](./iam.md)、[delivery](./delivery.md)

## 归位层（5 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
|---|---|---|---|---|
| C03 | C03 事务协调层 | scaffold | experimental | `host/C03_transaction` |
| C04 | C04 任务调度与后台作业层 | scaffold | experimental | `host/C04_scheduler` |
| C05 | C05 入口与装配层 | library | production | `host/C05_composition_root` |
| F07 | F07 内核能力层 | library | production | `host/F07_kernel_capability` |
| I06 | I06 运行时与资源层 | scaffold | experimental | `host/I06_runtime` |

## 验收信号

- 目录门禁：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
