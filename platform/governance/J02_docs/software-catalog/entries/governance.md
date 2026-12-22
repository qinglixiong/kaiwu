<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# governance · 治理与知识

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/governance` |
| Domain | governance-ai |
| Owner | `group:platform/governance` |
| Lifecycle | production |
| 版本 | 1.0.0 |
| 消费类型 | tooling |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 一句话职责 | 产品需求、文档与契约、规则与门禁、技能与流程、资产模板、控制面 |

## 适用场景（whenToUse）

- 开发期：需求、文档、规则门禁、技能流程、资产模板与控制面
- 查规则清单、承载点登记或 ADR

## 不适用场景（whenNotToUse）

- 项目运行时引用（工具型系统不提供运行时门面）
- 绕过规则直接改生成物

## 示例（examples）

- `platform/governance/README.md`

## 发布记录（releases）

| 版本 | 日期 | 摘要 |
|---|---|---|
| 1.0.0 | 2026-12-22 | 定为 1.0.0 稳定基线：治理域七层定版 |

## 系统门面命名空间

本系统未开门面：门面仅面向 `consumption=runtime` 且 `lifecycle=production` 的系统；按归位层 `#层码` 正门使用。

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `governance/rules` | 规则清单 | `governance/J03_rules/规则清单.md` |
| `governance/loading` | 加载协议 | `governance/J09_control_plane/加载协议.md` |

## 依赖（dependsOn / consumesApis）

- 依赖 `system:kaiwu/contracts`（[contracts](./contracts.md)）
- 依赖 `system:kaiwu/data`（[data](./data.md)）
- 依赖 `system:kaiwu/resource-engine`（[resource-engine](./resource-engine.md)）

## 被依赖（反向）

[quality](./quality.md)、[developer-portal](./developer-portal.md)

## 归位层（7 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
|---|---|---|---|---|
| J01 | J01 产品与需求层 | documentation | production | `governance/J01_product` |
| J02 | J02 文档与契约层 | documentation | production | `governance/J02_docs` |
| J03 | J03 规则与门禁层 | tooling | production | `governance/J03_rules` |
| J04 | J04 技能与流程层 | documentation | production | `governance/J04_skills` |
| J05 | J05 资产与模板层 | documentation | production | `governance/J05_assets` |
| J08 | J08 许可与合规声明层 | documentation | production | `governance/J08_legal` |
| J09 | J09 控制面层 | documentation | production | `governance/J09_control_plane` |

## 验收信号

- 目录门禁：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
