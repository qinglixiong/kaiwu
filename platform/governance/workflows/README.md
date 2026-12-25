<!-- layer-card: curated -->
# AI Skills and Workflow References

This directory contains optional, task-triggered specialist knowledge and supporting workflow references. It is not a runtime dependency of products.

## Authority

- Repository collaboration and safety: root AGENTS.md
- Platform-specific entry: platform/AGENTS.md
- Accepted architecture and standards: platform/governance/architecture/架构与治理索引.md
- Unified lifecycle: platform/governance/workflows/统一AI研发施工验证与交付流程目标版.md
- Skill structure and context limits: platform/governance/standards/AI技能体系治理标准.md

Skills are subordinate to accepted ADRs and the unified workflow. They must not introduce competing lifecycle rules, require user approval for technical decisions, or restore historical 15/83 and MJS-only constraints.

## Loading rules

- Load a Skill only when its trigger matches the task.
- Load its references only when a concrete decision requires them.
- Do not load all Skills at session start.
- Keep each Skill concise: trigger, scope, canonical sources, specialist checklist, and evidence.
- Domain references may be longer, but must have one clear owner and be progressively disclosed.

## Current specialist Skills

| Skill | Use when |
|---|---|
| governance-role | Whole-platform architecture, governance, or accepted policy changes |
| implementation-review | Reviewing an implementation or technical approach |
| industry-best-practice | Material decisions needing authoritative external comparison |
| parallel-delivery | Multiple AI agents or independent workstreams |
| variant-set-design | A real requirement needs multiple providers or variants |
| absorb-external-assets | Adopting or internalizing external assets |
| design-system | UI components, tokens, themes, accessibility, or shell contracts |
| metric-and-gate-review | Reviewing quality gates, metrics, or thresholds |
| performance-audit | Measuring and improving real performance |
| project-traits | Creating or materially changing a product architecture profile |

No Skill is mandatory for every task. The unified workflow determines lifecycle and validation depth.
