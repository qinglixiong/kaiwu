<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# app-shell · 外壳与导航

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/app-shell` |
| Domain | experience |
| Owner | `group:platform/app-shell` |
| Lifecycle | production |
| 版本 | 1.0.0 |
| 消费类型 | runtime |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 一句话职责 | 五区壳、槽位契约、多壳切换、导航 |

## 适用场景（whenToUse）

- 需要五区外壳、槽位契约、导航与页面模型（h、createPageModel）
- host 或 standalone 项目的页面 view.mjs

## 不适用场景（whenNotToUse）

- 只需要纯静态 HTML 资产而不使用页面模型
- 要在平台层间替代 #层码 直接依赖外壳实现

## 示例（examples）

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

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `app-shell/slots` | 槽位契约 | `design-system/A10_design_system/shells` |

## 依赖（dependsOn / consumesApis）

- 依赖 `system:kaiwu/client-runtime`（[client-runtime](./client-runtime.md)）
- 依赖 `system:kaiwu/contracts`（[contracts](./contracts.md)）
- 依赖 `system:kaiwu/design-system`（[design-system](./design-system.md)）
- 消费契约 `api:design-system/tokens`
- 消费契约 `api:design-system/components`

## 被依赖（反向）

[design-system](./design-system.md)、[host](./host.md)

## 归位层（1 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
|---|---|---|---|---|
| A01 | A01 视图层 | library | production | `app-shell/A01_view` |

## 验收信号

- 目录门禁：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
