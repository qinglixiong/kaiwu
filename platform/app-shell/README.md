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

## 怎么用

- **项目按需选用**：项目是主体，本系统是可复用平台能力；需要时在 `projects/<id>/project.json` 的 `systems` 中声明 `app-shell`（门禁 R-ARCH-08 校验；源码引用必须声明对应系统；`runtime: host`（含缺省）须声明 `host`）。
- **代码入口**：按归位层使用 `#层码` 正门（本系统暂未启用系统级门面，准入标准见 ADR-0046）。
- **改能力**：先改 `governance/J02_docs/software-catalog/catalog.json` 与对应契约，再跑 `node platform/quality/J06_scripts/脚本/检查全部.mjs --fix`。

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
