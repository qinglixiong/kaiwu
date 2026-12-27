---
name: variant-set-design
description: Decide whether a real requirement needs configuration, one implementation, interchangeable adapters, or multiple supported capability variants.
when: A product or platform capability needs provider choice, runtime differences, deployment profiles, themes, or materially different behavior.
---

# Variant and adapter design

Default to one well-defined implementation. Add variants only when a real consumer needs replacement, coexistence, migration, deployment choice, or materially different behavior.

## Decision checks
- What concrete requirement forces more than one option?
- Are the differences policy/configuration, provider adapter, runtime adapter, or genuinely different product behavior?
- Can one implementation plus configuration meet the requirement without spreading conditionals through the core?
- Is there a stable port/contract shared by the variants?
- What are selection, fallback, compatibility, migration, test, and retirement rules?
- What is the maintenance and context cost of each additional variant?

## Design rules
- Keep domain/application logic independent of concrete providers and runtimes.
- Define ports only at genuine external boundaries; adapters implement them.
- Prefer configuration for simple policy differences and separate adapters for provider/runtime differences.
- Keep TypeScript/ESM source policy aligned with `platform/governance/decisions/adr/ADR-0073-TypeScript统一第一方源码与运行时解耦.md`; keep Node toolchain and product runtime separate.
- Do not create an abstraction, package, registry, or variant solely to anticipate hypothetical future choices.
- Do not require multiple variants where one implementation is sufficient.

## Output
Recommend one default. If multiple variants are justified, specify contracts, selection rules, compatibility, test matrix, migration path, and exit conditions. Follow the unified AI workflow; do not create a second approval process.
