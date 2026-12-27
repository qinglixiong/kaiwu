# Changelog

本文件记录 Kaiwu 平台仓库中**用户或消费者可感知的变化**。格式参考 Keep a Changelog；版本规则见 [发布与版本策略](platform/governance/standards/发布与版本策略.md)。内部重构流水账不写在这里。

## Unreleased

### 文档与治理
- 现行架构权威收敛为 5 份入口（目标架构、目录与模块职责、产品一页纸、需求规格、架构与治理索引）；`platform/governance/architecture/` 只允许这 6 个文件，由 `check-docs` 强制。
- 删除 13 份重叠的"总体架构 / 总蓝图 / 总规划 / 专项设计 / 阶段验收 / 任务卡"，历史由 Git 与 `platform/governance/evidence/` 承接；这些内容不再作为现行规则被 AI 加载。
- 应用交付（Release / Deployment Manifest / Deployment Record / 授权）的现行约束明确由 `deployment` 契约包 README 与 [ADR-0078](platform/governance/decisions/adr/ADR-0078-应用交付模型与部署记录可信性边界.md) 承接。
- 新增 [实现规则](platform/governance/standards/implementation-rules.md)（20 条编号规则）、[发布与版本策略](platform/governance/standards/发布与版本策略.md)、根 `CHANGELOG.md`、`CLAUDE.md` 与 `.claude/rules/` 六份路径规则。
- 新增 ADR-20261228 两项：[文档权威收敛与上限](platform/governance/decisions/adr/ADR-20261228-文档权威收敛与上限.md)、[ADR 编号规则变更](platform/governance/decisions/adr/ADR-20261228-ADR编号规则变更.md)。
- `check-docs` 新增现行治理文档上限（≤25）、`architecture/` 文件数上限（≤6）与允许清单、ADR 文件名/日期/旧编号唯一校验。
- 清空两个归档目录的文档：`platform/governance/archive/`（196 份 / 18 272 行）与 `archive/` 下的 175 份旧文档（6 371 行）直接从工作区移除，历史由 Git 承接；`archive/` 只保留被 `provenance` 引用的旧平台源码与一份 `README.md`，由 `check-docs` 强制（新增 `.md` 即失败）。
- `npm run check` 新增「治理工具自测」步骤（`platform/tools/tests/**`），L1 由 9 步变 10 步：本地绿灯与 CI 的 PR 必需套件不再错位。
- 文档账本：Markdown 从 582 份 / 47 170 行降到 202 份 / 12 559 行（份数 -65%、行数 -73%）。
