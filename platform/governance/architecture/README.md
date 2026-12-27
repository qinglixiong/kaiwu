# 架构知识入口

本目录只承载**当前**架构与产品方向知识；索引导航，不复制规则正文。`architecture/` 只允许下列五份文档，由 `node platform/tools/check-docs.ts` 强制。

| 文档 | 职责 |
|---|---|
| [Kaiwu 目标架构](./Kaiwu目标架构.md) | 稳定目标、系统边界、架构原则、AI 原生研发与质量目标 |
| [架构与治理索引](./架构与治理索引.md) | 现行架构、标准、ADR、流程的导航与主题 owner |
| [目录与模块职责](./仓库目录与模块职责.md) | 平台仓库目录地图与依赖方向 |
| [产品一页纸](./产品一页纸.md) | 产品定位、用户问题与可见验收结果 |
| [需求规格](./需求规格.md) | 平台能力需求清单及其当前状态 |

设计过程、施工规划、阶段验收、专项设计、历史总体架构不进入本目录：需要留证时写入 `platform/governance/evidence/`，完成后由 Git 历史承接，不保留归档副本。

应用交付（Release / Deployment Manifest / Deployment Record / 授权）的现行约束由契约与决策承接，不另设专项文档：

- 契约与实现语义：[deployment 契约包](../../public/contracts/deployment/README.md)
- 决策：[ADR-0078](../decisions/adr/ADR-0078-应用交付模型与部署记录可信性边界.md)

统一平台应用与前端资产的现行入口在模块自己的 README 与标准里：

- [统一平台应用骨架](../../app/README.md)、[前端资产目录](../../frontend/README.md)
- [设计系统与组件标准](../standards/设计系统与组件标准.md)
- [ADR-0076](../decisions/adr/ADR-0076-Kaiwu统一平台单应用形态与五区前端基线.md)、[ADR-0077](../decisions/adr/ADR-0077-Kaiwu三层边界-平台能力-统一应用骨架-业务模块.md)
