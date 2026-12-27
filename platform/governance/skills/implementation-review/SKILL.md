---
name: implementation-review
description: Review whether an implementation or workflow is the simplest maintainable way to achieve the required outcome.
when: A user asks whether a design or implementation is sound, or a change affects long-term maintainability, operability, or cross-module boundaries.
---

# Implementation review

The business outcome is an input. Review the technical means of achieving it; do not quietly redefine the user's goal.

## Review dimensions
- Correctness and behavior under normal, boundary, and failure conditions.
- Security, authorization, data integrity, and recovery.
- Module boundaries, dependency direction, public contracts, and runtime compatibility.
- Maintainability, upgrade path, testability, and operability.
- Total cost: AI context and tool use, build/test time, runtime resources, provider fees, and future maintenance.
- Complexity introduced versus real consumer value.

## Method
1. Verify actual code, consumers, tests, and current repository baseline.
2. Identify the concrete failure mode or maintenance cost.
3. Compare only plausible alternatives.
4. Recommend the smallest design that satisfies current and reasonably foreseeable requirements.
5. Specify implementation and regression evidence.

Do not use directory names as proof of architecture. Verify dependency graphs and behavior. Do not add an ADR, gate, or registry for every ordinary bug.

The reviewer must be independent of the implementer; implementer self-report is not review evidence. Use the [KAES method manual](../../workflows/AI研发流程.md) for lifecycle and independent acceptance.
