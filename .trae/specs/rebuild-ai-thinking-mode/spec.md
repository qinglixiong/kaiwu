# Kaiwu AI 思考方式与工程口径重建 Spec

## Why

用户的判定是本轮的第一原则：**Kaiwu 最需要重建的不是测试体系，而是 AI 的工程思维和产品思维**。测试、CI、门禁只是工具，不应占据开发过程的中心；中心应是理解用户 → 设计产品 → 推演系统 → 做正确决策 → 高效实施 → 验证真正重要的结果。

主干上「零强制门禁 + 按需诊断 + D/T 两轴 + 九维推演」已由 #137、#138、#139、#140 与两条 accepted ADR 建立（ruleset 无 required status checks、唯一 workflow 为 `workflow_dispatch`、`npm test` 覆盖 144/144）。但**行为层尚未收敛**，仍有三处让 AI 走回旧模式：

1. 新产品模板的 AI 入口仍在要求「每次交付跑全套命令」，且完全没有推演要求——产品仓库没有父级 `AGENTS.md`，于是新产品侧的 AI 依然会跑仪式、依然会浅答产品问题。
2. 生成产品的验收条目把「build+test+check 全绿」写成常态验收条件，AI 会把它当成每轮交付的判定标准。
3. 发布标准仍写「发布前必须通过…」，与「无强制门禁」并存时会被读成开发门禁。

此外，本轮从未做过四类真实场景的行为验收，「AI 真的会先想透再动手」目前只是文字承诺，没有证据。

## What Changes

- 修改 7 个产品模板 AI 入口（`templates/standalone/AGENTS.md.tpl` 与 6 个 `templates/profiles/*/AGENTS.md.tpl`）：把「交付前运行全套命令」改为「按改动风险面取证 + 首次接入一次性基线」，并补入最小推演要求与决策归属约定。
- 收窄 7 个 `project-context.json.tpl` 的 `acc-standalone-commands`，明确其为一次性脚手架验收，不是每次交付的强制检查。
- 收窄 `platform/governance/standards/发布与版本策略.md` 中「发布前必须通过」为「发布时记录证据（发布属授权门动作）」。
- 同步 `platform/tools/tests/fixtures/profile-baseline.json`（模板被字节级锁定，改模板必须同批更新基线）。
- 补齐 P0 现状证据、P1 逐项去留裁决与四类场景行为验收，写入 PR 描述（不新建过程文档、不新建第二套方法）。
- **BREAKING**（口径层）：产品模板不再默认要求每次交付跑 build/test/check 全套。

## Impact

- Affected specs: 独立产品脚手架与工作区接入（产品入口行为）、KAES 方法一致性、发布与版本策略。
- Affected code: `templates/standalone/AGENTS.md.tpl`、`templates/profiles/{browser-web-app,cli-library,cloudflare-worker,custom,full-stack-web-app,static-site}/AGENTS.md.tpl`、7 个同名 `project-context.json.tpl`、`platform/tools/tests/fixtures/profile-baseline.json`、`platform/governance/standards/发布与版本策略.md`。
- 不改动：`package.json` 测试命令（已覆盖 144/144）、`.github/workflows/manual-checks.yml`、`main-protect` ruleset、根 `AGENTS.md`、KAES 方法手册、`.claude/rules/`、Skills。

## ADDED Requirements

### Requirement: 产品入口按风险面取证

产品模板的 AI 入口 SHALL 规定：命令按改动风险面选择，不设「交付前必须跑全部」的门禁。

#### Scenario: 普通行为修改

- **WHEN** 产品仓库中 AI 修改了一处业务行为
- **THEN** 入口只要求运行能回答该改动风险的受影响最小 `npm test` 用例，不要求跑 build、check 与启动冒烟
- **AND** 交付时报告实际执行过的命令、退出码与未验证项

#### Scenario: 纯文案与样式改动

- **WHEN** 改动只涉及文案、样式或注释
- **THEN** 入口不要求运行任何命令

### Requirement: 产品入口承载推演与决策归属

产品模板的 AI 入口 SHALL 写明：实质性产品、功能、数据与架构讨论必须先推演再决定是否施工；技术选型与架构裁决由 AI 完成并给默认推荐，不推回用户。

#### Scenario: 产品方向讨论

- **WHEN** 用户在产品仓库只讨论产品方向或功能设计，未要求写代码
- **THEN** AI 按「用户与场景 → 价值与取舍 → 体验与状态 → 数据与规则 → 实施方案 → 风险与回退」推演后回答
- **AND** 不因未要求施工而降低分析深度，也不顺手改代码

#### Scenario: 需要技术选型

- **WHEN** 需求涉及框架、数据库、存储或部署方式的选择
- **THEN** AI 自行调查、比较方案、给出默认推荐与退出成本
- **AND** 只有业务取舍、成本/风险边界、不可逆或对外可见变更才交回用户

### Requirement: 一次性脚手架验收口径

生成的 `project-context.json` 验收条目 SHALL 标明「首次接入验收、一次性基线」，不得表述为每次交付的强制检查。

#### Scenario: 读取验收条目

- **WHEN** AI 在产品仓库读取 `project-context.json` 的 `acceptance`
- **THEN** 该条目说明为脚手架首次接入的一次性可用性基线
- **AND** 后续交付按改动风险面选择证据，不被该条目强制跑全套命令

### Requirement: 行为验收证据

本轮 SHALL 以四类真实场景给出可核实的行为验收结论，落在 PR 描述或对话中，不新建仓库文档。

#### Scenario: 四类场景验收

- **WHEN** 交付本轮改动
- **THEN** PR 描述包含：产品方向推演、功能设计（产品→UX→数据→技术→实施）、跨模块架构（依赖/兼容/迁移/演进）、普通代码修改（不触发无关检查）四类场景的实际表现
- **AND** 同时声明实际运行过的命令与未验证范围

## MODIFIED Requirements

### Requirement: 发布前验证

发布流水线建立后的验证由「发布前必须通过 `npm run check`、`npm test`、`npm run contracts:check`」改为：发布属授权门动作，发布时记录三项诊断的结果与对应 SHA 作为发布证据；该要求不构成开发期门禁，也不改变「平台当前尚未发布、无发布流水线」的现状说明。

## REMOVED Requirements

### Requirement: 产品模板每次交付运行全套命令

**Reason**: 与「零强制开发门禁」和「按影响面选择证据」直接冲突；它在每个新产品仓库重建了已退役的仪式性检查，是 AI 把「跑命令」当成完成任务的根源之一。
**Migration**: 改为按风险面取证 + 首次接入一次性基线；既有九个独立产品仓库在各自仓库内另行修口径，不在本仓范围。
