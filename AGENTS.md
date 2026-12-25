# AGENTS.md · 开物（Kaiwu）独立仓入口

本目录 `/Users/mac/Desktop/kaiwu` 是**独立顶层仓库**（`origin = git@ssh.github.com:qinglixiong/kaiwu.git`）。

- **边界**：本仓不在旧仓 `/Users/mac/Desktop/headless-shell` 之下；**不得读取或依赖**旧仓的 `AGENTS.md`、`AGENTS/`、`.workbuddy/memory/`、`foundation/` 契约或旧服务（如 5173）。历史文档/迁入账本里出现的旧路径、旧端口只作历史记录。
- **固定加载顺序**：本文件 → `README.md` → `platform/AGENTS.md` → `platform/governance/J09_control_plane/加载协议.md`；通用画像、沟通规范与全部技能统一由平台层工程治理域 `platform/governance/J04_skills/` 承载，按任务意图加载，不凭记忆套旧流程。**作业流程唯一正本**＝`platform/governance/J04_skills/流程/交付与复盘流程.md`（开工→计划→执行→验证→复盘）；**加载顺序与 J09 加载协议一致**：`AGENTS.md` → `README.md` → `platform/AGENTS.md` → `platform/governance/J09_control_plane/加载协议.md`。
- **日常开发与发布**：唯一入口 `node 启动.mjs`（默认 5180，自动发现 `projects/`，右下角切项目）；验收台双击 `打开验收台.command`（复用同仓统一服务）；剖面、静态发布（`https://layered-console.rth1.xyz`）、密钥存放见 `README.md`。
- **改动纪律**：先复述需求并确认、不超范围；行业成熟标准与单一事实源；改端口/入口/构建/发布/分层规则时同步规则清单与门禁（ADR 按需写，禁止因一次纠错强行加规则）；**验证按变更范围分层**：日常 `node kaiwu.mjs check`（L1 局部，默认不跑全量/全项目）、单项目 `node kaiwu.mjs check --project <id>`、集成 `node kaiwu.mjs verify --integration`、全量仅显式 `node kaiwu.mjs verify --full`（阶段性验收）；提交钩子只查暂存文件密钥与语法，1 秒级通过；`[std]`/`[card:S<n>]`/`[emg]` 标签可选不拦截；历史由 Git 跟踪，废弃资产直接清理不归档。
