# Kaiwu 治理与知识入口

> 状态：active / 平台治理目录唯一导航入口
> 定位：本目录承载架构决策、现行标准、AI 上下文、流程技能、治理证据和历史归档，不参与产品运行时。
> 维护：本页只导航，不复制规则正文；规范正文以各 owner 文档为准。

## 1. 先读什么

| 任务 | 入口 |
|---|---|
| 仓库协作、授权与安全边界 | 根目录 [`AGENTS.md`](../../AGENTS.md) |
| 平台职责与模块设计规则 | [`platform/AGENTS.md`](../AGENTS.md) |
| 架构、标准、ADR 的唯一导航 | [`架构与治理索引.md`](./architecture/%E6%9E%B6%E6%9E%84%E4%B8%8E%E6%B2%BB%E7%90%86%E7%B4%A2%E5%BC%95.md) |
| 目录与模块职责地图 | [`仓库目录与模块职责.md`](./architecture/%E4%BB%93%E5%BA%93%E7%9B%AE%E5%BD%95%E4%B8%8E%E6%A8%A1%E5%9D%97%E8%81%8C%E8%B4%A3.md) |
| 全仓目标架构决策 | [`ADR-0071`](./decisions/ADR-0071-Kaiwu%E9%A1%B9%E7%9B%AE%E8%87%AA%E6%B2%BB%E8%83%BD%E5%8A%9B%E8%B5%84%E4%BA%A7%E5%8C%96%E4%B8%8EAI-Native%E7%9B%AE%E6%A0%87%E6%9E%B6%E6%9E%84.md) |
| TypeScript / ESM 与模块边界标准 | [`TypeScript优先语言体系与目录模块边界目标标准.md`](./standards/TypeScript%E4%BC%98%E5%85%88%E8%AF%AD%E8%A8%80%E4%BD%93%E7%B3%BB%E4%B8%8E%E7%9B%AE%E5%BD%95%E6%A8%A1%E5%9D%97%E8%BE%B9%E7%95%8C%E7%9B%AE%E6%A0%87%E6%A0%87%E5%87%86.md) |
| AI 研发施工、验证与交付流程 | [`统一AI研发施工验证与交付流程目标版.md`](./workflows/%E7%BB%9F%E4%B8%80AI%E7%A0%94%E5%8F%91%E6%96%BD%E5%B7%A5%E9%AA%8C%E8%AF%81%E4%B8%8E%E4%BA%A4%E4%BB%98%E6%B5%81%E7%A8%8B%E7%9B%AE%E6%A0%87%E7%89%88.md) |
| AI 上下文加载与冲突处理 | [`加载协议.md`](./ai/%E5%8A%A0%E8%BD%BD%E5%8D%8F%E8%AE%AE.md) |
| 文档分类、命名与维护规则 | [`文档规范.md`](./standards/%E6%96%87%E6%A1%A3%E8%A7%84%E8%8C%83.md) |
| Skills 与历史流程参考 | [`workflows/README.md`](./workflows/README.md) |
| 规则与门禁历史实现 | [`archive/legacy-governance/J03_rules/README.md`](./archive/legacy-governance/J03_rules/README.md) |

## 2. 目录职责

| 路径 | 当前职责 | 说明 |
|---|---|---|
| `architecture/` | 架构入口、目录职责地图、需求规格、总体设计 | 唯一架构导航入口在本目录 |
| `standards/` | 现行标准、准入定义、资产清单与能力资产目录 | 规范性唯一权威，每项事实一个 owner |
| `decisions/` | ADR：背景、备选、决策、后果、状态、替代关系 | 编号永久不复用；proposed 不生效 |
| `workflows/` | 统一施工/验证/交付流程、按需 Skills、模板与历史流程 | 历史执行卡与回执不进入默认上下文 |
| `ai/` | AI 上下文加载协议 | 只定义加载与冲突处理，不定义第二套生命周期 |
| `evidence/` | 审计记录、技术债台账、迁移账本、书写门禁基线 | 事实证据，不自动成为规范 |
| `archive/` | 历史归档：旧 15/83 文档、旧治理目录（J03/J05）、旧流程 | 只读历史，不进入默认上下文，不作为新施工依据 |

新文档按 `standards/文档规范.md` 的分类与命名规则放置；不再新建 `Jxx` 目录。

## 3. 权威与维护规则

1. 每条规范性事实只有一个 owner；索引只导航，不复制规则正文。
2. 已接受决策写入 ADR，编号永久不复用；新决策用新 ADR 取代旧决策，不静默改写历史。
3. 现行标准放 `standards/` 并在 `architecture/架构与治理索引.md` 登记；文档分类、命名、归档规则见 `standards/文档规范.md`。
4. 生成物必须标明来源并可由生成器重建，不得作为独立权威。
5. 历史文档、旧执行卡、回执和审计记录是证据，不是现行规范；被取代文档必须带状态头并指向替代 owner。
6. 旧 15 System / 83 Layer 目录、层码、imports-map 与 software-catalog 仅作迁移兼容；新能力使用 capability manifest、公开契约、版本与 provenance。
7. 当前门禁链：`node kaiwu.mjs check`（L1）、`node kaiwu.mjs verify --full`（L3）；文档改动后运行 `node platform/tools/check-docs.mjs`。存量 15/83 层门禁位于 `archive/legacy-platform/` 与 `archive/legacy-governance/`，作为迁移参考保留，不再作为默认阻断项。
