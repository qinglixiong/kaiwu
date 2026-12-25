---
name: performance-audit
description: Measure and improve real application performance, resource use, and cost without sacrificing correctness or maintainability.
when: A user asks why something is slow, a performance regression appears, or a material design decision affects latency, throughput, or resource use.
---

# Performance audit

Optimize measured user-visible performance and resource efficiency. Do not equate performance with infrastructure size or premature caching.

## Method
1. Establish the user-visible symptom, target device/runtime, workload, data size, and network conditions.
2. Measure baseline latency, throughput, payload, memory/CPU, database work, and relevant percentiles.
3. Locate the dominant cost using traces, profiles, query plans, and network inspection.
4. Prefer algorithm/data-structure improvements, fewer round trips, better query/index design, batching, static generation, bounded caching, and lifecycle cleanup.
5. Choose execution location based on data locality, security, latency, and cost; client-side calculation never replaces server-side authorization or final business validation.
6. Re-measure under the same conditions and add a regression test or budget only when it protects a meaningful invariant.

## Guardrails
- Correctness, authorization, and data integrity outrank speed.
- Do not move work to browser/edge/server without evidence.
- Do not add cache layers without invalidation and consistency rules.
- Do not create fixed layer-specific performance rules from the historical 15/83 taxonomy.
- State what was measured and what remains unmeasured.

Use the unified workflow for implementation and acceptance.
