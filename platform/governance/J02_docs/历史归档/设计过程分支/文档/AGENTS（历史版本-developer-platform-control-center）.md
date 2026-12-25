# AGENTS.md · 开物（Kaiwu）独立仓入口

本目录 `/Users/mac/Desktop/kaiwu` 是**独立顶层仓库**（`origin = git@ssh.github.com:qinglixiong/kaiwu.git`）。

- **边界**：本仓不在旧仓 `/Users/mac/Desktop/headless-shell` 之下；**不得读取或依赖**旧仓的 `AGENTS.md`、`AGENTS/`、`.workbuddy/memory/`、`foundation/` 契约或旧服务（如 5173）。历史文档/迁入账本里出现的旧路径、旧端口只作历史记录。
- **固定加载顺序**：本文件 → `README.md` → `platform/AGENTS.md` → `platform/governance/J09_control_plane/加载协议.md`；通用画像、沟通规范与全部技能统一由平台层工程治理域 `platform/governance/J04_skills/` 承载，按任务意图加载，不凭记忆套旧流程。**作业流程唯一正本**＝`platform/governance/J04_skills/流程/交付与复盘流程.md`（开工→计划→执行→验证→复盘）；**加载顺序与 J09 加载协议一致**：`AGENTS.md` → `README.md` → `platform/AGENTS.md` → `platform/governance/J09_control_plane/加载协议.md`。
- **日常开发与发布**：唯一入口 `node 启动.mjs`（默认 5180，自动发现 `projects/`，右下角切项目）；验收台双击 `打开验收台.command`（复用同仓统一服务）；剖面、静态发布（`https://layered-console.rth1.xyz`）、密钥存放见 `README.md`。
- **改动纪律**：先理解用户目标并探索现状；只有业务目标、范围、成本/风险取舍或必要授权不明确时才向用户澄清；技术方案由 AI 裁决并在授权范围内连续执行；行业成熟标准与单一事实源；改端口/入口/构建/发布/分层规则时同步规则清单与门禁（ADR 按需写，禁止因一次纠错强行加规则）；**验证按变更范围分层**：日常 `node kaiwu.mjs check`（L1 局部，默认不跑全量/全项目）、单项目 `node kaiwu.mjs check --project <id>`、集成 `node kaiwu.mjs verify --integration`、全量仅显式 `node kaiwu.mjs verify --full`（阶段性验收）；提交钩子只查暂存文件密钥与语法，1 秒级通过；`[std]`/`[card:S<n>]`/`[emg]` 标签可选不拦截；历史由 Git 跟踪，废弃资产直接清理不归档。


## 全局最高协作前提（强制）

- **默认用户画像**：最终用户完全不懂代码、没有软件工程背景，通过自然语言对话提出目标；不得要求用户学习编程、理解 Git/CI/云服务或承担技术项目管理。
- **AI 是技术执行主体**：AI 负责需求技术化、架构与技术选型、代码、测试、调试、集成、部署准备和维护；用户只决定业务目标、体验、成本/风险取舍及必要授权。
- **不把技术选择题交给用户**：有证据支持的合理默认方案由 AI 直接裁决；只有业务价值、费用承诺、外部影响、数据风险或不可逆授权需要用户决定时才提问。
- **AI-Native 工作流**：按 AI 的上下文、检索、任务分解、工具调用、并行协作和验证特性设计；项目上下文最小化，执行过程可恢复、可验证、可交接。
- **质量与成本双高标准**：代码正确性、安全性、可维护性和实际性能追求成熟行业标准；同时优化 AI 推理/Token/工具/返工成本与运行资源成本。
- **免费/低成本优先**：先通过算法、数据结构、查询、缓存和按需执行提高资源效率；只有真实负载和测量证明容量不足才升级基础设施，不以牺牲安全可靠性伪造免费可用。
- 本原则优先于仓库内与之冲突的旧流程表述；详细规范与执行要求见 platform/governance/J02_docs/Kaiwu开发者平台与ControlCenter目标架构.md 第 14 章及 platform/governance/J04_skills/流程/交付与复盘流程.md。