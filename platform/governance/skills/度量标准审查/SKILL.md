---
name: metric-and-gate-review
description: Review whether a metric, quality gate, threshold, or CI check prevents a real failure at a justified cost.
when: A gate is noisy, slow, redundant, bypassed, or disconnected from a product/security invariant.
---

# Metric and gate review

A gate is useful only when it detects a meaningful failure with acceptable false-positive, false-negative, and runtime cost.

## Diagnostic questions
1. What concrete failure mode does the gate prevent?
2. Is the measured metric a valid proxy for that failure?
3. Is the threshold from an authoritative standard, repository measurement, or explicit contract limit?
4. What are the false-positive and false-negative cases?
5. Can a focused test or simpler check detect the same failure more directly?
6. Should this run in the default survival gate (secrets + typecheck), an explicit on-demand check, or not at all?
7. What is the measured execution cost and who depends on the result?

## Decision
- Keep and block only true invariants with high confidence.
- Make heuristic thresholds advisory or scoped when they are imperfect proxies.
- Remove duplicate, stale, or unowned checks.
- Do not weaken tests to manufacture green CI.
- Do not retain fixed product directory/depth/file-count checks or reintroduce retired verification layers; keep `npm run check` limited to secrets + typecheck.
- Keep strict platform capability package checks where identity, public surface, provenance, version, and safe removal are real invariants.

## Evidence
Record failure mode, examples, measured cost, affected paths, replacement check (if any), and rollback. Use the unified workflow for changes.
