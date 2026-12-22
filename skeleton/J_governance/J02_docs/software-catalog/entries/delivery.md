<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝J_governance/J02_docs/software-catalog/catalog.json；重跑 node skeleton/I_delivery/I01_build/generators/software-catalog/build.mjs -->

# delivery · 交付与发布

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/delivery` |
| Domain | delivery-runtime |
| Owner | `group:platform/delivery` |
| Lifecycle | production |
| 一句话职责 | 构建编排、制品、部署、发布回滚、流水线与基础设施即代码 |

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `delivery/build` | 构建编排入口 | `I_delivery/I01_build/build-all.mjs` |
| `delivery/deploy` | 部署清单 | `I_delivery/I05_deploy/部署清单.yaml` |

## 依赖（dependsOn / consumesApis）

- 依赖 `system:kaiwu/contracts`（[contracts](./contracts.md)）
- 消费契约 `api:contracts/ports`

## 被依赖（反向）

暂无其他系统依赖本系统。

## 归位层（6 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
|---|---|---|---|---|
| I01 | I01 构建与打包层 | tooling | production | `I_delivery/I01_build` |
| I04 | I04 制品与依赖层 | scaffold | experimental | `I_delivery/I04_artifact` |
| I05 | I05 部署编排层 | tooling | production | `I_delivery/I05_deploy` |
| I07 | I07 发布与回滚层 | scaffold | experimental | `I_delivery/I07_release` |
| I08 | I08 流水线层 | tooling | production | `I_delivery/I08_pipeline` |
| I09 | I09 基础设施即代码层 | scaffold | experimental | `I_delivery/I09_iac` |

## 验收信号

- 目录门禁：`node skeleton/J_governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
