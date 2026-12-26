<!-- layer-card: curated -->
# AI Skills and Workflow References

This directory contains the unified AI development workflow and templates. Optional, task-triggered specialist knowledge lives in [`../skills/`](../skills/README.md). It is not a runtime dependency of products.

## Authority

- Repository collaboration and safety: root AGENTS.md
- Platform-specific entry: platform/AGENTS.md
- Accepted architecture and standards: platform/governance/architecture/架构与治理索引.md
- Unified lifecycle: platform/governance/workflows/统一AI研发施工验证与交付流程目标版.md
- Skill structure and context limits: platform/governance/standards/AI技能体系治理标准.md
- Skills catalog: platform/governance/skills/README.md

Skills are subordinate to accepted ADRs and the unified workflow. They must not introduce competing lifecycle rules, require user approval for technical decisions, or restore historical 15/83 and MJS-only constraints.

## Loading rules

- Load a Skill only when its trigger matches the task.
- Load its references only when a concrete decision requires them.
- Do not load all Skills at session start.
- Keep each Skill concise: trigger, scope, canonical sources, specialist checklist, and evidence.
- Domain references may be longer, but must have one clear owner and be progressively disclosed.

## Current specialist Skills

见 [`../skills/README.md`](../skills/README.md)。Skills 按任务触发加载，不默认全量；历史 15/83 内化技能仅作迁移参考。


No Skill is mandatory for every task. The unified workflow determines lifecycle and validation depth.
