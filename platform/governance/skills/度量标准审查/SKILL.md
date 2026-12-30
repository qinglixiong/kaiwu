---
name: metric-and-gate-review
description: Review whether a metric, quality gate, threshold, or CI check prevents a real failure at a justified cost.
when: A metric, gate, threshold, or CI check is proposed for addition or change, or an existing one is noisy, slow, redundant, bypassed, or disconnected from a product/security invariant.
---

# Metric and gate review

A gate is useful only when it detects a meaningful failure with acceptable false-positive, false-negative, and runtime cost.

## Diagnostic questions
1. What concrete failure mode does the gate prevent?
2. Is the measured metric a valid proxy for that failure?
3. Is the threshold from an authoritative standard, repository measurement, or explicit contract limit?
4. What are the false-positive and false-negative cases?
5. Can a focused test or simpler check detect the same failure more directly?
6. Should this be a focused test, a manual diagnostic (`npm run check` / `npm run test:scope`), or not exist at all? It is never a silent default step or a merge-blocking required check.
7. What is the measured execution cost and who depends on the result?

## Decision
- Keep and ask about true invariants with high confidence; do not turn them into automatic gates or merge blockers without a new ADR and accident evidence.
- Make heuristic thresholds advisory or scoped when they are imperfect proxies.
- Remove duplicate, stale, or unowned checks.
- Do not weaken tests to manufacture a green check.
- Do not retain fixed product directory/depth/file-count checks or reintroduce retired verification layers; `npm run check` stays a manual diagnostic limited to secrets + typecheck.
- Keep strict platform capability package checks where identity, public surface, provenance, version, and safe removal are real invariants.

## Evidence
Record failure mode, examples, measured cost, affected paths, replacement check (if any), and rollback. Use the unified workflow for changes.
