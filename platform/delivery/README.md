<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# delivery · 交付与发布

> 构建编排、制品、部署、发布回滚、流水线与基础设施即代码

| 栏 | 内容 |
|---|---|
| System | `delivery` |
| Domain | delivery-runtime |
| Owner | `group:platform/delivery` |
| Lifecycle | production |
| 版本 | 1.0.0（兼容策略 semver） |
| 消费类型 | tooling |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 组件数 | 6 层 |

## 怎么用

- **项目按需选用**：项目是主体，本系统是可复用平台能力；需要时在 `projects/<id>/project.json` 的 `systems` 中声明 `delivery`（门禁 R-ARCH-08 校验；源码引用必须声明对应系统；`runtime: host`（含缺省）须声明 `host`）。
- **代码入口**：本系统不提供 `#platform/delivery` 门面（门面仅面向 runtime 且 production 的系统）；按归位层使用 `#层码` 正门。
- **改能力**：先改 `governance/J02_docs/software-catalog/catalog.json` 与对应契约，再跑 `node kaiwu.mjs check --scope <受影响层码>`（局部验证；阶段性验收才用 `node kaiwu.mjs verify --full`）。

## 适用场景

- 开发/交付期：构建编排、制品、部署清单、发布流水线与 IaC 配置
- 仓库生成器与交付剖面构建

## 示例

- `platform/delivery/README.md`

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `delivery/build` | 构建编排入口 | `delivery/I01_build/build-all.mjs` |
| `delivery/deploy` | 部署清单 | `delivery/I05_deploy/部署清单.yaml` |

## 消费契约（consumesApis）

- `api:contracts/ports`

## 依赖系统（dependsOn）

- `system:kaiwu/contracts`（[contracts](../contracts/README.md)）
- `system:kaiwu/host`（[host](../host/README.md)）

## 被依赖（反向）

暂无其他系统依赖本系统。

## 归位组件（6 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 | 层卡 |
|---|---|---|---|---|---|
| I01 | I01 构建与打包层 | tooling | production | `delivery/I01_build` | [README](./I01_build/README.md) |
| I04 | I04 制品与依赖层 | scaffold | experimental | `delivery/I04_artifact` | [README](./I04_artifact/README.md) |
| I05 | I05 部署编排层 | tooling | production | `delivery/I05_deploy` | [README](./I05_deploy/README.md) |
| I07 | I07 发布与回滚层 | scaffold | experimental | `delivery/I07_release` | [README](./I07_release/README.md) |
| I08 | I08 流水线层 | tooling | production | `delivery/I08_pipeline` | [README](./I08_pipeline/README.md) |
| I09 | I09 基础设施即代码层 | scaffold | experimental | `delivery/I09_iac` | [README](./I09_iac/README.md) |

## 验收信号

- 系统门牌一致：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`
- 局部验证：`node kaiwu.mjs check --scope <层码>`（默认不跑全量；全量用 `node kaiwu.mjs verify --full`）

[查看软件目录条目](../governance/J02_docs/software-catalog/entries/delivery.md)
