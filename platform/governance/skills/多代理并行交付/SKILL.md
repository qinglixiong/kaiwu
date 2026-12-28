---
name: parallel-delivery
description: Specialist guidance for coordinating multiple AI agents or concurrent workstreams with explicit file ownership and safe integration.
when: A task genuinely benefits from multiple agents, parallel analysis, or independent implementation streams.
---

# Parallel delivery

Use parallelism only when workstreams are independently useful. The coordinating execution AI owns integration, conflict resolution, tests, and final delivery.

## Required controls
- Verify repository, branch, HEAD SHA, and working-tree state before delegating.
- Split by bounded output and responsibility, not by arbitrary file count.
- Give each writer an explicit file/path allowlist, inputs, outputs, acceptance checks, and prohibited scope.
- A shared file has one writer at a time. This includes contracts, root configs, lockfiles, workflows, generators, catalogs, and governance standards.
- Read-only exploration and independent tests may run concurrently.
- Subagents return diffs and evidence; the coordinator reviews actual changes rather than trusting summaries.
- Integrate in small batches and run affected tests after each integration boundary.
- Do not create worktrees or branches ceremonially when the execution environment already provides safe isolation; use them when they materially reduce collision risk.
- Never merge, deploy, alter permissions, or perform irreversible external actions without the required authorization.

## Delivery evidence
Record the final SHA, changed paths, diagnostic commands actually run with exit codes (write "not run" otherwise), unresolved conflicts, untested cases, and rollback. Do not wait for or claim CI; there is no automatic CI gate.

## Canonical lifecycle
Use platform/governance/workflows/AI研发流程.md. This Skill does not define a second workflow.
