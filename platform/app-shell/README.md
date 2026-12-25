<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# app-shell · 外壳与导航

> 五区壳、槽位契约、多壳切换、导航

| 栏 | 内容 |
|---|---|
| System | `app-shell` |
| Domain | experience |
| Owner | `group:platform/app-shell` |
| Lifecycle | production |
| 版本 | 1.0.0（兼容策略 semver） |
| 消费类型 | runtime |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 组件数 | 1 层 |

## 怎么用

- **项目按需选用**：项目是主体，本系统是可复用平台能力；需要时在 `projects/<id>/project.json` 的 `systems` 中声明 `app-shell`（门禁 R-ARCH-08 校验；源码引用必须声明对应系统；`runtime: host`（含缺省）须声明 `host`）。
- **代码入口（系统门面）**：项目经 `#platform/app-shell` 按层命名空间取用，例如 `import { view } from '#platform/app-shell'`；门面入口 `platform/app-shell/index.mjs`，平台层间依赖仍走 `#层码` 正门。
- **改能力**：先改 `governance/J02_docs/software-catalog/catalog.json` 与对应契约，再跑 `node kaiwu.mjs check --scope <受影响层码>`（局部验证；阶段性验收才用 `node kaiwu.mjs verify --full`）。

## 适用场景

- 需要五区外壳、槽位契约、导航与页面模型（h、createPageModel）
- host 或 standalone 项目的页面 view.mjs

## 示例

- `projects/cockpit`
- `projects/storefront`

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `app-shell/slots` | 槽位契约 | `design-system/A10_design_system/shells` |

## 消费契约（consumesApis）

- `api:design-system/tokens`
- `api:design-system/components`

## 依赖系统（dependsOn）

- `system:kaiwu/client-runtime`（[client-runtime](../client-runtime/README.md)）
- `system:kaiwu/contracts`（[contracts](../contracts/README.md)）
- `system:kaiwu/design-system`（[design-system](../design-system/README.md)）

## 被依赖（反向）

[design-system](../design-system/README.md)、[host](../host/README.md)

## 归位组件（1 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 | 层卡 |
|---|---|---|---|---|---|
| A01 | A01 视图层 | library | production | `app-shell/A01_view` | [README](./A01_view/README.md) |

## 验收信号

- 系统门牌一致：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`
- 局部验证：`node kaiwu.mjs check --scope <层码>`（默认不跑全量；全量用 `node kaiwu.mjs verify --full`）

[查看软件目录条目](../governance/J02_docs/software-catalog/entries/app-shell.md)
