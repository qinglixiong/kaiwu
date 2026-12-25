---
name: variant-set-design
description: Decide whether a capability needs one implementation, configurable options, interchangeable adapters, or multiple supported variants.
when: A real requirement calls for provider choice, runtime differences, deployment profiles, themes, or parallel implementations.
---

# Variant and adapter design

Default to one well-defined implementation. Add variants only when a real consumer needs replacement, coexistence, migration, deployment choice, or materially different behavior.

## Decision checks
- What requirement forces more than one option?
- Are differences policy/configuration, adapter implementation, or genuinely different product behavior?
- Can one implementation plus configuration satisfy the requirement without conditionals spreading through the core?
- Is there a stable port/contract shared by the variants?
- What are compatibility, selection, fallback, migration, and retirement rules?
- What is the maintenance and test cost of each additional variant?

## Design rules
- Keep domain/application logic independent of concrete providers.
- Define ports only at genuine external boundaries; adapters implement them.
- Prefer configuration for simple policy differences and separate adapters for provider/runtime differences.
- Do not create an abstraction or package solely to anticipate hypothetical future choices.
- Do not require multiple variants where one implementation is sufficient.
- Keep source language and build choice aligned with ADR-0070/0072; no MJS-only requirement.

## Output
Recommend one default. If multiple variants are justified, specify their contracts, selection rules, compatibility, test matrix, migration path, and exit conditions. The user decides business trade-offs, not technical mechanics.
