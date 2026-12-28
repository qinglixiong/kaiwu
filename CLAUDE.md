# Kaiwu — Claude instructions

本仓库的唯一 AI 指令真源是 [AGENTS.md](AGENTS.md)。本文件只做转发，不复制规则正文。

@AGENTS.md

## 目录规则（正文在各目录 `AGENTS.md`，位置即触发）

- [`platform/frontend/AGENTS.md`](platform/frontend/AGENTS.md) — `platform/frontend/**`
- [`platform/backend/AGENTS.md`](platform/backend/AGENTS.md) — `platform/backend/**`
- [`platform/public/contracts/AGENTS.md`](platform/public/contracts/AGENTS.md) — `platform/public/contracts/**`
- [`platform/app/AGENTS.md`](platform/app/AGENTS.md) — `platform/app/**`
- [`platform/modules/AGENTS.md`](platform/modules/AGENTS.md) — `platform/modules/**`
- [`platform/tools/AGENTS.md`](platform/tools/AGENTS.md) — `platform/tools/**`
- [`tooling/AGENTS.md`](tooling/AGENTS.md) — `tooling/**`
- [`templates/AGENTS.md`](templates/AGENTS.md) — `templates/**`

`.claude/rules/*.md` 只保留上述文件的转发指针（供 Claude 的 `paths` 触发），不复制正文。

## 按需查阅（架构或治理任务才读）

- [架构与治理索引](platform/governance/architecture/架构与治理索引.md)（主题 owner 导航；机读源为 `platform/governance/architecture/authority-registry.json`）
- [目标架构](platform/governance/architecture/Kaiwu目标架构.md)
- [实现规则](platform/governance/standards/implementation-rules.md)
- [文档规范](platform/governance/standards/文档规范.md)
