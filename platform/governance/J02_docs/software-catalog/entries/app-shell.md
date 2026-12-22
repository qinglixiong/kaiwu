<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# app-shell · 外壳与导航

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/app-shell` |
| Domain | experience |
| Owner | `group:platform/app-shell` |
| Lifecycle | production |
| 一句话职责 | 五区壳、槽位契约、多壳切换、导航 |

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `app-shell/slots` | 槽位契约 | `design-system/A10_design_system/shells` |

## 依赖（dependsOn / consumesApis）

- 依赖 `system:kaiwu/design-system`（[design-system](./design-system.md)）
- 消费契约 `api:design-system/tokens`
- 消费契约 `api:design-system/components`

## 被依赖（反向）

暂无其他系统依赖本系统。

## 归位层（1 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
|---|---|---|---|---|
| A01 | A01 视图层 | library | production | `app-shell/A01_view` |

## 验收信号

- 目录门禁：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
