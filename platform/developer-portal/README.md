<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# developer-portal · 开发者门户

> 软件目录与验收台：一屏看全平台系统与验收状态

| 栏 | 内容 |
|---|---|
| System | `developer-portal` |
| Domain | governance-ai |
| Owner | `group:platform/developer-portal` |
| Lifecycle | experimental |
| 组件数 | 1 层 |

## 怎么用

- **项目按需选用**：项目是主体，本系统是可复用平台能力；需要时在 `projects/<id>/project.json` 的 `systems` 中声明 `developer-portal`（门禁 R-ARCH-08 校验；源码引用必须声明对应系统；`runtime: host`（含缺省）须声明 `host`）。
- **稳定性提示**：本系统 lifecycle=experimental，属于实验性能力，不是稳定可选；新项目默认不选用，须显式评估后再声明。
- **代码入口**：按归位层使用 `#层码` 正门（本系统暂未启用系统级门面，准入标准见 ADR-0046）。
- **改能力**：先改 `governance/J02_docs/software-catalog/catalog.json` 与对应契约，再跑 `node platform/quality/J06_scripts/脚本/检查全部.mjs --fix`。

## 对外契约（providesApis）

（暂未声明对外契约）

## 消费契约（consumesApis）

- `api:governance/rules`

## 依赖系统（dependsOn）

- `system:kaiwu/governance`（[governance](../governance/README.md)）

## 被依赖（反向）

暂无其他系统依赖本系统。

## 归位组件（1 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 | 层卡 |
|---|---|---|---|---|---|
| J10 | J10 验收台层 | tooling | production | `developer-portal/J10_console` | [README](./J10_console/README.md) |

## 验收信号

- 系统门牌一致：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`
- 全量门禁：`node platform/quality/J06_scripts/脚本/检查全部.mjs --quiet`

[查看软件目录条目](../governance/J02_docs/software-catalog/entries/developer-portal.md)
