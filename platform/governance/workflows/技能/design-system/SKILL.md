---
name: design-system
description: Specialist guidance for design tokens, themes, reusable UI components, accessibility, responsive behavior, and shell contracts.
when: A task adds or changes a reusable UI component, design token, theme, application shell, or cross-product visual behavior.
---

# Design system

Treat visual consistency and interaction behavior as product contracts, not as scattered page-level CSS.

## Canonical sources
- platform/governance/standards/设计系统与组件标准.md
- Relevant component manifests and schemas under archive/legacy-platform/design-system/
- Relevant shell contracts, token definitions, component implementations, examples, and conformance tests
- ADRs listed by the canonical architecture index

Load only the component/theme/shell contracts relevant to the requested change.

## Design and implementation rules
- Use industry-standard names and accessible interaction patterns.
- Define component API, states, keyboard behavior, focus behavior, responsive behavior, and disabled/error/loading states.
- Separate headless state/behavior from rendering and framework-specific bindings.
- Keep design tokens semantic and centralized; avoid one-off magic values when a shared semantic token exists.
- Keep provider/framework/runtime dependencies outside the headless core.
- Use TypeScript for maintained component logic; MJS only for thin build/generation tools.
- Do not introduce a component variant unless a real consumer or product requirement needs it.
- Do not treat directory names or historical layer codes as architecture boundaries.

## Validation
- Component API and manifest schema validate.
- Accessibility and keyboard tests cover interactive behavior.
- Visual/conformance examples cover supported variants.
- Consumer pages use the public component API rather than private internals.
- Responsive and theme behavior are tested at meaningful breakpoints.
- Generated showcase/catalog outputs are rebuilt from their source.

Do not require a fixed matrix or showcase for every small change. Match validation depth to component reuse, risk, and public API impact. Follow the unified AI workflow for planning, implementation, independent review, and delivery.
