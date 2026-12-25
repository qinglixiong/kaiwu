# Kaiwu 治理与知识入口

> 状态：active / 平台治理目录唯一导航入口
> 定位：承载架构决策、现行标准、AI 上下文、流程、Skills、证据与历史归档，不参与产品运行时。
> 维护：本页只导航，不复制规则正文；规范正文以各 owner 文档为准。

## 1. 先读什么

| 任务 | 入口 |
|---|---|
| 仓库协作、授权与安全边界 | 根目录 [`AGENTS.md`](../../AGENTS.md) |
| 平台职责与模块设计规则 | [`platform/AGENTS.md`](../AGENTS.md) |
| 顶层架构总纲 | [`最终顶层架构定稿与完整施工总令.md`](./architecture/最终顶层架构定稿与完整施工总令.md) |
| 架构、标准、ADR 唯一导航 | [`架构与治理索引.md`](./architecture/架构与治理索引.md) |
| 目录与模块职责地图 | [`仓库目录与模块职责.md`](./architecture/仓库目录与模块职责.md) |
| 当前 ADR 索引 | [`decisions/README.md`](./decisions/README.md) |
| TypeScript / ESM 与模块边界标准 | [`TypeScript优先语言体系与目录模块边界目标标准.md`](./standards/TypeScript优先语言体系与目录模块边界目标标准.md) |
| AI 研发施工、验证与交付流程 | [`统一AI研发施工验证与交付流程目标版.md`](./workflows/统一AI研发施工验证与交付流程目标版.md) |
| AI 上下文加载与冲突处理 | [`加载协议.md`](./ai/加载协议.md) |
| 文档分类、命名与维护规则 | [`文档规范.md`](./standards/文档规范.md) |
| Skills 目录 | [`skills/README.md`](./skills/README.md) |
| 使用者文档入口 | [`docs/README.md`](../../docs/README.md) |

## 2. 目录职责

| 路径 | 当前职责 | 说明 |
|---|---|---|
| `architecture/` | 顶层架构、目录职责地图、产品锚、需求规格 | 唯一架构导航入口在本目录 |
| `standards/` | 现行标准、准入定义、资产清单与能力资产目录 | 规范性唯一权威，每项事实一个 owner |
| `decisions/adr/` | 当前 ADR：背景、备选、决策、后果、状态、替代关系 | 编号永久不复用；proposed 不生效；历史 ADR 在 `decisions/adr/archive/` |
| `workflows/` | 统一施工/验证/交付流程与模板 | 历史执行卡与回执在 `archive/`，不进入默认上下文 |
| `skills/` | 可复用专业能力（SKILL.md） | 按任务意图加载，不默认全量 |
| `ai/` | AI 上下文加载协议 | 只定义加载、任务分级与冲突处理 |
| `evidence/` | 审计记录、技术债台账、迁移账本 | 事实证据，不自动成为规范 |
| `archive/` | 历史归档：旧 15/83 文档、旧治理目录、旧流程 | 只读历史，不进入默认上下文 |

新文档按 [`文档规范.md`](./standards/文档规范.md) 放置；不再新建 `Jxx` 目录。

## 3. 权威与维护规则

1. 每条规范性事实只有一个 owner；索引只导航，不复制规则正文。
2. 已接受决策写入 ADR，编号永久不复用；新决策用新 ADR 取代旧决策，不静默改写历史。
3. 顶层架构变更以 `architecture/最终顶层架构定稿与完整施工总令.md` 为准；冲突旧 ADR 必须标记 superseded 或归档。
4. 现行标准放 `standards/` 并在 `architecture/架构与治理索引.md` 登记；文档分类、命名、归档规则见 `standards/文档规范.md`。
5. 生成物必须标明来源并可由生成器重建，不得作为独立权威。
6. 历史文档、旧执行卡、回执和审计记录是证据，不是现行规范；被取代文档必须带状态头并指向替代 owner。
7. 旧 15 System / 83 Layer 目录、层码、imports-map 与 software-catalog 仅作迁移兼容；新能力使用 capability manifest、公开契约、版本与 provenance。
8. 当前门禁链：`node kaiwu.mjs check`（L1）、`node kaiwu.mjs verify --full`（L3）、`npm run typecheck`、`node platform/tools/check-docs.mjs`。存量 15/83 层门禁位于 `platform/governance/archive/` 与 `archive/legacy-platform/`，作为迁移参考保留，不再作为默认阻断项。
