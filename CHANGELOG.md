# Changelog

本文件记录 Kaiwu 平台仓库中**用户或消费者可感知的变化**。格式参考 Keep a Changelog；版本规则见 [发布与版本策略](platform/governance/standards/发布与版本策略.md)。内部重构流水账不写在这里。

## Unreleased

### 平台工具链
- 质量门分层收口：`check-all.ts` 新增契约类型与 Schema 校验步骤，`--files` 改为依据能力包 manifest 与真实相对导入依赖图选测（未知路径回退完整 L1）；PR Checks 按变更跑 L0/L1 与受影响集成检查并移除与门禁重复的步骤，Main Checks 与 Full Verification 复用同一套 L3 全量工作流。
- 新增 [ADR-20261228 CLI 独立分发与运行时解耦](platform/governance/decisions/adr/ADR-20261228-CLI独立分发与运行时解耦.md)（proposed）；`tooling/workspace/manager` 引入 `ProjectContract` / `TemplateCatalog` 端口与平台适配器，`cli-core` 与平台开发入口分离，为独立分发（W8）做准备；`workspace` / `project` 命令行为与 `kaiwu.cli-result/1` 契约不变。

### 文档与治理
- 引入 Kaiwu Adaptive Engineering System（KAES）：[KAES 方法手册](platform/governance/workflows/AI研发流程.md) 统一任务分级 T0–T4、角色调用矩阵、Understand→Design→Build→Verify→Knowledge Decision 工作循环与并行工程；[知识生命周期与文档规范](platform/governance/standards/文档规范.md) 定义 Conversation/Proposal/Accepted/Superseded/Retired 五状态；新增 [ADR-20261228-任务分级与授权边界](platform/governance/decisions/adr/ADR-20261228-任务分级与授权边界.md)（T4=系统工程，不可逆/生产操作走独立授权门）；新增产品与体验角色 Skill。根 `AGENTS.md` 改为 KAES 唯一入口。
- 现行架构权威收敛为 5 份入口（目标架构、目录与模块职责、产品一页纸、需求规格、架构与治理索引）；`platform/governance/architecture/` 只允许这 6 个文件，由 `check-docs` 强制。
- 删除 13 份重叠的"总体架构 / 总蓝图 / 总规划 / 专项设计 / 阶段验收 / 任务卡"，历史由 Git 承接；这些内容不再作为现行规则被 AI 加载。
- 应用交付（Release / Deployment Manifest / Deployment Record / 授权）的现行约束明确由 `deployment` 契约包 README 与 [ADR-0078](platform/governance/decisions/adr/ADR-0078-应用交付模型与部署记录可信性边界.md) 承接。
- 新增 [实现规则](platform/governance/standards/implementation-rules.md)（20 条编号规则）、[发布与版本策略](platform/governance/standards/发布与版本策略.md)、根 `CHANGELOG.md`、`CLAUDE.md` 与 `.claude/rules/` 六份路径规则。
- 新增 ADR-20261228 两项：[文档权威收敛与上限](platform/governance/decisions/adr/ADR-20261228-文档权威收敛与上限.md)、[ADR 编号规则变更](platform/governance/decisions/adr/ADR-20261228-ADR编号规则变更.md)。
- 删除过程材料与历史副本：`platform/governance/evidence/`、`decisions/adr/archive/`、`workflows/模板/`、`workflows/全局建设任务DAG.md`、`ai/` 三份协议；流程统一为 [AI研发流程](platform/governance/workflows/AI研发流程.md)，保留 T0–T4、多代理并行、单写者与单 PR 直达 main，删除会话身份（trailer / 分支名）与全局任务统筹台账；新增 [ADR-20261228 文档生命周期收敛与过程材料退出](platform/governance/decisions/adr/ADR-20261228-文档生命周期收敛与过程材料退出.md)。
- 根 `AGENTS.md` 为唯一权威入口，`CLAUDE.md` 只做 `@AGENTS.md` 转发；`node kaiwu.ts control-plane --task` 改为按需只读检索，不再是每个任务的前置步骤。
- `check-docs` 改为显式允许清单（治理目录 20 份、`architecture/` 6 份、ADR 与 skills），并校验根入口转发、ADR 文件名/日期/旧编号唯一与主题权威登记表。
- 清空两个归档目录的文档：`platform/governance/archive/`（196 份 / 18 272 行）与 `archive/` 下的 175 份旧文档（6 371 行）直接从工作区移除，历史由 Git 承接；`archive/` 只保留被 `provenance` 引用的旧平台源码与一份 `README.md`，由 `check-docs` 强制（新增 `.md` 即失败）。
- `npm run check` 保留「平台工具自测」步骤（`platform/tools/tests/**`），删除「会话身份标识」与旧 `self-test.ts` 步骤；删除 `agent-session.ts`、`task-board.ts`、`self-test.ts` 及对应 git hooks 与 CI 会话身份检查。
- `ai-dev-control-plane` 删除任务卡 / 交付报告模板，入口段改为「产品权威入口（按需使用）」；同步模板快照、`.provenance.json`、`profile-baseline.json` 与能力资产目录。
- `check-all.ts --files` 支持用 `--list` 预览选择结果；`check-docs` 相对链接检查扩展到全仓 Markdown（111 份 / 192 条）。
- 文档账本：Markdown 从 582 份 / 47 170 行降到 202 份 / 12 559 行（份数 -65%、行数 -73%）。
