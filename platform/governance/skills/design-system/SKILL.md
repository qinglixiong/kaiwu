---
name: design-system
description: Specialist guidance for design tokens, themes, reusable UI components, accessibility, responsive behavior, and optional shell/layout capabilities.
when: A task adds or changes a shared Kaiwu frontend capability or a product explicitly consuming Kaiwu design-system assets.
---

# Design system

The Kaiwu design system is an optional, versioned frontend capability. Do not force it on products that have their own UI system.

## Canonical sources
- `platform/governance/standards/设计系统与组件标准.md`
- The relevant capability README, `manifest.json`, `contract.d.ts`, `version.json`, source, and tests under `platform/frontend/`
- The relevant ADRs linked by the architecture index, only when their scope matches the capability

Load only the component, token, theme, layout, binding, or icon contracts relevant to the change. Do not load old A01/A02/A10 implementation snapshots or 15/83 layer maps as current instructions.

## Design and implementation rules
- Define the consumer and actual reuse case before promoting product UI into a platform capability.
- Keep public contracts and capability manifests aligned with the actual implementation.
- Separate structure/semantics, state/interaction, pure computation, host binding, and appearance where this provides a real boundary; do not mechanically split every component.
- Keep tokens semantic and centralized; themes supply values and do not redefine component behavior.
- Use accessible semantic HTML and applicable WAI-ARIA patterns; verify keyboard, focus, contrast, reduced motion, and responsive behavior.
- Keep runtime/framework/provider dependencies outside portable headless logic.
- New maintained source and tests use TypeScript under the TypeScript source policy recorded in `platform/governance/decisions/adr/ADR-0073-TypeScript统一第一方源码与运行时解耦.md`; existing MJS tests and scripts are migration input, not a new-source exception.
- Do not add a variant, framework binding, shell, or universal overlay system without a real consumer.
- Consumer products install or copy the capability explicitly and remain independent of the platform repository at runtime.

## Validation
- Manifest and public contract match the actual public API.
- Type check and behavior tests pass.
- Accessibility and keyboard tests cover interactive behavior.
- Visual tests are used where they protect meaningful appearance contracts.
- Consumers use the public surface, not private internals.
- Installation, upgrade, and uninstall behavior is tested when the capability is distributed as a copied asset.

Do not require a fixed matrix or showcase for every small change. Match validation depth to reuse, risk, and public API impact. Follow the unified AI workflow for planning, implementation, independent review, and delivery.
