# 决策记录（ADR）索引

> 本目录是架构决策记录（Architecture Decision Record）唯一存放处，格式对标 MADR / Nygard ADR：一条决策一份文件、短而完整、编号永不复用、成文后不改写（需变更时立新 ADR 并写 `supersedes`，旧文件状态改 `superseded`）。

> 状态取值：proposed（提议）／accepted（生效）／deprecated（不再推荐）／superseded（被新 ADR 取代）／superseded in part（部分被取代）。
> 顶层总纲见 [`../architecture/最终顶层架构定稿与完整施工总令.md`](../architecture/最终顶层架构定稿与完整施工总令.md)。
> 编号 0019–0025 为历史预留未成文，按编号稳定原则不补号、不复用。

## 当前有效与近期决策

| 编号 | 标题 | 状态 | 日期 |
|---|---|---|---|
| [ADR-0065](./adr/ADR-0065-AI开发效率优先的全仓库目标架构基线.md) | AI 开发效率优先的全仓库目标架构基线 | superseded |  2026-12-25 |
| [ADR-0066](./adr/ADR-0066-派生站点在项目自包含口径下的存续.md) | 派生站点（全仓浏览器 / 验收台静态站）在项目自包含口径下的存续 | accepted |  2026-12-25 |
| [ADR-0067](./adr/ADR-0067-R-CN-24页面模型口径迁移为视图模型双模块覆盖.md) | R-CN-24 页面模型覆盖口径迁移为「视图模型 + 渲染」双模块覆盖 | accepted |  2026-12-25 |
| [ADR-0068](./adr/ADR-0068-工程治理分层纠偏与默认局部验证.md) | 工程治理体系整体纠偏：分层验证与默认按变更范围检查 | accepted |  2026-12-25 |
| [ADR-0069](./adr/ADR-0069-开物整体架构纠偏与三层冻结架构.md) | 开物整体架构纠偏与三层冻结架构 | superseded | 2026-12-25 |
| [ADR-0070](./adr/ADR-0070-TypeScript-First与ESM-First语言决策.md) | TypeScript-First、ESM-First 与历史 MJS-only 决策退役 | accepted | 2026-12-26 |
| [ADR-0071](./adr/ADR-0071-Kaiwu项目自治能力资产化与AI-Native目标架构.md) | Kaiwu 项目自治、能力资产化与 AI-Native 软件生产架构 | accepted | 2026-12-26 |
| [ADR-0072](./adr/ADR-0072-Node26与TypeScript71工程基线.md) | Node 26 Active LTS 与 TypeScript 7.1 工程基线 | superseded in part by ADR-0073 | 2026-12-26 |
| [ADR-0073](./adr/ADR-0073-运行时中立与Node仅作为开发工具链.md) | 运行时中立与 Node.js 仅作为开发工具链 | accepted | 2026-12-27 |

## 历史 ADR 归档

15/83 时代的 56 条历史 ADR 已移入 [`adr/archive/`](./adr/archive/README.md)，仅作审计与追溯，不再是现行规范。当前施工以最终顶层架构定稿、现行标准与上表决策为准。

