---
name: implementation-review
description: Review whether an implementation or workflow is the simplest maintainable way to achieve the required outcome, weighing value against complexity and total cost.
when: A user asks whether a design, implementation, process, or gate is sound, or a change affects long-term maintainability, operability, cost, or cross-module boundaries.
---

# Implementation review

The business outcome is an input. Review the technical means of achieving it; do not quietly redefine the user's goal.

## Review dimensions
- Correctness and behavior under normal, boundary, and failure conditions.
- Security, authorization, data integrity, and recovery.
- Module boundaries, dependency direction, public contracts, and runtime compatibility.
- Maintainability, upgrade path, testability, and operability.
- **Value versus complexity**: what real consumer or failure does each new abstraction, configuration, gate, registry, or mandatory step serve? What breaks if it is deleted? An element with no named beneficiary or accident is complexity debt, not completeness.
- **Total cost of ownership**: AI context and tool calls, build/test/check time per change, runtime resources, provider fees, migration and exit cost, and future maintenance. Any recurring developer cost must be justified by an accident it actually prevents (KAES manual §八).

## Method
1. Verify actual code, consumers, tests, and current repository baseline.
2. Identify the concrete failure mode or maintenance cost.
3. Compare only plausible alternatives, including the smaller one and doing nothing.
4. Recommend the smallest design that satisfies current and reasonably foreseeable requirements; prefer deleting, retiring, or making a step optional over adding a new mechanism.
5. Specify implementation and regression evidence proportional to the risk surface; state what was not verified.

## Risk-proportional review
- Review depth follows the risk surface, not the task label: docs, wording, comments, and links need only implementer self-check; changes to behavior, contracts, security, data, or deployment require independent review.
- Do not require the full test suite or every verification script to pass. Choose the minimal evidence that answers a concrete question or lowers a named risk (KAES manual §六), and record what was actually run.
- A green check is not proof of product or architecture correctness; an unreviewed gap is more dangerous than a skipped command.

Do not use directory names as proof of architecture. Verify dependency graphs and behavior. Do not add an ADR, gate, registry, or mandatory process for every ordinary bug. Do not present green checks as proof of product or architecture correctness.

The reviewer must be independent of the implementer; implementer self-report is not review evidence. Use the [KAES method manual](../../workflows/AI研发流程.md) for lifecycle and independent acceptance.
