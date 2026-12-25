<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# host · 宿主与运行时

> 装配根、事务协调、任务调度、内核能力、运行时挂载

| 栏 | 内容 |
|---|---|
| System | `host` |
| Domain | delivery-runtime |
| Owner | `group:platform/host` |
| Lifecycle | production |
| 版本 | 1.0.0（兼容策略 semver） |
| 消费类型 | runtime |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 组件数 | 5 层 |

## 怎么用

- **项目按需选用**：项目是主体，本系统是可复用平台能力；需要时在 `projects/<id>/project.json` 的 `systems` 中声明 `host`（门禁 R-ARCH-08 校验；源码引用必须声明对应系统；`runtime: host`（含缺省）须声明 `host`）。
- **代码入口（系统门面）**：项目经 `#platform/host` 按层命名空间取用，例如 `import { compositionRoot, scheduler, transaction, kernel } from '#platform/host'`；门面入口 `platform/host/index.mjs`，平台层间依赖仍走 `#层码` 正门。
- **改能力**：先改 `governance/J02_docs/software-catalog/catalog.json` 与对应契约，再跑 `node kaiwu.mjs check --scope <受影响层码>`（局部验证；阶段性验收才用 `node kaiwu.mjs verify --full`）。

## 适用场景

- 选用 host 运行形态的通用宿主：登录、SSR、同源 API、权限与审计上下文
- 需要装配根 C05 或内核能力 F07

## 示例

- `projects/cockpit`
- `projects/storefront`

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `host/composition` | 宿主装配入口 | `host/C05_composition_root/src` |

## 消费契约（consumesApis）

- `api:contracts/ports`

## 依赖系统（dependsOn）

- `system:kaiwu/ai-platform`（[ai-platform](../ai-platform/README.md)）
- `system:kaiwu/app-shell`（[app-shell](../app-shell/README.md)）
- `system:kaiwu/contracts`（[contracts](../contracts/README.md)）
- `system:kaiwu/cross-cutting`（[cross-cutting](../cross-cutting/README.md)）
- `system:kaiwu/data`（[data](../data/README.md)）
- `system:kaiwu/design-system`（[design-system](../design-system/README.md)）
- `system:kaiwu/iam`（[iam](../iam/README.md)）
- `system:kaiwu/integration`（[integration](../integration/README.md)）
- `system:kaiwu/resource-engine`（[resource-engine](../resource-engine/README.md)）

## 被依赖（反向）

[iam](../iam/README.md)、[delivery](../delivery/README.md)

## 归位组件（5 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 | 层卡 |
|---|---|---|---|---|---|
| C03 | C03 事务协调层 | scaffold | experimental | `host/C03_transaction` | [README](./C03_transaction/README.md) |
| C04 | C04 任务调度与后台作业层 | scaffold | experimental | `host/C04_scheduler` | [README](./C04_scheduler/README.md) |
| C05 | C05 入口与装配层 | library | production | `host/C05_composition_root` | [README](./C05_composition_root/README.md) |
| F07 | F07 内核能力层 | library | production | `host/F07_kernel_capability` | [README](./F07_kernel_capability/README.md) |
| I06 | I06 运行时与资源层 | scaffold | experimental | `host/I06_runtime` | [README](./I06_runtime/README.md) |

## 验收信号

- 系统门牌一致：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`
- 局部验证：`node kaiwu.mjs check --scope <层码>`（默认不跑全量；全量用 `node kaiwu.mjs verify --full`）

[查看软件目录条目](../governance/J02_docs/software-catalog/entries/host.md)
