<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# delivery · 交付与发布

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/delivery` |
| Domain | delivery-runtime |
| Owner | `group:platform/delivery` |
| Lifecycle | production |
| 版本 | 1.0.0 |
| 消费类型 | tooling |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 一句话职责 | 构建编排、制品、部署、发布回滚、流水线与基础设施即代码 |

## 适用场景（whenToUse）

- 开发/交付期：构建编排、制品、部署清单、发布流水线与 IaC 配置
- 仓库生成器与交付剖面构建

## 不适用场景（whenNotToUse）

- 项目运行时代码引用（工具型系统不提供运行时门面）
- 业务页面或 API 逻辑

## 示例（examples）

- `platform/delivery/README.md`

## 发布记录（releases）

| 版本 | 日期 | 摘要 |
|---|---|---|
| 1.0.0 | 2026-12-22 | 定为 1.0.0 稳定基线：构建编排与交付工具定版 |

## 系统门面命名空间

本系统未开门面：门面仅面向 `consumption=runtime` 且 `lifecycle=production` 的系统；按归位层 `#层码` 正门使用。

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `delivery/build` | 构建编排入口 | `delivery/I01_build/build-all.mjs` |
| `delivery/deploy` | 部署清单 | `delivery/I05_deploy/部署清单.yaml` |

## 依赖（dependsOn / consumesApis）

- 依赖 `system:kaiwu/contracts`（[contracts](./contracts.md)）
- 依赖 `system:kaiwu/host`（[host](./host.md)）
- 消费契约 `api:contracts/ports`

## 被依赖（反向）

暂无其他系统依赖本系统。

## 归位层（6 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
|---|---|---|---|---|
| I01 | I01 构建与打包层 | tooling | production | `delivery/I01_build` |
| I04 | I04 制品与依赖层 | scaffold | experimental | `delivery/I04_artifact` |
| I05 | I05 部署编排层 | tooling | production | `delivery/I05_deploy` |
| I07 | I07 发布与回滚层 | scaffold | experimental | `delivery/I07_release` |
| I08 | I08 流水线层 | tooling | production | `delivery/I08_pipeline` |
| I09 | I09 基础设施即代码层 | scaffold | experimental | `delivery/I09_iac` |

## 验收信号

- 目录门禁：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
