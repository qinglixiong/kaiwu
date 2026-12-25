# Kaiwu 治理与知识入口

> 状态：active / 平台治理目录唯一导航入口
> 定位：本目录承载架构决策、现行标准、AI 上下文、流程技能、治理证据和历史归档，不参与产品运行时。
> 维护：本页只导航，不复制规则正文；规范正文以各 owner 文档为准。

## 1. 先读什么

| 任务 | 入口 |
|---|---|
| 仓库协作、授权与安全边界 | 根目录 [`AGENTS.md`](../../AGENTS.md) |
| 平台职责与模块设计规则 | [`platform/AGENTS.md`](../AGENTS.md) |
| 架构、标准、ADR 的唯一导航 | [`J02_docs/架构与治理索引.md`](J02_docs/架构与治理索引.md) |
| 目录与模块职责地图 | [`J02_docs/仓库目录与模块职责.md`](J02_docs/仓库目录与模块职责.md) |
| 全仓目标架构决策 | [`J02_docs/adr/ADR-0071-Kaiwu项目自治能力资产化与AI-Native目标架构.md`](J02_docs/adr/ADR-0071-Kaiwu项目自治能力资产化与AI-Native目标架构.md) |
| TypeScript / ESM 与模块边界标准 | [`J02_docs/TypeScript优先语言体系与目录模块边界目标标准.md`](J02_docs/TypeScript优先语言体系与目录模块边界目标标准.md) |
| AI 研发施工、验证与交付流程 | [`J02_docs/统一AI研发施工验证与交付流程目标版.md`](J02_docs/统一AI研发施工验证与交付流程目标版.md) |
| AI 上下文加载与冲突处理 | [`J09_control_plane/加载协议.md`](J09_control_plane/加载协议.md) |
| 文档分类、命名与维护规则 | [`J02_docs/README.md`](J02_docs/README.md) |
| 规则、门禁与例外登记 | [`J03_rules/README.md`](J03_rules/README.md) |
| Skills 与历史流程参考 | [`J04_skills/README.md`](J04_skills/README.md) |

## 2. 目录职责

| 路径 | 当前职责 | 说明 |
|---|---|---|
| `J01_product/` | 平台自身的产品定位与能力需求锚 | 当前产品定义；不是独立商业产品模板 |
| `J02_docs/` | 架构决策、现行标准、设计规格、索引与历史归档 | 文档权威由索引与 owner 决定，不由 J 编号决定 |
| `J03_rules/` | 规则清单、门禁元数据、检查脚本、例外登记与迁移基线 | 规则登记与自动化实现分离；门禁存在不等于旧规范仍生效 |
| `J04_skills/` | 按需 Skills、统一流程参考、历史执行卡与施工回执 | 执行卡/回执是历史证据，不进入默认上下文 |
| `J05_assets/` | 模板与黄金路径 recipes | 资产模板供独立产品生成器与存量样板使用 |
| `J08_legal/` | 许可与合规策略声明 | 许可策略与平台代码许可分离 |
| `J09_control_plane/` | AI 上下文加载协议 | 只定义加载与冲突处理，不定义第二套生命周期 |
| `catalog-info.yaml` | 旧 15/83 软件目录的 Backstage 兼容投影 | LEGACY-ONLY，不是当前架构或新能力准入条件 |

`Jxx` 目录名是历史兼容路径，不要求新增治理内容继续创建 Jxx 目录；新文档按 `J02_docs/README.md` 的分类与命名规则放置。

## 3. 权威与维护规则

1. 每条规范性事实只有一个 owner，登记在 `J02_docs/承载点登记.json`；索引只导航，不复制规则正文。
2. 已接受决策写入 ADR，编号永久不复用；新决策用新 ADR 取代旧决策，不静默改写历史。
3. 现行标准放 `J02_docs/` 并在 `架构与治理索引.md` 登记；文档分类、命名、归档规则见 `J02_docs/README.md`。
4. 生成物必须标明来源并可由生成器重建，不得作为独立权威；当前主要由 `platform/delivery/I01_build/generators/` 产出。
5. 历史文档、旧执行卡、回执和审计记录是证据，不是现行规范；被取代文档必须带状态头并指向替代 owner。
6. 旧 15 System / 83 Layer 目录、层码、imports-map 与 software-catalog 仅作迁移兼容；新能力使用 capability manifest、公开契约、版本与 provenance。
7. 文档变更后运行 `node kaiwu.mjs check` 与相关文档/结构门禁；不要为了“目录整齐”批量搬迁仍被脚本、生成器或 CI 消费的文件。
