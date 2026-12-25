<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# developer-portal · 开发者门户

> 软件目录与验收台：一屏看全平台系统与验收状态

| 栏 | 内容 |
|---|---|
| System | `developer-portal` |
| Domain | governance-ai |
| Owner | `group:platform/developer-portal` |
| Lifecycle | experimental |
| 版本 | 0.1.0（兼容策略 semver） |
| 消费类型 | tooling |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 组件数 | 1 层 |

## 怎么用

- **项目按需选用**：项目是主体，本系统是可复用平台能力；需要时在 `projects/<id>/project.json` 的 `systems` 中声明 `developer-portal`（门禁 R-ARCH-08 校验；源码引用必须声明对应系统；`runtime: host`（含缺省）须声明 `host`）。
- **稳定性提示**：本系统 lifecycle=experimental，属于实验性能力，不是稳定可选；新项目默认不选用，须显式评估后再声明。
- **代码入口**：本系统不提供 `#platform/developer-portal` 门面（门面仅面向 runtime 且 production 的系统）；按归位层使用 `#层码` 正门。
- **改能力**：先改 `governance/J02_docs/software-catalog/catalog.json` 与对应契约，再跑 `node kaiwu.mjs check --scope <受影响层码>`（局部验证；阶段性验收才用 `node kaiwu.mjs verify --full`）。

## 适用场景

- 查看验收台与平台系统总览（由 projects/console 承载）
- 评估开发者门户层口径

## 示例

- `projects/console`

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
- 局部验证：`node kaiwu.mjs check --scope <层码>`（默认不跑全量；全量用 `node kaiwu.mjs verify --full`）

[查看软件目录条目](../governance/J02_docs/software-catalog/entries/developer-portal.md)
