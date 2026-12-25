# 阶段 G · 质量门分级与项目 check 解耦验证

> 状态：**DONE**（E0 机器证据）
> 依据：`ADR-0068`（L0–L3 分层）、`ADR-0069` §八、总施工令 §9 / §12 阶段 G / §14。

## 一、L0–L3 适用规则落地情况

| 级别 | 命令 / 触发 | 本次实测 | 结果 |
|---|---|---|---|
| L0 即时 | `.githooks/pre-commit` → `检查全部.mjs --staged`（密钥+语法，秒级） | `node kaiwu.mjs check --fast` | `8/8`，退出码 0，16.6s |
| L1 局部 | `node kaiwu.mjs check`（默认受影响映射） | 全量改动后跑 `node kaiwu.mjs check` | `34/34`，退出码 0，约 90s；文档/CI 变更不触发无关业务测试 |
| L2 集成 | `node kaiwu.mjs verify --integration` / `pr-checks.yml` | `node kaiwu.mjs check --scope security` | `8/8`，退出码 0，4.1s；安全敏感分类 8 项全绿 |
| L3 全量 | `verify --full` / `full-verify.yml` / `deploy.yml` | **NOT RUN**（本轮未做里程碑全量验收；不把未执行写成 PASS） | 保留 5 项 CI 重型仅 L3 追加；不删安全/数据完整性门禁 |

## 二、项目 check 与平台私有治理解耦

- 7 个 `projects/*/check.mjs` 已走本地 `assets/project-gate/src/admission.mjs`；本轮把 2 个 `examples/*` 也安装本地 `project-gate` 并将 `check.mjs` 改为项目内相对导入，移除 `../../platform/governance/J03_rules/门禁/检查准入定义.mjs` 依赖。
- 实测：`(cd examples/standalone && node check.mjs)` → `通过 5/5 · 退出码 0`；`(cd examples/migrated-storefront && node check.mjs)` → `通过 5/5 · 退出码 0`；均 0 处禁止引用。
- 过程修复：`project-gate` 顶层目录检查跳过独立仓库的 `.git/`，经显式升级同步 7 个项目副本与 2 个示例副本（证据见 `能力资产闭环验证-E.md`）。

## 三、影响范围触发与安全门禁

- 按变更范围自动映射：本轮 34 项命中包含 `项目端到端测试（cockpit）`、`平台依赖锁一致性测试`、`帮助一致性（R-HELP-01）`、`内化登记与教学义务`、`许可与品牌`、`目录结构`、`密钥不入库` 等，未把无关项目全量测试设为日常前置。
- 安全门禁未削弱：`密钥不入库`、`安全投影契约测试（R-SEC-03）`、`H04/D09/F04` 层内测试、`可移植红线静态门禁（R-PORT-01）`、`原生控件残留`、`许可与品牌` 全绿；无删测试、降断言或豁免。
- 文档与单一承载：`检查文档.mjs`（436 篇 Markdown，链接与反引号路径全部可达）、`检查承载点.mjs`（63 条口径 / 161 正本 / 21 投影 / 零重复长句）全绿。

## 四、过时口径纠偏

`AI架构建设任务台账.md`、`AI高效开发工作流.md`、`并行施工流程.md`、`能力资产使用与升级.md`、`工程治理与质量门重构-M7.md`、`platform/AGENTS.md`、`adr/README.md` 中与已生效事实冲突的语句已原地订正（详细冲突编号见 `阶段A-远端事实与规划冲突审查.md`），历史 ADR 正文未改写。

## 阶段 1.1.3 CI 闭环补记

workspace、autonomy、uninstall-asset、public-catalog 与 Schema 校验器测试套件已接入 `.github/workflows/pr-checks.yml` 的 required job；本次修正不降低 L0/L1/L2 断言，证据见 `阶段1.1.3-公共目录与资产卸载安全修正施工回执.md`。
