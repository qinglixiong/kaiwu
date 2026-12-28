# Tasks

- [x] Task 1: P0 现状复核与证据固化（只读，结论写入 PR #141 描述，不落盘新文档）
  - [x] SubTask 1.1: 盘点 AI 入口口径：根 `AGENTS.md`、`CLAUDE.md`、`platform/AGENTS.md`、`.claude/rules/*.md`、`platform/governance/skills/*/SKILL.md` 的触发条件，确认已按 topic 而非 T 级触发、无「每次必须」表述
  - [x] SubTask 1.2: 核实门禁事实：`.github/workflows/` 只有 `manual-checks.yml`（`workflow_dispatch`）；`main-protect` ruleset 规则为 `deletion`/`non_fast_forward`/`pull_request`，无 required status checks；`.githooks/pre-commit` 非强制且 `core.hooksPath` 未配置；`npm test` 的 9 条 glob 展开 144 个文件，实际 `*.test.ts` 144 个，missing 0
  - [x] SubTask 1.3: 盘点产品模板入口与验收口径：7 个 `AGENTS.md.tpl`、7 个 `project-context.json.tpl`、`templates/**/README.md.tpl`，标出仍强制「每次交付跑全套」的位置
  - [x] SubTask 1.4: 输出「机制 → 触发点 → 是否阻断 → 实际成本 → 是否有事故依据」事实表（PR #141 的 P0 表）

- [x] Task 2: P1 逐项去留裁决（只读，结论进 PR #141 描述）
  - [x] SubTask 2.1: 对 Task 1 列出的每一项机制给唯一处置：删除 / 退役 / 保留 / 修正 / 合并，并写明理由
  - [x] SubTask 2.2: 检查并记录多事实源与残留冲突：规则单源、T4 不再等同全量测试、对话深度与 T 级已分离、发布标准改为发布证据
  - [x] SubTask 2.3: 确认无「隐性门禁」通道：脚本保留但指令要求每次执行、模板入口强制全套命令均已在本次裁决中处置

- [x] Task 3: WP-A 产品模板 AI 入口对齐（依赖 Task 2）
  - [x] SubTask 3.1: 改 `templates/standalone/AGENTS.md.tpl`：去掉「交付前运行全套」与「每次交付必须运行 tsc」，改为按风险面取证 + 首次接入一次性基线 + 如实报告未验证项
  - [x] SubTask 3.2: 改 6 个 `templates/profiles/*/AGENTS.md.tpl` 的「命令与验证」段为按改动风险面选择证据，并保留首次接入一次性基线
  - [x] SubTask 3.3: 在 7 个模板新增「推演与决策」三要点：先推演后施工、不改代码≠浅答、技术选型由 AI 裁决；未引入 D0–D4 编号

- [x] Task 4: WP-B 生成产品验收条目收窄（与 Task 3 同一提交）
  - [x] SubTask 4.1: 改 7 个 `project-context.json.tpl` 的 `acc-standalone-commands.statement` 为一次性脚手架验收，其余字段不动

- [x] Task 5: WP-C 发布标准口径收窄
  - [x] SubTask 5.1: 改 `platform/governance/standards/发布与版本策略.md`：「发布前必须通过」→「发布时的证据要求（发布属授权门动作，不是开发门禁）」

- [x] Task 6: WP-D 基线重算与定点验证（依赖 Task 3、Task 4）
  - [x] SubTask 6.1: `/tmp` 一次性脚本复用归一化逻辑调用 `createProduct`，重算 8 个 kind 的文件哈希
  - [x] SubTask 6.2: 只覆盖变化的键更新 `platform/tools/tests/fixtures/profile-baseline.json`（24 行 sha256，键集合与顺序不变）
  - [x] SubTask 6.3: `node --test .../profile-generation-baseline.test.ts` 8/8、`.../profile-registry.test.ts` 18/18 通过；`/tmp` 脚本与临时目录已清理

- [x] Task 7: WP-E 行为验收、提交与收尾（依赖 Task 6）
  - [x] SubTask 7.1: 四类场景行为验收证据写入 PR #141（产品方向推演 / 功能设计 / 跨模块架构 / 普通代码修改不触发无关检查）
  - [x] SubTask 7.2: 短期分支提交 `91a33e82`，推送并创建 PR #141，描述含 P0 证据、P1 裁决、四类场景验收与未验证范围
  - [x] SubTask 7.3: PR #141 已 squash 合并为 `72b9bbe3`，远端分支已删除，本地回到 `main`，工作区除 `.trae/` 外干净
  - [x] SubTask 7.4: 交付报告：最新基线 SHA、最终 SHA、实际运行命令与退出码、未运行项、剩余风险

- [x] Task 8: 验证缺口修复（独立核查发现 2 项 FAIL，均为交付文本缺口）
  - [x] SubTask 8.1: 补记 P1「规则多事实源」处置结论（唯一 owner = 手册 §六；13 文件 22 处为导航级复述，逐处核对同向，保留不合并）进 PR #141
  - [x] SubTask 8.2: 补记交付报告段（基线 SHA `432babf4`、交付提交 `91a33e82`、合并 `72b9bbe3`、三条命令退出码 0、未运行项、回滚方式）进 PR #141

# Task Dependencies

- Task 2 依赖 Task 1（裁决必须有证据）
- Task 3、Task 4、Task 5 依赖 Task 2；Task 3 与 Task 4 同一提交
- Task 6 依赖 Task 3、Task 4（模板改动会改变字节基线）
- Task 7 依赖 Task 6
