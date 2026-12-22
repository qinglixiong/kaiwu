<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# design-system · 设计系统

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/design-system` |
| Domain | experience |
| Owner | `group:platform/design-system` |
| Lifecycle | production |
| 版本 | 1.0.0 |
| 消费类型 | runtime |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 一句话职责 | 令牌、主题、组件、规范与展台 |

## 适用场景（whenToUse）

- 需要统一设计令牌、主题、外观套或组件库的界面开发
- 通过 #platform/design-system 取用交互、渲染、设计系统三层能力

## 不适用场景（whenNotToUse）

- 与界面无关的服务端脚本或纯数据任务
- 想绕过设计令牌直接写裸色或临时组件

## 示例（examples）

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

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `design-system/tokens` | 设计令牌 | `design-system/A10_design_system/tokens` |
| `design-system/components` | 组件契约 | `design-system/A10_design_system/components` |

## 依赖（dependsOn / consumesApis）

- 依赖 `system:kaiwu/app-shell`（[app-shell](./app-shell.md)）
- 依赖 `system:kaiwu/client-runtime`（[client-runtime](./client-runtime.md)）

## 被依赖（反向）

[app-shell](./app-shell.md)、[client-runtime](./client-runtime.md)、[resource-engine](./resource-engine.md)、[host](./host.md)

## 归位层（3 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
|---|---|---|---|---|
| A02 | A02 交互层 | library | production | `design-system/A02_interaction` |
| A08 | A08 渲染与平台绑定层 | library | production | `design-system/A08_rendering` |
| A10 | A10 设计系统层 | library | production | `design-system/A10_design_system` |

## 验收信号

- 目录门禁：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
