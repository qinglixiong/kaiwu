<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# governance · 治理与知识

> 产品需求、文档与契约、规则与门禁、技能与流程、资产模板、控制面

| 栏 | 内容 |
|---|---|
| System | `governance` |
| Domain | governance-ai |
| Owner | `group:platform/governance` |
| Lifecycle | production |
| 组件数 | 7 层 |

## 怎么用

- **项目按需选用**：项目是主体，本系统是可复用平台能力；需要时在 `projects/<id>/project.json` 的 `systems` 中声明 `governance`（门禁 R-ARCH-08 校验；源码引用必须声明对应系统；`runtime: host`（含缺省）须声明 `host`）。
- **代码入口**：按归位层使用 `#层码` 正门（本系统暂未启用系统级门面，准入标准见 ADR-0046）。
- **改能力**：先改 `governance/J02_docs/software-catalog/catalog.json` 与对应契约，再跑 `node platform/quality/J06_scripts/脚本/检查全部.mjs --fix`。

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `governance/rules` | 规则清单 | `governance/J03_rules/规则清单.md` |
| `governance/loading` | 加载协议 | `governance/J09_control_plane/加载协议.md` |

## 消费契约（consumesApis）

不消费其他系统的对外契约。

## 依赖系统（dependsOn）

不依赖其他系统。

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
- 全量门禁：`node platform/quality/J06_scripts/脚本/检查全部.mjs --quiet`

[查看软件目录条目](../governance/J02_docs/software-catalog/entries/governance.md)
