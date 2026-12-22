<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# design-system · 设计系统

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/design-system` |
| Domain | experience |
| Owner | `group:platform/design-system` |
| Lifecycle | production |
| 一句话职责 | 令牌、主题、组件、规范与展台 |

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `design-system/tokens` | 设计令牌 | `design-system/A10_design_system/tokens` |
| `design-system/components` | 组件契约 | `design-system/A10_design_system/components` |

## 依赖（dependsOn / consumesApis）

不依赖其他系统。

## 被依赖（反向）

[app-shell](./app-shell.md)、[app-shell](./app-shell.md)、[app-shell](./app-shell.md)、[client-runtime](./client-runtime.md)、[client-runtime](./client-runtime.md)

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
