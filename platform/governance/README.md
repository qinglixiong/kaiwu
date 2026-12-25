<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# governance · 治理与知识

> 产品需求、文档与契约、规则与门禁、技能与流程、资产模板、控制面

| 栏 | 内容 |
|---|---|
| System | `governance` |
| Domain | governance-ai |
| Owner | `group:platform/governance` |
| Lifecycle | production |
| 版本 | 1.0.0（兼容策略 semver） |
| 消费类型 | tooling |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 组件数 | 7 层 |

## 怎么用

- **项目按需选用**：项目是主体，本系统是可复用平台能力；需要时在 `projects/<id>/project.json` 的 `systems` 中声明 `governance`（门禁 R-ARCH-08 校验；源码引用必须声明对应系统；`runtime: host`（含缺省）须声明 `host`）。
- **代码入口**：本系统不提供 `#platform/governance` 门面（门面仅面向 runtime 且 production 的系统）；按归位层使用 `#层码` 正门。
- **改能力**：先改 `governance/J02_docs/software-catalog/catalog.json` 与对应契约，再跑 `node kaiwu.mjs check --scope <受影响层码>`（局部验证；阶段性验收才用 `node kaiwu.mjs verify --full`）。

## 适用场景

- 开发期：需求、文档、规则门禁、技能流程、资产模板与控制面
- 查规则清单、承载点登记或 ADR

## 示例

- `platform/governance/README.md`

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `governance/rules` | 规则清单 | `governance/J03_rules/规则清单.md` |
| `governance/loading` | 加载协议 | `governance/J09_control_plane/加载协议.md` |

## 消费契约（consumesApis）

不消费其他系统的对外契约。

## 依赖系统（dependsOn）

- `system:kaiwu/contracts`（[contracts](../contracts/README.md)）
- `system:kaiwu/data`（[data](../data/README.md)）
- `system:kaiwu/resource-engine`（[resource-engine](../resource-engine/README.md)）

## 被依赖（反向）

[quality](../quality/README.md)、[developer-portal](../developer-portal/README.md)

## 归位组件（7 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 | 层卡 |
|---|---|---|---|---|---|
| J01 | J01 产品与需求层 | documentation | production | `governance/J01_product` | [README](./J01_product/README.md) |
| J02 | J02 文档与契约层 | documentation | production | `governance/J02_docs` | [README](./J02_docs/README.md) |
| J03 | J03 规则与门禁层 | tooling | production | `governance/J03_rules` | [README](./J03_rules/README.md) |
| J04 | J04 技能与流程层 | documentation | production | `governance/J04_skills` | [README](./J04_skills/README.md) |
| J05 | J05 资产与模板层 | documentation | production | `governance/J05_assets` | [README](./J05_assets/README.md) |
| J08 | J08 许可与合规声明层 | documentation | production | `governance/J08_legal` | [README](./J08_legal/README.md) |
| J09 | J09 控制面层 | documentation | production | `governance/J09_control_plane` | [README](./J09_control_plane/README.md) |

## 验收信号

- 系统门牌一致：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`
- 局部验证：`node kaiwu.mjs check --scope <层码>`（默认不跑全量；全量用 `node kaiwu.mjs verify --full`）

[查看软件目录条目](../governance/J02_docs/software-catalog/entries/governance.md)
