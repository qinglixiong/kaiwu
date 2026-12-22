<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝J_governance/J02_docs/software-catalog/catalog.json；重跑 node skeleton/I_delivery/I01_build/generators/software-catalog/build.mjs -->

# governance · 治理与知识

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/governance` |
| Domain | governance-ai |
| Owner | `group:platform/governance` |
| Lifecycle | production |
| 一句话职责 | 产品需求、文档与契约、规则与门禁、技能与流程、资产模板、控制面 |

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `governance/rules` | 规则清单 | `J_governance/J03_rules/规则清单.md` |
| `governance/loading` | 加载协议 | `J_governance/J09_control_plane/加载协议.md` |

## 依赖（dependsOn / consumesApis）

不依赖其他系统。

## 被依赖（反向）

[quality](./quality.md)、[quality](./quality.md)、[developer-portal](./developer-portal.md)、[developer-portal](./developer-portal.md)

## 归位层（7 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
|---|---|---|---|---|
| J01 | J01 产品与需求层 | documentation | production | `J_governance/J01_product` |
| J02 | J02 文档与契约层 | documentation | production | `J_governance/J02_docs` |
| J03 | J03 规则与门禁层 | tooling | production | `J_governance/J03_rules` |
| J04 | J04 技能与流程层 | documentation | production | `J_governance/J04_skills` |
| J05 | J05 资产与模板层 | documentation | production | `J_governance/J05_assets` |
| J08 | J08 许可与合规声明层 | documentation | production | `J_governance/J08_legal` |
| J09 | J09 控制面层 | documentation | production | `J_governance/J09_control_plane` |

## 验收信号

- 目录门禁：`node skeleton/J_governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
