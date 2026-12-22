<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# developer-portal · 开发者门户

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/developer-portal` |
| Domain | governance-ai |
| Owner | `group:platform/developer-portal` |
| Lifecycle | experimental |
| 版本 | 0.1.0 |
| 消费类型 | tooling |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 一句话职责 | 软件目录与验收台：一屏看全平台系统与验收状态 |

## 适用场景（whenToUse）

- 查看验收台与平台系统总览（由 projects/console 承载）
- 评估开发者门户层口径

## 不适用场景（whenNotToUse）

- 新项目的稳定起步能力（尚未到 production）
- 项目运行时引用

## 示例（examples）

- `projects/console`

## 发布记录（releases）

| 版本 | 日期 | 摘要 |
|---|---|---|
| 0.1.0 | 2026-12-22 | 定为 0.1.0 实验基线：门户层口径仍在收敛 |

## 系统门面命名空间

本系统未开门面：门面仅面向 `consumption=runtime` 且 `lifecycle=production` 的系统；按归位层 `#层码` 正门使用。

## 对外契约（providesApis）

（暂未声明对外契约）

## 依赖（dependsOn / consumesApis）

- 依赖 `system:kaiwu/governance`（[governance](./governance.md)）
- 消费契约 `api:governance/rules`

## 被依赖（反向）

暂无其他系统依赖本系统。

## 归位层（1 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
|---|---|---|---|---|
| J10 | J10 验收台层 | tooling | production | `developer-portal/J10_console` |

## 验收信号

- 目录门禁：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
