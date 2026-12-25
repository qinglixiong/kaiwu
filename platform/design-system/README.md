<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# design-system · 设计系统

> 令牌、主题、组件、规范与展台

| 栏 | 内容 |
|---|---|
| System | `design-system` |
| Domain | experience |
| Owner | `group:platform/design-system` |
| Lifecycle | production |
| 版本 | 1.0.0（兼容策略 semver） |
| 消费类型 | runtime |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 组件数 | 3 层 |

## 怎么用

- **项目按需选用**：项目是主体，本系统是可复用平台能力；需要时在 `projects/<id>/project.json` 的 `systems` 中声明 `design-system`（门禁 R-ARCH-08 校验；源码引用必须声明对应系统；`runtime: host`（含缺省）须声明 `host`）。
- **代码入口（系统门面）**：项目经 `#platform/design-system` 按层命名空间取用，例如 `import { interaction, rendering, designSystem } from '#platform/design-system'`；门面入口 `platform/design-system/index.mjs`，平台层间依赖仍走 `#层码` 正门。
- **改能力**：先改 `governance/J02_docs/software-catalog/catalog.json` 与对应契约，再跑 `node kaiwu.mjs check --scope <受影响层码>`（局部验证；阶段性验收才用 `node kaiwu.mjs verify --full`）。

## 适用场景

- 需要统一设计令牌、主题、外观套或组件库的界面开发
- 通过 #platform/design-system 取用交互、渲染、设计系统三层能力

## 示例

- `projects/crud-kit`

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `design-system/tokens` | 设计令牌 | `design-system/A10_design_system/tokens` |
| `design-system/components` | 组件契约 | `design-system/A10_design_system/components` |

## 消费契约（consumesApis）

不消费其他系统的对外契约。

## 依赖系统（dependsOn）

- `system:kaiwu/app-shell`（[app-shell](../app-shell/README.md)）
- `system:kaiwu/client-runtime`（[client-runtime](../client-runtime/README.md)）

## 被依赖（反向）

[app-shell](../app-shell/README.md)、[client-runtime](../client-runtime/README.md)、[resource-engine](../resource-engine/README.md)、[host](../host/README.md)

## 归位组件（3 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 | 层卡 |
|---|---|---|---|---|---|
| A02 | A02 交互层 | library | production | `design-system/A02_interaction` | [README](./A02_interaction/README.md) |
| A08 | A08 渲染与平台绑定层 | library | production | `design-system/A08_rendering` | [README](./A08_rendering/README.md) |
| A10 | A10 设计系统层 | library | production | `design-system/A10_design_system` | [README](./A10_design_system/README.md) |

## 验收信号

- 系统门牌一致：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`
- 局部验证：`node kaiwu.mjs check --scope <层码>`（默认不跑全量；全量用 `node kaiwu.mjs verify --full`）

[查看软件目录条目](../governance/J02_docs/software-catalog/entries/design-system.md)
