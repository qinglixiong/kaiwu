# AGENTS.md · 开物（Kaiwu）独立仓入口

本目录 `/Users/mac/Desktop/kaiwu` 是**独立顶层仓库**（`origin = git@ssh.github.com:qinglixiong/kaiwu.git`）。

- **边界**：本仓不在旧仓 `/Users/mac/Desktop/headless-shell` 之下；**不得读取或依赖**旧仓的 `AGENTS.md`、`AGENTS/`、`.workbuddy/memory/`、`foundation/` 契约或旧服务（如 5173）。历史文档/迁入账本里出现的旧路径、旧端口属于历史记录，不是当前运行指引。
- **固定加载顺序**：本文件 → `README.md` → `skeleton/AGENTS.md` → `skeleton/J_governance/J09_control_plane/加载协议.md`；需要用户画像与沟通规范时读 `AGENTS/技能/user-profile/SKILL.md`、`AGENTS/技能/communication/SKILL.md`。按任务意图再从 `skeleton/J_governance/J04_skills/` 加载对应技能，不凭记忆套旧流程。
- **日常开发**：`node 启动.mjs` 是唯一统一开发服务（默认 dev 剖面，自动发现 `projects/` 全部项目，页面右下角可切换，默认端口 **5180**，避开旧 foundation 的 5173；端口被占用自动顺延）。验收台双击 `打开验收台.command`，内部走 `启动.mjs open /console/`，已有同仓库统一服务则复用，不另起单项目进程；`/healthz` 返回 `profile`、`projects` 与 `root`（仓库根），启动器按 `root` 识别，禁止复用其它仓库/旧路径进程。`启动.mjs <剖面>` 仅用于单独调试或交付构建。
- **构建与发布**：改源码后按 `skeleton/AGENTS.md` 重建派生验收台；线上按项目独立静态发布，验收台固定地址 `https://layered-console.rth1.xyz`，主通道是 push 触发 GitHub Actions（`.github/workflows/deploy.yml`）；密钥只在 GitHub Secrets 与本机 `.local/env.local`，运行态与 `.workbuddy/` 不入 Git。
- **改动纪律**：先复述需求并确认、不超范围；行业成熟标准与单一事实源；改端口/入口/构建/发布/分层规则时同步更新 ADR、执行卡、规则清单与门禁，本地至少跑完 `node skeleton/J_governance/J06_scripts/脚本/检查全部.mjs --status` 和相关测试；提交带 `[card:Sxx]` 分级，历史由 Git 跟踪，废弃资产直接清理不归档。