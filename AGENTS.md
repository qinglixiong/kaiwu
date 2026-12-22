# AGENTS.md · 开物（Kaiwu）独立仓入口

本目录 `/Users/mac/Desktop/kaiwu` 是**独立顶层仓库**（`origin = git@ssh.github.com:qinglixiong/kaiwu.git`）。

- **边界**：本仓不在旧仓 `/Users/mac/Desktop/headless-shell` 之下；**不得读取或依赖**旧仓的 `AGENTS.md`、`AGENTS/`、`.workbuddy/memory/`、`foundation/` 契约或旧服务（如 5173）。历史文档/迁入账本里出现的旧路径、旧端口只作历史记录。
- **固定加载顺序**：本文件 → `README.md` → `platform/AGENTS.md` → `platform/governance/J09_control_plane/加载协议.md`；需要用户画像与沟通规范时读 `AGENTS/技能/user-profile/SKILL.md`、`AGENTS/技能/communication/SKILL.md`。按任务意图从 `platform/governance/J04_skills/` 加载技能，不凭记忆套旧流程。**作业流程唯一正本**＝`platform/governance/J04_skills/流程/交付与复盘流程.md`（开工→计划→执行→验证→复盘）；**加载顺序与 J09 加载协议一致**：`AGENTS.md` → `README.md` → `platform/AGENTS.md` → `platform/governance/J09_control_plane/加载协议.md`。
- **日常开发与发布**：唯一入口 `node 启动.mjs`（默认 5180，自动发现 `projects/`，右下角切项目）；验收台双击 `打开验收台.command`（复用同仓统一服务）；剖面、静态发布（`https://layered-console.rth1.xyz`）、密钥存放见 `README.md`。
- **改动纪律**：先复述需求并确认、不超范围；行业成熟标准与单一事实源；改端口/入口/构建/发布/分层规则时同步更新 ADR、规则清单与门禁；本地至少跑 `node platform/quality/J06_scripts/脚本/检查全部.mjs`；提交带 `[std]`/`[card:S<n>]`/`[emg]` 分级标签；历史由 Git 跟踪，废弃资产直接清理不归档。
