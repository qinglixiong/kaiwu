<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# app-shell · 外壳与导航

> 五区壳、槽位契约、多壳切换、导航

| 栏 | 内容 |
|---|---|
| System | `app-shell` |
| Domain | experience |
| Owner | `group:platform/app-shell` |
| Lifecycle | production |
| 组件数 | 1 层 |

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `app-shell/slots` | 槽位契约 | `design-system/A10_design_system/shells` |

## 消费契约（consumesApis）

- `api:design-system/tokens`
- `api:design-system/components`

## 依赖系统（dependsOn）

- `system:kaiwu/design-system`（[design-system](../design-system/README.md)）

## 被依赖（反向）

暂无其他系统依赖本系统。

## 归位组件（1 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 | 层卡 |
|---|---|---|---|---|---|
| A01 | A01 视图层 | library | production | `app-shell/A01_view` | [README](./A01_view/README.md) |

## 验收信号

- 系统门牌一致：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`
- 全量门禁：`node platform/quality/J06_scripts/脚本/检查全部.mjs --quiet`

[查看软件目录条目](../governance/J02_docs/software-catalog/entries/app-shell.md)
