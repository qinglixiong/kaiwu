---
name: industry-best-practice
description: Evidence-based industry research and design comparison for material architecture, security, product, or implementation decisions.
when: A decision is novel, high-impact, security-sensitive, externally constrained, or the user explicitly asks for industry benchmarking.
---

# Industry best practice

Prefer established terminology, mature patterns, and authoritative primary sources. Do not invent a house-specific term when a standard term exists.

## Method
1. Define the outcome and constraints before researching solutions.
2. Identify authoritative sources: standards bodies, official vendor/runtime documentation, mature project documentation, and relevant empirical research.
3. Compare only the viable alternatives for this decision.
4. State current repository evidence, gaps, trade-offs, operational cost, migration cost, and failure modes.
5. Recommend one default and explain why. Keep alternatives only when a real product requirement justifies them.
6. Record durable cross-cutting decisions in an ADR; keep ordinary implementation details in the task specification.

## Output proportionality
- Routine code changes: apply established practices without producing a research report.
- Important design choices: concise comparison with sources and a recommendation.
- Whole-platform architecture or explicit full benchmark requests: broader evidence matrix and migration implications.

Do not require a fixed 16-dimension matrix or large repeated tables for every task. Do not let research expand scope beyond the user's goal.

## Canonical lifecycle
Follow the unified AI workflow and accepted architecture index. Research is an input to technical judgment, not a separate approval ritual.
