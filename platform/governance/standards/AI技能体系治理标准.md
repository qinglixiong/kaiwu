# Kaiwu AI Skill Governance Standard

> Status: accepted
> Date: 2026-12-26（2026-12-28 对齐 KAES 方法手册）
> Scope: all `platform/governance/skills/` Skills and future task-specific AI skill files.

## 1. Purpose

Skills are optional, task-triggered specialist context. They are not a second AGENTS file, not a parallel development workflow, and not a mechanism to make the user manage technical decisions.

## 2. Authority

Skills are subordinate to:
1. User's current business goal and explicit authorization.
2. Root AGENTS.md and platform/AGENTS.md.
3. Accepted ADRs and the canonical Architecture & Governance Index.
4. The KAES method manual (`platform/governance/workflows/AI研发流程.md`) — task grading, roles, work loop, parallelism, and delivery.
5. The specific product requirements and contracts.

If a Skill conflicts with the target architecture, root/platform instructions, current engineering standards, or an applicable accepted ADR, follow the higher-level source and update the Skill. For TypeScript source policy, use `platform/governance/decisions/adr/ADR-0073-TypeScript统一第一方源码与运行时解耦.md`; for runtime neutrality, use `platform/governance/decisions/adr/ADR-0079-运行时中立与Node仅作为开发工具链.md` (renumbered from the duplicate ADR-0073). A Skill cannot restore 15-System/83-Layer as target architecture, MJS-only language policy, a forced Node.js production runtime, user confirmation for technical decisions, or an obsolete fixed workflow.

## 3. Skill structure

Each Skill should contain only:
- machine-readable name and concise trigger description;
- when it applies and when it does not;
- one-paragraph responsibility;
- canonical sources to load, by exact path;
- a short specialist checklist that adds knowledge not already in the unified workflow;
- concrete output/evidence expected for that specialist task.

Target size: 20–80 lines. Longer domain references belong in references/ and are loaded only when a task needs them.

## 4. Prohibited patterns

- Repeating the full lifecycle (intake, plan, execution, testing, delivery) already defined by the unified workflow.
- Requiring the user to approve technical details, choose frameworks, or act as project manager.
- Requiring a fixed number of dimensions, matrices, screenshots, or documents for every task regardless of risk.
- Hardcoding obsolete directory paths, layer codes, System counts, MJS-only conventions, old CLI commands, or fixed Node versions.
- Saying every change requires an ADR, execution card, user review, or full-repository gate.
- Duplicating standards and contracts as long prose inside multiple Skills.

## 5. Progressive disclosure

Load a Skill only when its trigger matches the task. Load references only when a concrete question requires them. Do not load all Skills at session start. If a reference is stale, record the exact conflict and use the accepted canonical source.

## 6. Required specialist quality

A Skill must reduce mistakes or investigation cost. Keep it only when it contributes domain knowledge, decision criteria, risk checks, or validation evidence not already available in the core workflow. Otherwise merge it into the canonical source or retire it.

## 7. Migration

Skills that conflict with current architecture or the KAES method manual are rewritten in place or deleted. History stays in Git; no archive copy remains as an active instruction source. A conflicting Skill is not valid guidance until corrected.
